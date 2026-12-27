/** The ring with its marks, on top of the map and tied to the searched place. */
import { number } from "@/lib/format"
import { side, type Seen } from "@/vigia/model"
import type { Located } from "@/vigia/api"

export interface Frame {
  w: number
  h: number
  /** The searched place on screen. */
  x: number
  y: number
  /** Radius of the ring on screen. */
  r: number
  target?: { x: number; y: number }
}

const tag = (x: number, y: number, text: string) => (
  <text
    x={x}
    y={y}
    textAnchor="middle"
    className="fill-foreground stroke-background text-map font-semibold"
    strokeWidth="4"
    paintOrder="stroke"
  >
    {text}
  </text>
)

export function RingOverlay({
  frame,
  radius,
  name,
  target,
}: {
  frame: Frame
  radius: number
  name: string
  target?: Seen<Located>
}) {
  const { w, h, x, y, r } = frame
  const small = w < 500
  // A circle that does not cross the screen is not drawn: at street level the
  // ring is tens of thousands of pixels wide.
  const near = Math.hypot(
    x - Math.min(w, Math.max(0, x)),
    y - Math.min(h, Math.max(0, y))
  )
  const far = Math.hypot(Math.max(x, w - x), Math.max(y, h - y))
  const crosses = (size: number) => size >= near && size <= far && size > 24
  const labelled = r >= 80 && r < 4000

  let ticks = ""
  if (crosses(r) && labelled)
    for (let g = 0; g < 360; g += 5) {
      const length = g % 45 === 0 ? 14 : g % 15 === 0 ? 9 : 5
      const u = Math.sin((g * Math.PI) / 180)
      const v = -Math.cos((g * Math.PI) / 180)
      ticks += `M${(x + u * r).toFixed(1)} ${(y + v * r).toFixed(1)}L${(x + u * (r + length)).toFixed(1)} ${(y + v * (r + length)).toFixed(1)}`
    }

  const at = frame.target && {
    x: Math.min(w - 70, Math.max(70, frame.target.x)),
    y: frame.target.y > y ? frame.target.y + 32 : frame.target.y - 22,
  }

  return (
    <svg
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 size-full"
    >
      {crosses(r) && (
        <circle
          data-ring=""
          cx={x}
          cy={y}
          r={r}
          fill="none"
          className="stroke-foreground"
          strokeWidth="2"
        />
      )}
      {crosses(r / 2) && r < 4000 && (
        <circle
          cx={x}
          cy={y}
          r={r / 2}
          fill="none"
          className="stroke-line-strong"
          strokeDasharray="2 6"
        />
      )}
      {ticks && (
        <path d={ticks} className="stroke-foreground" strokeWidth="1.4" />
      )}
      {labelled && (
        <>
          {(
            [
              ["N", 0, -1],
              ["L", 1, 0],
              ["S", 0, 1],
              ["O", -1, 0],
            ] as const
          ).map(([letter, u, v]) => (
            <text
              key={letter}
              x={x + u * (r + (small ? 24 : 28))}
              y={y + v * (r + (small ? 24 : 28)) + 5}
              textAnchor="middle"
              className="fill-foreground text-sm font-semibold"
            >
              {letter}
            </text>
          ))}
          {tag(x, y - r / 2 + 4, `${number(radius / 2)} km`)}
          {tag(
            x + (r + 18) * 0.707 + (small ? 18 : 24),
            y - (r + 18) * 0.707,
            `${radius} km`
          )}
        </>
      )}
      {target && frame.target && (
        <>
          <path
            d={`M${x} ${y}L${x + Math.sin((target.degrees * Math.PI) / 180) * Math.min(r + 16, far)} ${y - Math.cos((target.degrees * Math.PI) / 180) * Math.min(r + 16, far)}`}
            className="stroke-foreground"
            strokeWidth="2"
          />
          <circle
            cx={frame.target.x}
            cy={frame.target.y}
            r="13"
            fill="none"
            className="stroke-foreground"
            strokeWidth="2.4"
          />
          {tag(
            at!.x,
            at!.y,
            `${number(Math.round(target.km))} km, ${side(target.degrees)}`
          )}
        </>
      )}
      <path
        d={`M${x - 9} ${y}h18M${x} ${y - 9}v18`}
        className="stroke-foreground"
        strokeWidth="2.4"
      />
      {!target && tag(x, y + 26, name)}
    </svg>
  )
}
