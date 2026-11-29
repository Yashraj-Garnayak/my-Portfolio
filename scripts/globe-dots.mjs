// Writes public/globe-dots.json, the land dots of the About globe: { note, dots: [lat*10, lon*10, ...] }.
//   node scripts/globe-dots.mjs                      from the coarse hand-traced outlines below
//   node scripts/globe-dots.mjs path/land-110m.json  from Natural Earth 110m land (public domain), as packaged
//                                                    in world-atlas@2.0.2 (ISC). It is only read as JSON.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// Rough coastlines as "lon,lat" pairs, typed by hand for this project. Good enough at one dot per 1.6 degrees.
const LAND = [
  // North and Central America
  '-168,66 -156,71 -128,70 -95,69 -82,69 -85,66 -94,60 -92,57 -82,55 -80,51 -77,56 -78,62 -73,62 -65,60 -56,52 -66,50 -60,46 -70,43 -74,40 -76,35 -81,31 -80,25 -83,29 -90,29 -97,26 -97,21 -91,19 -87,21 -88,16 -83,15 -83,9 -77,9 -80,7 -86,11 -92,14 -105,20 -110,24 -115,30 -112,31 -110,23 -117,32 -124,40 -124,48 -130,54 -140,60 -152,60 -165,54 -158,58 -166,61',
  // Greenland, Baffin and the other Arctic islands, Cuba, Hispaniola
  '-73,78 -60,82 -30,83 -18,77 -22,70 -40,65 -45,60 -52,65 -55,70 -66,76',
  '-80,73 -68,70 -62,66 -68,62 -78,64 -73,68',
  '-118,72 -105,73 -102,69 -115,69',
  '-90,81 -70,83 -62,82 -78,76 -90,76',
  '-85,22 -80,23 -74,20 -78,20',
  '-74,20 -68,19 -72,18',
  // South America
  '-77,8 -72,12 -62,10 -50,1 -35,-6 -39,-14 -40,-22 -48,-26 -58,-35 -62,-39 -65,-42 -66,-47 -69,-52 -68,-55 -74,-52 -73,-42 -71,-30 -70,-18 -76,-14 -81,-5 -80,1',
  // Africa and Madagascar
  '-6,36 10,37 11,34 20,31 32,31 34,28 39,18 43,12 51,12 48,5 40,-3 40,-15 35,-24 26,-34 18,-35 12,-17 14,-11 9,-1 9,4 -8,4 -17,12 -17,21 -10,29',
  '49,-12 50,-16 47,-25 44,-23 44,-17',
  // Europe and Asia
  '-9,37 -5,36 -2,37 0,39 3,43 7,44 10,44 16,38 18,40 13,44 14,45 20,40 23,36 24,40 29,41 27,37 36,36 36,32 32,31 34,28 39,20 43,13 52,17 59,22 57,26 52,24 48,30 57,26 67,25 73,20 77,8 80,13 87,22 92,22 97,16 98,8 104,1 100,13 105,9 109,12 106,21 117,23 122,30 119,35 122,40 126,39 126,34 129,35 128,39 135,43 141,52 135,55 143,59 156,61 156,51 163,59 180,65 180,69 160,70 140,73 115,74 105,78 80,73 68,69 55,69 40,66 33,69 28,71 15,68 5,62 5,59 8,58 11,59 13,55 19,55 24,57 30,60 22,60 21,64 24,66 17,62 18,59 13,56 8,57 8,54 3,51 -5,48 -1,46 -2,43 -9,43',
  '-180,65 -170,66 -180,69',
  // Britain, Ireland, Iceland, Sicily, Sardinia, Novaya Zemlya
  '-5,50 1,51 2,53 -2,56 -2,58 -6,58 -5,54 -3,53 -5,52',
  '-10,52 -6,52 -6,55 -10,54',
  '-24,65 -22,66 -14,66 -14,64 -22,63',
  '12,38 16,38 15,37',
  '8,41 10,41 9,39',
  '52,71 57,76 69,77 58,74 55,71',
  // Sri Lanka, Japan, Taiwan, Philippines
  '80,10 82,7 80,6',
  '130,31 132,34 136,34 140,35 142,40 141,42 145,43 142,45 140,42 137,37 133,35 130,34',
  '120,23 121,25 122,25 121,22',
  '120,18 122,18 124,13 122,14 120,15',
  '122,8 126,9 126,6 122,7',
  // Indonesia, Borneo, New Guinea
  '95,5 104,-2 106,-6 102,-4',
  '105,-6 114,-7 114,-9 106,-8',
  '109,1 113,3 117,7 119,5 116,-3 110,-3',
  '119,1 125,2 121,-1 123,-5 120,-3 119,-5',
  '131,-1 141,-3 150,-10 143,-8 138,-8 134,-4',
  // Australia, Tasmania, New Zealand
  '114,-22 122,-18 130,-12 137,-12 136,-15 140,-17 142,-11 146,-19 153,-25 150,-37 141,-38 135,-35 129,-32 116,-35',
  '145,-41 148,-41 147,-43',
  '173,-35 178,-38 175,-41 173,-39',
  '172,-41 174,-42 169,-47 167,-46',
];
// the Black Sea and the Caspian
const WATER = ['28,43 33,46 39,47 42,42 36,41 29,41', '47,45 52,47 54,45 53,37 49,37 48,42'];

