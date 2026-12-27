/**
 * Every hot spot as a square, in two draw calls: the outlines first, so one
 * square never covers its neighbour. No collision or layout work per frame.
 */
import type {
  CustomLayerInterface,
  CustomRenderMethodInput,
  Map as MapLibre,
} from "maplibre-gl"

import { mercatorX, mercatorY } from "@/vigia/map/geometry"

/** Positions are kept relative to the middle of Brazil, so 32 bits suffice. */
const ORIGIN = [mercatorX(-54), mercatorY(-14)] as const

const VERTEX = `#version 300 es
uniform mat4 u_matrix;
uniform float u_size;
in vec2 a_pos;
void main() {
  gl_Position = u_matrix * vec4(a_pos, 0.0, 1.0);
  gl_PointSize = u_size;
}`

const FRAGMENT = `#version 300 es
precision mediump float;
uniform vec4 u_color;
out vec4 color;
void main() {
  color = u_color;
}`

export type Rgb = [number, number, number]

/** Side of a square in CSS pixels, by zoom. */
function side(zoom: number) {
  if (zoom <= 4.5) return 2.2
  if (zoom < 8) return 2.2 + ((zoom - 4.5) / 3.5) * 4.8
  return Math.min(9, 7 + (zoom - 8) / 3)
}

export class FireLayer implements CustomLayerInterface {
  readonly id = "fires"
  readonly type = "custom"
  private map?: MapLibre
  private program?: WebGLProgram
  private buffer?: WebGLBuffer
  private points = new Float32Array()
  private stale = true
  private visible = true
  private fill: Rgb = [0, 0, 0]
  private outline: Rgb = [0, 0, 0]

  setFires(fires: { latitude: number; longitude: number }[]) {
    this.points = new Float32Array(fires.length * 2)
    fires.forEach((fire, i) => {
      this.points[2 * i] = mercatorX(fire.longitude) - ORIGIN[0]
      this.points[2 * i + 1] = mercatorY(fire.latitude) - ORIGIN[1]
    })
    this.stale = true
    this.map?.triggerRepaint()
  }

  setColors(fill: Rgb, outline: Rgb) {
    this.fill = fill
    this.outline = outline
    this.map?.triggerRepaint()
  }

  setVisible(visible: boolean) {
    this.visible = visible
    this.map?.triggerRepaint()
  }

  onAdd(map: MapLibre, gl: WebGLRenderingContext | WebGL2RenderingContext) {
    this.map = map
    const program = gl.createProgram()
    for (const [type, source] of [
      [gl.VERTEX_SHADER, VERTEX],
      [gl.FRAGMENT_SHADER, FRAGMENT],
    ] as const) {
      const shader = gl.createShader(type)!
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      gl.attachShader(program, shader)
    }
    gl.linkProgram(program)
    this.program = program
    this.buffer = gl.createBuffer()
    this.stale = true
  }

  onRemove(_map: MapLibre, gl: WebGLRenderingContext | WebGL2RenderingContext) {
    if (this.program) gl.deleteProgram(this.program)
    if (this.buffer) gl.deleteBuffer(this.buffer)
  }

  render(
    gl: WebGLRenderingContext | WebGL2RenderingContext,
    { defaultProjectionData }: CustomRenderMethodInput
  ) {
    const { map, program } = this
    if (!map || !program || !this.visible || !this.points.length) return
    gl.useProgram(program)
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer!)
    if (this.stale) {
      gl.bufferData(gl.ARRAY_BUFFER, this.points, gl.STATIC_DRAW)
      this.stale = false
    }
    const position = gl.getAttribLocation(program, "a_pos")
    gl.enableVertexAttribArray(position)
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)

    // The camera matrix moved to the origin, in double precision.
    const m = Array.from(defaultProjectionData.mainMatrix)
    for (let row = 0; row < 4; row++)
      m[12 + row] += m[row] * ORIGIN[0] + m[4 + row] * ORIGIN[1]
    gl.uniformMatrix4fv(gl.getUniformLocation(program, "u_matrix"), false, m)

    const zoom = map.getZoom()
    const ratio = map.getPixelRatio()
    const size = side(zoom)
    const border = zoom <= 6 ? 0 : 0.8
    const sizeAt = gl.getUniformLocation(program, "u_size")
    const colorAt = gl.getUniformLocation(program, "u_color")
    const draw = (color: Rgb, pixels: number) => {
      gl.uniform1f(sizeAt, pixels * ratio)
      gl.uniform4f(colorAt, ...color, 1)
      gl.drawArrays(gl.POINTS, 0, this.points.length / 2)
    }
    if (border) draw(this.outline, size + border)
    draw(this.fill, size - border)
  }
}
