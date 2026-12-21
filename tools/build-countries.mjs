// Réduit Natural Earth 50m (domaine public) -> data/countries.json (iso, nom FR, géométrie arrondie).
// Usage : node tools/build-countries.mjs <ne_50m_admin_0_countries.geojson>
import fs from 'node:fs';
const src = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const r = n => Math.round(n * 100) / 100;
const ring = c => c.map(p => [r(p[0]), r(p[1])]);
const feats = src.features.map(f => {
  const p = f.properties;
  let iso = p.ISO_A2_EH && p.ISO_A2_EH !== '-99' ? p.ISO_A2_EH : p.ISO_A2 !== '-99' ? p.ISO_A2 : '';
  const g = f.geometry;
  const coordinates = g.type === 'Polygon' ? g.coordinates.map(ring) : g.coordinates.map(poly => poly.map(ring));
  return { type: 'Feature', properties: { iso, name: p.NAME_FR || p.NAME }, geometry: { type: g.type, coordinates } };
});
fs.writeFileSync('data/countries.json', JSON.stringify({ type: 'FeatureCollection', features: feats }));
console.log(feats.length, 'pays');
