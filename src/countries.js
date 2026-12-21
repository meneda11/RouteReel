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
          return { rings: p, box: [x0, y0, x1, y1] };
        });
      });
      data = j;
      return j;
    }).catch(() => null);
  }
  return loading;
}

export const countriesData = () => data;

function inRing(x, y, ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

function hit(x, y) {
  if (!data) return null;
  for (const f of data.features) {
    for (const p of f._polys) {
      const b = p.box;
      if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) continue;
      if (inRing(x, y, p.rings[0]) && !p.rings.slice(1).some(h => inRing(x, y, h))) return f.properties;
    }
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