const rings = (list) => list.map((ring) => ring.split(' ').map((pair) => pair.split(',').map(Number)));

/** The rings of the land in a TopoJSON file: arcs are delta-encoded, and a negative index means reversed. */
export function topoRings({ arcs, transform: { scale, translate }, objects }) {
  const lines = arcs.map((arcPoints) => {
    let x = 0;
    let y = 0;
    return arcPoints.map(([dx, dy]) => [(x += dx) * scale[0] + translate[0], (y += dy) * scale[1] + translate[1]]);
  });
  const join = (ring) => ring.flatMap((i) => (i < 0 ? lines[~i].slice().reverse() : lines[i]));
  const walk = (shape) => {
    if (shape.type === 'GeometryCollection') return shape.geometries.flatMap(walk);
    const polygons = shape.type === 'Polygon' ? [shape.arcs] : shape.type === 'MultiPolygon' ? shape.arcs : [];
    return polygons.flatMap((polygon) => polygon.map(join));
  };
  return walk(objects.land);
}

/** Even-odd ray casting. */
export function inside(lon, lat, ring) {
  let odd = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[j];
    if (y1 > lat !== y2 > lat && lon < x1 + ((lat - y1) / (y2 - y1)) * (x2 - x1)) odd = !odd;
  }
  return odd;
}

/** Rows every 1.6 degrees with round(225 cos lat) places each; those on land. Antarctica is left out. */
export function landDots(onLand) {
  const out = [];
  for (let lat = 84; lat >= -60; lat -= 1.6) {
    const count = Math.round(225 * Math.cos((lat * Math.PI) / 180));
    for (let i = 0; i < count; i++) {
      const lon = -180 + ((i + .5) * 360) / count;
      if (onLand(lon, lat)) out.push(Math.round(lat * 10), Math.round(lon * 10));
    }
  }
  return out;
}

export function handDots() {
  const land = rings(LAND);
  const water = rings(WATER);
  return landDots((lon, lat) => land.some((ring) => inside(lon, lat, ring)) && !water.some((ring) => inside(lon, lat, ring)));
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2];
  let dots;
  if (file) {
    const all = topoRings(JSON.parse(readFileSync(file, 'utf8')));
    // even-odd over all rings together, so lakes stay empty
    dots = landDots((lon, lat) => all.reduce((odd, ring) => odd !== inside(lon, lat, ring), false));
  } else dots = handDots();
  const note = file
    ? 'Land dots from Natural Earth 110m (public domain), packaged in world-atlas 2.0.2 (ISC). Made by scripts/globe-dots.mjs.'
    : 'Approximate land dots from coastlines hand-traced for this project (not survey data). Made by scripts/globe-dots.mjs.';
  writeFileSync(new URL('../public/globe-dots.json', import.meta.url), `${JSON.stringify({ note, dots })}\n`);
  console.log(`${dots.length / 2} dots`);
}
