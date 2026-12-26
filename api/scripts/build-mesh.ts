// Builds data/municipalities.json.gz from the IBGE public APIs.
// Usage: npm run mesh -- [minima|intermediaria|maxima] [output file]
import { writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const quality = process.argv[2] ?? 'intermediaria';
const output = process.argv[3] ?? new URL('../data/municipalities.json.gz', import.meta.url);
const IBGE = 'https://servicodados.ibge.gov.br/api';

interface Uf {
  sigla: string;
}
interface Locality {
  id: number;
  nome: string;
  microrregiao: { mesorregiao: { UF: Uf } } | null;
  'regiao-imediata': { 'regiao-intermediaria': { UF: Uf } };
}
type Ring = [number, number][];
interface Feature {
  properties: { codarea: string };
  geometry:
    { type: 'Polygon'; coordinates: Ring[] } | { type: 'MultiPolygon'; coordinates: Ring[][] };
}

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url, { signal: AbortSignal.timeout(120_000) });
  if (!response.ok) throw new Error(`${response.status} for ${url}`);
  return (await response.json()) as T;
}

function encode(ring: Ring): number[] {
  const out: number[] = [];
  let px = 0;
  let py = 0;
  for (const [lon, lat] of ring) {
    const x = Math.round(lon * 10_000);
    const y = Math.round(lat * 10_000);
    if (out.length > 0 && x === px && y === py) continue;
    out.push(x - px, y - py);
    px = x;
    py = y;
  }
  return out;
}

const localities = await getJson<Locality[]>(`${IBGE}/v1/localidades/municipios`);
const mesh = await getJson<{ features: Feature[] }>(
  `${IBGE}/v3/malhas/paises/BR?formato=application/vnd.geo%2Bjson&intrarregiao=municipio&qualidade=${quality}`,
);
const known = new Map(localities.map((l) => [l.id, l]));

const municipalities = mesh.features
  .map((feature) => {
    const code = Number(feature.properties.codarea);
    const locality = known.get(code);
    // An area with no locality behind it is not a municipality.
    if (!locality) return undefined;
    const uf =
      locality.microrregiao?.mesorregiao.UF ??
      locality['regiao-imediata']['regiao-intermediaria'].UF;
    const { geometry } = feature;
    const rings = geometry.type === 'Polygon' ? geometry.coordinates : geometry.coordinates.flat();
    return [code, locality.nome, uf.sigla, rings.map(encode).filter((r) => r.length >= 6)];
  })
  .filter((m) => m !== undefined)
  .sort((a, b) => (a[0] as number) - (b[0] as number));

const file = { source: 'IBGE, Malha Municipal', quality, municipalities };
writeFileSync(output, gzipSync(JSON.stringify(file), { level: 9 }));
console.log(
  `${municipalities.length} municipalities of ${localities.length}, quality ${quality}, ` +
    `${mesh.features.length - municipalities.length} mesh areas skipped`,
);
