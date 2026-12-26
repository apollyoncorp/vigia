// How often does the point-in-polygon answer match the municipality INPE gives?
// Usage: npm run build && node scripts/measure-accuracy.js <INPE daily or monthly CSV> [mesh file]
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { Municipalities } from '../dist/core/geo/municipalities.js';
import { MESH_FILE } from '../dist/core/index.js';

const [csv, mesh] = process.argv.slice(2);
const places = Municipalities.fromFile(mesh ? pathToFileURL(mesh) : MESH_FILE);
const [header, ...lines] = readFileSync(csv, 'utf8').trim().split('\n');
const column = (name) => header.trim().split(',').indexOf(name);
const [lat, lon, code] = ['lat', 'lon', 'municipio_id'].map(column);

let right = 0;
let wrong = 0;
let none = 0;
let unknown = 0;
for (const line of lines) {
  const cells = line.split(',');
  const truth = Number(cells[code]);
  if (!places.get(truth)) {
    unknown++;
    continue;
  }
  const found = places.locate(Number(cells[lat]), Number(cells[lon]));
  if (!found) none++;
  else if (found.code === truth) right++;
  else wrong++;
}
const compared = lines.length - unknown;
console.log(
  `${compared} points: ${((100 * right) / compared).toFixed(3)}% right, ${wrong} wrong, ${none} not found, ${unknown} with a code the mesh does not have`,
);
