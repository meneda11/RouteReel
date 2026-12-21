// Fonctions géographiques : distances, cap, grand cercle, GPX, routage.
export const R = 6371;
const rad = d => (d * Math.PI) / 180;
const deg = r => (r * 180) / Math.PI;

export function haversine(a, b) {
  const dLat = rad(b[1] - a[1]);
  const dLng = rad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function bearing(a, b) {
  const φ1 = rad(a[1]), φ2 = rad(b[1]), Δλ = rad(b[0] - a[0]);
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

/** Points interpolés sur le grand cercle entre a et b ([lng,lat]). */
export function greatCircle(a, b, steps) {
  const φ1 = rad(a[1]), λ1 = rad(a[0]), φ2 = rad(b[1]), λ2 = rad(b[0]);
  const d = haversine(a, b) / R;
  if (d < 1e-7 || steps < 2) return [a, b];
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const f = i / steps;
    const A = Math.sin((1 - f) * d) / Math.sin(d);
    const B = Math.sin(f * d) / Math.sin(d);
    const x = A * Math.cos(φ1) * Math.cos(λ1) + B * Math.cos(φ2) * Math.cos(λ2);
    const y = A * Math.cos(φ1) * Math.sin(λ1) + B * Math.cos(φ2) * Math.sin(λ2);
    const z = A * Math.sin(φ1) + B * Math.sin(φ2);
    out.push([deg(Math.atan2(y, x)), deg(Math.atan2(z, Math.hypot(x, y)))]);
  }
  out[0] = a;
  out[out.length - 1] = b;
  return out;
}

/** Évite les sauts de 360° de longitude (antiméridien). */
export function unwrap(prev, pt) {
  let lng = pt[0];
  while (lng - prev[0] > 180) lng -= 360;
  while (lng - prev[0] < -180) lng += 360;
  return [lng, pt[1]];
}

/** Garde un point tous les `minKm` km (conserve toujours le dernier). */
export function decimate(coords, minKm) {
  if (coords.length < 3) return coords;
  const out = [coords[0]];
  for (let i = 1; i < coords.length - 1; i++) {
    if (haversine(out[out.length - 1], coords[i]) >= minKm) out.push(coords[i]);
  }
  out.push(coords[coords.length - 1]);
  return out;
}

const routeCache = new Map();
/** Itinéraire routier via OSRM (openstreetmap.de). Retourne null en cas d'échec. */
export async function roadRoute(a, b, profile) {
  const key = `${profile}|${a}|${b}`;
  if (routeCache.has(key)) return routeCache.get(key);
  const url = `https://routing.openstreetmap.de/routed-${profile}/route/v1/driving/${a[0]},${a[1]};${b[0]},${b[1]}?overview=full&geometries=geojson`;
  let res = null;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 9000);
    const r = await fetch(url, { signal: ctrl.signal });
    clearTimeout(timer);
    const j = await r.json();
    const c = j.routes && j.routes[0] && j.routes[0].geometry.coordinates;
    if (c && c.length > 1) res = decimate(c, 0.25);
  } catch (_) { /* repli sur la ligne droite */ }
  routeCache.set(key, res);
  return res;
}

/** Recherche de lieux (Nominatim). */
export async function searchPlaces(q) {
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=fr&q=${encodeURIComponent(q)}`;
  const r = await fetch(url);
  const j = await r.json();
  const seen = new Set();
  return j.map(p => ({
    name: p.name || p.display_name.split(',')[0],
    detail: p.display_name,
    lng: +p.lon,
    lat: +p.lat,
  })).filter(r => {
    const k = `${r.name}|${r.detail.split(',').slice(-2).join(',')}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export async function reverseName(lng, lat) {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&accept-language=fr&lat=${lat}&lon=${lng}`);
    const j = await r.json();
    const a = j.address || {};
    return a.city || a.town || a.village || a.county || a.state || a.country || j.name || 'Point';
  } catch (_) {
    return 'Point';
  }
}

/** Lit un fichier GPX → liste d'étapes. */
export function parseGPX(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('GPX invalide');
  const pt = el => ({ lng: +el.getAttribute('lon'), lat: +el.getAttribute('lat'), name: (el.querySelector('name') || {}).textContent });
  const named = [...doc.querySelectorAll('rtept, wpt')].map(pt);
  if (named.length >= 2) {
    return named.map((p, i) => ({ name: p.name || `Étape ${i + 1}`, lng: p.lng, lat: p.lat }));
  }
  const track = [...doc.querySelectorAll('trkpt')].map(pt);
  if (track.length < 2) throw new Error('Aucun point trouvé dans ce GPX');
  const coords = track.map(p => [p.lng, p.lat]);
  const total = coords.reduce((s, c, i) => (i ? s + haversine(coords[i - 1], c) : 0), 0);
  const kept = decimate(coords, Math.max(0.2, total / 80));
  return kept.map((c, i) => ({
    name: i === 0 ? 'Départ' : i === kept.length - 1 ? 'Arrivée' : `Point ${i}`,
    lng: c[0], lat: c[1], via: i !== 0 && i !== kept.length - 1, straight: true,
  }));
}
