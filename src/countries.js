// Pays : détection (point dans polygone), drapeaux (Twemoji, CORS ok).
let data = null;
let loading = null;

export function loadCountries() {
  if (!loading) {
    loading = fetch('data/countries.json').then(r => r.json()).then(j => {
      j.features.forEach(f => {
        const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
        f._polys = polys.map(p => {
          let x0 = 180, y0 = 90, x1 = -180, y1 = -90;
          for (const [x, y] of p[0]) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
          return { rings: p.map(indexRing), box: [x0, y0, x1, y1] };
        });
      });
      data = j;
      return j;
    }).catch(() => null);
  }
  return loading;
}

export const countriesData = () => data;

// Anneau indexé par bandes de latitude : on ne teste que les arêtes de la bande du point.
function indexRing(r) {
  let y0 = 90, y1 = -90;
  for (const q of r) { y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
  const B = 48, h = y1 - y0 || 1;
  const bands = Array.from({ length: B }, () => []);
  const k = y => Math.min(B - 1, Math.max(0, Math.floor(((y - y0) / h) * B)));
  for (let i = 0; i < r.length - 1; i++) {
    const lo = Math.min(r[i][1], r[i + 1][1]), hi = Math.max(r[i][1], r[i + 1][1]);
    for (let j = k(lo); j <= k(hi); j++) bands[j].push(i);
  }
  return { r, y0, h, B, bands };
}

function inRing(x, y, R) {
  if (y < R.y0 || y > R.y0 + R.h) return false;
  const k = Math.min(R.B - 1, Math.floor(((y - R.y0) / R.h) * R.B));
  let c = false;
  for (const i of R.bands[k]) {
    const xi = R.r[i][0], yi = R.r[i][1], xj = R.r[i + 1][0], yj = R.r[i + 1][1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

function inFeature(f, x, y) {
  for (const p of f._polys) {
    const b = p.box;
    if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) continue;
    if (inRing(x, y, p.rings[0]) && !p.rings.slice(1).some(h => inRing(x, y, h))) return true;
  }
  return false;
}

let lastF = null; // les points consécutifs d'un trajet sont presque toujours dans le même pays
function hit(x, y) {
  if (!data) return null;
  // enclaves (Vatican) : en tête du fichier, testées avant le cache
  if (data.features[0].properties.iso === 'VA' && inFeature(data.features[0], x, y)) return data.features[0].properties;
  if (lastF && inFeature(lastF, x, y)) return lastF.properties;
  for (const f of data.features) {
    if (f !== lastF && inFeature(f, x, y)) { lastF = f; return f.properties; }
  }
  return null;
}

/** Pays contenant le point (avec petit repli pour les villes côtières). */
export function countryAt(lng, lat, fallback = true) {
  while (lng > 180) lng -= 360;
  while (lng < -180) lng += 360;
  let c = hit(lng, lat);
  if (c || !fallback) return c;
  for (const d of [0.1, 0.25, 0.5]) {
    for (let a = 0; a < 8; a++) {
      c = hit(lng + d * Math.cos((a * Math.PI) / 4), lat + d * Math.sin((a * Math.PI) / 4));
      if (c) return c;
    }
  }
  return null;
}

const flagCache = new Map();
/** Image du drapeau (HTMLImageElement) pour un code ISO-2, ou null. */
export function flagImage(iso) {
  if (!iso || iso.length !== 2) return Promise.resolve(null);
  if (!flagCache.has(iso)) {
    const cp = [...iso.toUpperCase()].map(ch => (0x1f1e6 + ch.charCodeAt(0) - 65).toString(16)).join('-');
    flagCache.set(iso, new Promise(res => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => res(img);
      img.onerror = () => res(null);
      img.src = `https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/svg/${cp}.svg`;
    }));
  }
  return flagCache.get(iso);
}
export const flagSync = new Map(); // iso -> img déjà chargée
