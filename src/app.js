import { haversine, bearing, greatCircle, unwrap, roadRoute, searchPlaces, reverseName, parseGPX } from './geo.js';
import { AudioEngine, PRESET_LIST } from './audio.js';
import { loadCountries, countriesData, countryAt, flagImage, flagSync } from './countries.js';
import { makeSprites, HEADINGS } from './models3d.js';

const $ = id => document.getElementById(id);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = t => t * t * (3 - 2 * t);

/* ------------------------------------------------------------------ données */
const VEHICLES = [
  { id: 'plane', emoji: '✈️', label: 'Avion', path: 'air', faces: 'ne' },
  { id: 'car', emoji: '🚗', label: 'Voiture', path: 'road', profile: 'car', faces: 'left' },
  { id: 'moto', emoji: '🏍️', label: 'Moto', path: 'road', profile: 'car', faces: 'left' },
  { id: 'camper', emoji: '🚐', label: 'Camping-car', path: 'road', profile: 'car', faces: 'left' },
  { id: 'bus', emoji: '🚌', label: 'Bus', path: 'road', profile: 'car', faces: 'left' },
  { id: 'train', emoji: '🚆', label: 'Train', path: 'air', faces: 'left' },
  { id: 'ship', emoji: '🚢', label: 'Bateau', path: 'air', faces: 'left' },
  { id: 'bike', emoji: '🚴', label: 'Vélo', path: 'road', profile: 'bike', faces: 'right' },
  { id: 'walk', emoji: '🚶', label: 'Marche', path: 'road', profile: 'foot', faces: 'right' },
  { id: 'heli', emoji: '🚁', label: 'Hélicoptère', path: 'air', faces: 'left' },
  { id: 'rocket', emoji: '🚀', label: 'Fusée', path: 'air', faces: 'ne' },
];
const VEH = Object.fromEntries(VEHICLES.map(v => [v.id, v]));

const tiles = (u, subs) => (subs ? subs.map(s => u.replace('{s}', s)) : [u]);
const STYLES = {
  sat: { tiles: tiles('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'), max: 18, attr: 'Imagery © Esri, Maxar, Earthstar Geographics' },
  topo: { tiles: tiles('https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}'), max: 18, attr: 'Tiles © Esri' },
  dark: { tiles: tiles('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}@2x.png', ['a', 'b', 'c', 'd']), max: 18, attr: '© OpenStreetMap, © CARTO' },
  light: { tiles: tiles('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}@2x.png', ['a', 'b', 'c', 'd']), max: 18, attr: '© OpenStreetMap, © CARTO' },
};

const DEFAULTS = () => ({
  title: 'Mon tour du monde',
  stops: [],
  set: {
    ratio: '9:16', duration: 30, size: 1.3, zoom: 6, camera: 'cinematic', style: 'sat', globe: false,
    color: '#ffcc00', width: 5, dashed: false, labels: true, unit: 'km', roads: true, defVeh: 'plane',
    music: 'voyage', volume: 0.7, res: '720', preload: true, highlight: true, model3d: true,
  },
});
let S = DEFAULTS();
let uid = 1;
const newStop = (name, lng, lat, extra = {}) => ({ id: uid++, name, lng, lat, veh: S.set.defVeh, ...extra });

function demo() {
  S = DEFAULTS();
  S.stops = [
    newStop('Paris', 2.3522, 48.8566), newStop('New York', -74.006, 40.7128), newStop('Rio de Janeiro', -43.1729, -22.9068),
    newStop('Le Cap', 18.4241, -33.9249), newStop('Dubaï', 55.2708, 25.2048), newStop('Tokyo', 139.6917, 35.6895),
  ];
}

/* ------------------------------------------------------------------ état d'exécution */
let map, P = null, TL = [], T = 0, playing = false, recording = false, lastNow = 0, mapReady = false;
let buildToken = 0, lastReached = -2, fitCache = {}, addMode = false;
const audio = new AudioEngine();
const sprites = new Map();      // id véhicule -> ImageData[] (caps)
const spriteFail = new Set();
const photoImgs = new Map();    // id étape -> HTMLImageElement
let photoTarget = null, hiddenDuringRec = false;

/* ------------------------------------------------------------------ carte */
function styleSpec() {
  const st = STYLES[S.set.style];
  return {
    version: 8,
    glyphs: 'https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf',
    projection: { type: S.set.globe ? 'globe' : 'mercator' },
    sources: { base: { type: 'raster', tiles: st.tiles, tileSize: 256, maxzoom: st.max, attribution: st.attr } },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#04060c' } },
      { id: 'base', type: 'raster', source: 'base' },
    ],
  };
}

function emojiImage(emoji, flip) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d');
  if (flip) { x.translate(128, 0); x.scale(-1, 1); }
  x.font = '96px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  x.shadowColor = 'rgba(0,0,0,.55)';
  x.shadowBlur = 10;
  x.fillText(emoji, 64, 70);
  return x.getImageData(0, 0, 128, 128);
}

function setupLayers() {
  for (const v of VEHICLES) {
    for (const f of [false, true]) {
      const name = `${v.id}-${f ? 'f' : 'n'}`;
      if (!map.hasImage(name)) map.addImage(name, emojiImage(v.emoji, f));
    }
  }
  for (const [id, arr] of sprites) arr.forEach((img, k) => { const n = `${id}#${k}`; if (!map.hasImage(n)) map.addImage(n, img); });
  const empty = { type: 'FeatureCollection', features: [] };
  map.addSource('countries', { type: 'geojson', data: countriesData() || empty });
  const none = ['in', ['get', 'iso'], ['literal', []]];
  map.addLayer({ id: 'country-fill', type: 'fill', source: 'countries', filter: none, paint: { 'fill-color': S.set.color, 'fill-opacity': 0.22 } });
  map.addLayer({ id: 'country-line', type: 'line', source: 'countries', filter: none, paint: { 'line-color': '#ffffff', 'line-width': 2.2, 'line-opacity': 0.9 } });
  for (const id of ['route-full', 'route-trail', 'stops', 'vehicle']) map.addSource(id, { type: 'geojson', data: empty });
  map.addLayer({ id: 'route-full', type: 'line', source: 'route-full', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-opacity': 0.35, 'line-width': 2.5, 'line-dasharray': [1.5, 2] } });
  map.addLayer({ id: 'route-trail-glow', type: 'line', source: 'route-trail', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': S.set.color, 'line-opacity': 0.3, 'line-width': S.set.width * 2.6, 'line-blur': 6 } });
  map.addLayer({ id: 'route-trail', type: 'line', source: 'route-trail', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': S.set.color, 'line-width': S.set.width } });
  map.addLayer({ id: 'stop-dot', type: 'circle', source: 'stops', filter: ['==', ['get', 'shown'], 1], paint: { 'circle-radius': ['case', ['==', ['get', 'end'], 1], 8, 6], 'circle-color': '#ffffff', 'circle-stroke-width': 3, 'circle-stroke-color': S.set.color } });
  map.addLayer({
    id: 'stop-label', type: 'symbol', source: 'stops', filter: ['==', ['get', 'shown'], 1],
    layout: { 'text-field': ['get', 'name'], 'text-font': ['Open Sans Regular,Arial Unicode MS Regular'], 'text-size': 15, 'text-offset': [0, 1.1], 'text-anchor': 'top', 'text-allow-overlap': true, visibility: S.set.labels ? 'visible' : 'none' },
    paint: { 'text-color': '#ffffff', 'text-halo-color': 'rgba(0,0,0,.85)', 'text-halo-width': 2 },
  });
  map.addLayer({
    id: 'stop-flag', type: 'symbol', source: 'stops', filter: ['==', ['get', 'shown'], 1],
    layout: { 'icon-image': ['get', 'flag'], 'icon-size': 0.4, 'icon-offset': [0, -62], 'icon-allow-overlap': true, 'icon-ignore-placement': true },
  });
  map.addLayer({
    id: 'vehicle', type: 'symbol', source: 'vehicle',
    layout: { 'icon-image': ['get', 'img'], 'icon-size': ['*', ['get', 'sz'], S.set.size], 'icon-rotate': ['get', 'rot'], 'icon-rotation-alignment': 'map', 'icon-allow-overlap': true, 'icon-ignore-placement': true },
  });
  mapReady = true;
  refreshSources();
  applyTime(T);
}

function initMap() {
  map = new maplibregl.Map({
    container: 'map', style: styleSpec(), center: [10, 30], zoom: 1.4, attributionControl: false,
    canvasContextAttributes: { preserveDrawingBuffer: true, antialias: true }, maxTileCacheSize: 600, fadeDuration: 0,
    dragRotate: false, pitchWithRotate: false, touchPitch: false,
  });
  map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
  map.once('load', () => {
    const at = document.querySelector('.maplibregl-ctrl-attrib');
    if (at) { at.classList.remove('maplibregl-compact-show'); at.removeAttribute('open'); }
  });
  map.on('style.load', () => { mapReady = false; setupLayers(); });
  map.on('render', composite);
  map.on('styleimagemissing', () => {});
  map.on('click', async e => {
    if (!addMode) return;
    const name = await reverseName(e.lngLat.lng, e.lngLat.lat);
    addStop(newStop(name, e.lngLat.lng, e.lngLat.lat));
  });
}

function refreshStyle() { mapReady = false; map.setStyle(styleSpec()); }

/* ------------------------------------------------------------------ construction du trajet */
let buildTimer = null;
function scheduleBuild() { clearTimeout(buildTimer); buildTimer = setTimeout(buildPath, 250); }

async function buildPath() {
  const token = ++buildToken;
  const st = S.stops;
  annotate();
  if (st.length < 2) { P = null; TL = []; refreshSources(); renderStops(); applyTime(T); return; }
  const legs = [];
  let roadFail = false;
  for (let i = 0; i < st.length - 1; i++) {
    const a = [st[i].lng, st[i].lat], b = [st[i + 1].lng, st[i + 1].lat];
    const v = VEH[st[i].veh] || VEH.plane;
    let seg = null;
    if (v.path === 'road' && S.set.roads && !st[i].straight) {
      seg = await roadRoute(a, b, v.profile);
      if (token !== buildToken) return;
      if (!seg) roadFail = true;
    }
    if (!seg) seg = greatCircle(a, b, clamp(Math.round(haversine(a, b) / 40), 2, 160));
    legs.push(seg);
  }
  if (roadFail) toast('Itinéraire routier indisponible pour un trajet : ligne droite utilisée.');
  const coords = [legs[0][0]];
  const stopIdx = [0];
  for (const seg of legs) {
    for (let k = 1; k < seg.length; k++) coords.push(unwrap(coords[coords.length - 1], seg[k]));
    stopIdx.push(coords.length - 1);
  }
  const cum = new Float64Array(coords.length);
  for (let k = 1; k < coords.length; k++) cum[k] = cum[k - 1] + haversine(coords[k - 1], coords[k]);
  P = { coords, cum, stopIdx, stopDist: stopIdx.map(i => cum[i]), total: cum[cum.length - 1] };
  computeRuns();
  fitCache = {};
  buildTimeline();
  refreshSources();
  renderStops();
  applyTime(T);
  ensureSprites();
}

/** Pays réellement traversés : suite de segments {iso, name, d0, d1} le long du trajet. */
function computeRuns() {
  if (!P) return;
  P.runs = [];
  if (!countriesData()) return;
  const step = clamp(P.total / 6000, 1, 10);
  P.step = step;
  let cur = null;
  for (let d = 0; d <= P.total + 1e-6; d += step) {
    const [lng, lat] = posAt(d);
    const c = countryAt(lng, lat, false);
    const iso = c ? c.iso : '';
    if (cur && cur.iso === iso) cur.d1 = d;
    else { cur = { iso, name: c ? c.name : '', d0: d, d1: d }; if (iso) P.runs.push(cur); }
  }
  P.runs.forEach(r => ensureFlag(r.iso));
}

let hlKey = null;
function updateHighlight(d, reached) {
  if (!mapReady || !map.getLayer('country-fill')) return;
  const runs = (P && P.runs) || [];
  const n = d === null ? runs.length : runs.filter(r => r.d0 <= d).length;
  const key = `${S.set.highlight}|${n}|${reached}|${runs.length}|${S.stops.length}`;
  if (key === hlKey) return;
  hlKey = key;
  const set = new Set();
  if (S.set.highlight) {
    runs.slice(0, n).forEach(r => set.add(r.iso));
    S.stops.forEach((st, i) => { if (st.iso && (reached === null || i <= reached)) set.add(st.iso); });
  }
  const f = ['in', ['get', 'iso'], ['literal', [...set]]];
  map.setFilter('country-fill', f);
  map.setFilter('country-line', f);
}

function shownStops() {
  return S.stops.map((s, i) => i).filter(i => !S.stops[i].via || i === 0 || i === S.stops.length - 1);
}

function buildTimeline() {
  TL = [];
  if (!P) return;
  const sh = shownStops();
  const D = S.set.duration;
  const base = Math.min(1.1, D * 0.04);
  const photoPause = Math.min(3.2, Math.max(base, D * 0.09));
  const pauseOf = si => (S.stops[si].photo ? photoPause : base);
  const moveTotal = Math.max(D * 0.5, D - sh.reduce((a, si) => a + pauseOf(si), 0));
  const hops = [];
  for (let k = 0; k < sh.length - 1; k++) {
    const d0 = P.stopDist[sh[k]], d1 = P.stopDist[sh[k + 1]];
    hops.push({ a: sh[k], b: sh[k + 1], d0, d1, w: Math.max(1, d1 - d0) ** 0.6 });
  }
  const wsum = hops.reduce((s, h) => s + h.w, 0);
  let t = 0;
  sh.forEach((si, k) => {
    TL.push({ kind: 'pause', stop: si, t0: t, t1: t + pauseOf(si) });
    t += pauseOf(si);
    if (k < hops.length) {
      const h = hops[k];
      const dur = (h.w / wsum) * moveTotal;
      TL.push({ kind: 'move', hop: k, ...h, t0: t, t1: t + dur });
      t += dur;
    }
  });
  const scale = D / t;
  TL.forEach(e => { e.t0 *= scale; e.t1 *= scale; });
}

function posAt(d) {
  const { cum, coords } = P;
  d = clamp(d, 0, P.total);
  let lo = 0, hi = cum.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= d) lo = m; else hi = m; }
  const span = cum[hi] - cum[lo] || 1;
  const f = (d - cum[lo]) / span;
  return [lerp(coords[lo][0], coords[hi][0], f), lerp(coords[lo][1], coords[hi][1], f)];
}

function hopFit(entry) {
  const key = entry.hop;
  if (fitCache[key]) return fitCache[key];
  const i0 = P.stopIdx[entry.a], i1 = P.stopIdx[entry.b];
  const b = new maplibregl.LngLatBounds();
  for (let i = i0; i <= i1; i++) b.extend(P.coords[i]);
  let zoom = 4;
  try {
    const cam = map.cameraForBounds(b, { padding: { top: 150, bottom: 190, left: 50, right: 50 } });
    if (cam && isFinite(cam.zoom)) zoom = cam.zoom;
  } catch (_) { /* ignore */ }
  return (fitCache[key] = { zoom, center: b.getCenter().toArray() });
}

function evalAt(t) {
  const last = TL[TL.length - 1];
  let e = TL.find(x => t < x.t1) || last;
  let d, u = 0, reached;
  if (e.kind === 'pause') { d = P.stopDist[e.stop]; reached = e.stop; }
  else {
    u = clamp((t - e.t0) / (e.t1 - e.t0), 0, 1);
    const eased = lerp(u, smooth(u), 0.55);
    d = lerp(e.d0, e.d1, eased);
    reached = e.a;
    if (u >= 1) reached = e.b;
  }
  return { e, d, u, reached };
}

/* ------------------------------------------------------------------ rendu d'une image */
const ov = { dist: 0, leg: '' };
let heading = 0;

function applyTime(t) {
  if (!map || !mapReady) return;
  const S_ = S.set;
  if (!P || !TL.length || P.stopIdx.length !== S.stops.length) {
    $('ovDist').textContent = '';
    $('ovLeg').textContent = '';
    $('ovTitle').textContent = S.title;
    ov.dist = 0; ov.leg = '';
    return;
  }
  const { e, d, u, reached } = evalAt(t);
  const pos = posAt(d);

  // cap du véhicule
  const eps = Math.max(P.total * 0.004, 0.3);
  const ahead = posAt(Math.min(P.total, d + eps));
  const behind = posAt(Math.max(0, d - eps));
  if (ahead[0] !== behind[0] || ahead[1] !== behind[1]) heading = bearing(behind, ahead);

  // trajectoire déjà parcourue
  const { cum, coords } = P;
  let lo = 0, hi = cum.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= d) lo = m; else hi = m; }
  const trail = coords.slice(0, lo + 1).concat([pos]);
  map.getSource('route-trail').setData({ type: 'Feature', geometry: { type: 'LineString', coordinates: trail.length > 1 ? trail : [pos, pos] } });

  // véhicule
  let legIdx = 0;
  while (legIdx < S.stops.length - 2 && P.stopDist[legIdx + 1] <= d) legIdx++;
  const v = VEH[S.stops[legIdx].veh] || VEH.plane;
  const east = Math.sin((heading * Math.PI) / 180) > 0;
  let img, rot = 0, sz = 0.5;
  const arr = S_.model3d ? sprites.get(v.id) : null;
  if (arr) { img = `${v.id}#${Math.round((heading / 360) * HEADINGS) % HEADINGS}`; sz = 0.45; }
  else if (v.faces === 'ne') { img = `${v.id}-n`; rot = heading - 45; }
  else if (v.faces === 'left') img = `${v.id}-${east ? 'f' : 'n'}`;
  else img = `${v.id}-${east ? 'n' : 'f'}`;
  map.getSource('vehicle').setData({ type: 'Feature', properties: { img, rot, sz }, geometry: { type: 'Point', coordinates: pos } });

  // lieux visibles
  const progressive = recording || t > 0.01;
  const key = progressive ? reached : -1;
  if (key !== lastReached) { lastReached = key; updateStopsSource(progressive ? reached : null); }
  updateHighlight(progressive ? d : null, progressive ? reached : null);

  // caméra
  const near = S_.zoom;
  if (S_.camera === 'overview') {
    if (!fitCache.all) {
      const b = new maplibregl.LngLatBounds();
      coords.forEach(c => b.extend(c));
      const cam = map.cameraForBounds(b, { padding: { top: 150, bottom: 190, left: 50, right: 50 } });
      fitCache.all = { zoom: cam ? cam.zoom : 2, center: b.getCenter().toArray() };
    }
    map.jumpTo({ center: fitCache.all.center, zoom: fitCache.all.zoom });
  } else if (S_.camera === 'follow' || e.kind === 'pause') {
    map.jumpTo({ center: pos, zoom: near });
  } else {
    const fit = hopFit(e);
    const far = Math.min(fit.zoom, near);
    const w = smooth(clamp(Math.sin(Math.PI * u) * 1.7, 0, 1));
    const c = [lerp(pos[0], fit.center[0], w * 0.85), lerp(pos[1], fit.center[1], w * 0.85)];
    map.jumpTo({ center: c, zoom: lerp(near, far, w) });
  }

  // incrustations
  const unit = S_.unit === 'mi' ? 0.621371 : 1;
  ov.dist = Math.round(d * unit);
  const from = S.stops[e.kind === 'pause' ? e.stop : e.a].name;
  ov.leg = e.kind === 'pause'
    ? (e.stop === S.stops.length - 1 ? `🏁 ${from}` : `📍 ${from}`)
    : `${from}  →  ${S.stops[e.b].name}`;
  const here = e.kind === 'pause' ? S.stops[e.stop] : null;
  const run = (P.runs || []).filter(r => r.d0 <= d + 1e-6 && d <= r.d1 + (P.step || 5)).pop();
  ov.country = run ? { iso: run.iso, name: run.name } : here && here.country ? { iso: here.iso, name: here.country } : null;
  const cEl = $('ovCountry');
  cEl.hidden = !ov.country;
  if (ov.country) {
    cEl.querySelector('span').textContent = ov.country.name;
    const im = cEl.querySelector('img');
    const src = flagSync.get(ov.country.iso);
    im.hidden = !src;
    if (src && im.src !== src.src) im.src = src.src;
  }
  ov.photo = null;
  const pc = $('ovPhoto');
  if (here && here.photo) {
    const p = (t - e.t0) / (e.t1 - e.t0);
    const a = smooth(clamp(p * 5, 0, 1)) * smooth(clamp((1 - p) * 5, 0, 1));
    ov.photo = { id: here.id, name: here.name, a };
    pc.hidden = false;
    const im = pc.querySelector('img');
    if (im.dataset.id !== String(here.id)) { im.src = here.photo; im.dataset.id = here.id; pc.querySelector('span').textContent = here.name; }
    pc.style.setProperty('--a', a);
    pc.style.setProperty('--s', 0.85 + 0.15 * a);
  } else pc.hidden = true;
  $('ovDist').textContent = `${ov.dist.toLocaleString('fr-FR')} ${S_.unit}`;
  $('ovLeg').textContent = ov.leg;
  $('ovTitle').textContent = S.title;
}

function refreshSources() {
  if (!mapReady) return;
  map.getSource('route-full').setData(P ? { type: 'Feature', geometry: { type: 'LineString', coordinates: P.coords } } : { type: 'FeatureCollection', features: [] });
  lastReached = -2;
  hlKey = null;
  updateStopsSource(null);
  if (map.getLayer('route-trail')) {
    for (const id of ['route-trail', 'route-trail-glow', 'country-fill']) map.setPaintProperty(id, id === 'country-fill' ? 'fill-color' : 'line-color', S.set.color);
    map.setPaintProperty('route-trail', 'line-width', S.set.width);
    map.setPaintProperty('route-trail-glow', 'line-width', S.set.width * 2.6);
    map.setPaintProperty('stop-dot', 'circle-stroke-color', S.set.color);
    map.setLayoutProperty('stop-label', 'visibility', S.set.labels ? 'visible' : 'none');
    map.setLayoutProperty('vehicle', 'icon-size', ['*', ['get', 'sz'], S.set.size]);
    map.setPaintProperty('route-full', 'line-dasharray', S.set.dashed ? [1.5, 2] : [1, 0]);
  }
}

function updateStopsSource(reached) {
  if (!mapReady) return;
  const features = S.stops.map((s, i) => {
    const ll = P ? P.coords[P.stopIdx[i]] : [s.lng, s.lat];
    const hidden = s.via && i !== 0 && i !== S.stops.length - 1;
    return {
      type: 'Feature',
      properties: { name: s.name, flag: s.iso && map.hasImage(`flag-${s.iso}`) ? `flag-${s.iso}` : '', shown: !hidden && (reached === null || i <= reached) ? 1 : 0, end: i === 0 || i === S.stops.length - 1 ? 1 : 0 },
      geometry: { type: 'Point', coordinates: ll },
    };
  });
  map.getSource('stops').setData({ type: 'FeatureCollection', features });
}

async function ensureFlag(iso) {
  if (!iso || flagSync.has(iso)) return;
  const img = await flagImage(iso);
  if (!img) return;
  flagSync.set(iso, img);
  if (mapReady && !map.hasImage(`flag-${iso}`)) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    c.getContext('2d').drawImage(img, 0, 0, 64, 64);
    map.addImage(`flag-${iso}`, c.getContext('2d').getImageData(0, 0, 64, 64));
    lastReached = -2;
    applyTime(T);
  }
}

function annotate() {
  S.stops.forEach(s => {
    const c = countryAt(s.lng, s.lat);
    s.iso = c ? c.iso : '';
    s.country = c ? c.name : '';
    if (s.photo && !photoImgs.has(s.id)) setPhotoImg(s);
    ensureFlag(s.iso);
  });
}

function setPhotoImg(s) {
  const img = new Image();
  img.src = s.photo;
  photoImgs.set(s.id, img);
}

async function ensureSprites() {
  for (const id of new Set(S.stops.map(s => s.veh))) {
    if (sprites.has(id) || spriteFail.has(id)) continue;
    try {
      const arr = await makeSprites(id);
      sprites.set(id, arr);
      if (mapReady) arr.forEach((img, k) => { const n = `${id}#${k}`; if (!map.hasImage(n)) map.addImage(n, img); });
    } catch (err) { spriteFail.add(id); console.warn('Modèle 3D indisponible, repli emoji', id, err); }
  }
  applyTime(T);
}

/* ------------------------------------------------------------------ lecture */
function fmtTime(s) { const m = Math.floor(s / 60); return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`; }
function updateTransport() {
  const D = S.set.duration;
  $('scrub').value = Math.round((T / D) * 1000);
  $('timeOut').textContent = `${fmtTime(T)} / ${fmtTime(D)}`;
}

function seek(t) { T = clamp(t, 0, S.set.duration); applyTime(T); updateTransport(); }

async function play() {
  if (!P) { toast('Ajoute au moins 2 étapes.'); return; }
  if (T >= S.set.duration - 0.05) T = 0;
  loop.fading = false;
  playing = true;
  $('playBtn').textContent = '⏸';
  lastNow = performance.now();
  audio.setVolume(S.set.volume);
  await audio.start(T);
  lastNow = performance.now();
  requestAnimationFrame(loop);
}

function pause() {
  playing = false;
  $('playBtn').textContent = '▶';
  audio.stop();
}

function loop(now) {
  if (!playing) return;
  T += (now - lastNow) / 1000;
  lastNow = now;
  const D = S.set.duration;
  if (T >= D) {
    seek(D);
    if (recording) { playing = false; onPlaybackEnd(); return; }
    pause();
    return;
  }
  const rest = D - T;
  if (rest < 2 && !loop.fading) { loop.fading = true; audio.fadeOut(rest); }
  applyTime(T);
  updateTransport();
  requestAnimationFrame(loop);
}

/* ------------------------------------------------------------------ export vidéo */
let recCanvas = null, recCtx = null, recorder = null, recChunks = [], onPlaybackEnd = () => {};

function ratioParts() { const [a, b] = S.set.ratio.split(':').map(Number); return [a, b]; }

function composite() {
  if (!recording || !recCtx) return;
  const w = recCanvas.width, h = recCanvas.height;
  const src = map.getCanvas();
  const s = Math.max(w / src.width, h / src.height);
  recCtx.drawImage(src, (w - src.width * s) / 2, (h - src.height * s) / 2, src.width * s, src.height * s);
  // dégradés
  let g = recCtx.createLinearGradient(0, 0, 0, h * 0.2);
  g.addColorStop(0, 'rgba(0,0,0,.65)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  recCtx.fillStyle = g; recCtx.fillRect(0, 0, w, h * 0.2);
  g = recCtx.createLinearGradient(0, h * 0.78, 0, h);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.65)');
  recCtx.fillStyle = g; recCtx.fillRect(0, h * 0.78, w, h * 0.22);
  drawPhoto(w, h);
  recCtx.fillStyle = '#fff';
  recCtx.shadowColor = 'rgba(0,0,0,.8)'; recCtx.shadowBlur = w * 0.012;
  recCtx.textBaseline = 'alphabetic';
  recCtx.textAlign = 'center';
  recCtx.font = `800 ${w * 0.06}px system-ui, "Segoe UI", sans-serif`;
  recCtx.fillText(S.title, w / 2, w * 0.05 + w * 0.06, w * 0.9);
  recCtx.textAlign = 'left';
  recCtx.font = `800 ${w * 0.08}px system-ui, "Segoe UI", sans-serif`;
  recCtx.fillText(`${ov.dist.toLocaleString('fr-FR')} ${S.set.unit}`, w * 0.05, h - w * 0.06);
  recCtx.font = `600 ${w * 0.042}px system-ui, "Segoe UI", sans-serif`;
  recCtx.fillText(ov.leg, w * 0.05, h - w * 0.06 - w * 0.095, w * 0.9);
  if (ov.country) {
    const fy = h - w * 0.06 - w * 0.095 - w * 0.062;
    const fi = flagSync.get(ov.country.iso);
    let tx = w * 0.05;
    if (fi) { recCtx.drawImage(fi, tx, fy - w * 0.042, w * 0.05, w * 0.05); tx += w * 0.065; }
    recCtx.font = `700 ${w * 0.046}px system-ui, "Segoe UI", sans-serif`;
    recCtx.fillText(ov.country.name, tx, fy, w * 0.8);
  }
  recCtx.shadowBlur = 0;
  recCtx.font = `${Math.max(10, w * 0.016)}px system-ui, sans-serif`;
  recCtx.fillStyle = 'rgba(255,255,255,.75)';
  recCtx.textAlign = 'right';
  recCtx.fillText(STYLES[S.set.style].attr, w - w * 0.02, h - w * 0.015);
}

function drawPhoto(w, h) {
  if (!ov.photo || ov.photo.a <= 0.01) return;
  const img = photoImgs.get(ov.photo.id);
  if (!img || !img.complete || !img.naturalWidth) return;
  const cw = w * 0.62, pad = w * 0.03, ph = cw - pad * 2, ch = pad + ph + w * 0.09;
  const x = recCtx;
  x.save();
  x.globalAlpha = ov.photo.a;
  x.translate(w / 2, h * 0.45);
  x.rotate((-3 * Math.PI) / 180);
  const sc = 0.85 + 0.15 * ov.photo.a;
  x.scale(sc, sc);
  x.shadowColor = 'rgba(0,0,0,.5)'; x.shadowBlur = w * 0.04; x.shadowOffsetY = w * 0.015;
  x.fillStyle = '#fff';
  x.beginPath(); x.roundRect(-cw / 2, -ch / 2, cw, ch, w * 0.02); x.fill();
  x.shadowColor = 'transparent';
  const s = Math.max(ph / img.naturalWidth, ph / img.naturalHeight);
  x.beginPath(); x.rect(-cw / 2 + pad, -ch / 2 + pad, ph, ph); x.clip();
  x.drawImage(img, -cw / 2 + pad + (ph - img.naturalWidth * s) / 2, -ch / 2 + pad + (ph - img.naturalHeight * s) / 2, img.naturalWidth * s, img.naturalHeight * s);
  x.restore();
  x.save();
  x.globalAlpha = ov.photo.a;
  x.translate(w / 2, h * 0.45);
  x.rotate((-3 * Math.PI) / 180);
  x.scale(sc, sc);
  x.fillStyle = '#222'; x.textAlign = 'center'; x.font = `700 ${w * 0.045}px system-ui, "Segoe UI", sans-serif`;
  x.fillText(ov.photo.name, 0, ch / 2 - w * 0.03, cw * 0.9);
  x.restore();
}

const nextFrame = () => new Promise(r => requestAnimationFrame(() => r()));
async function settle(timeout) {
  await nextFrame();
  if (map.loaded() && map.areTilesLoaded()) return;
  await new Promise(res => { const t = setTimeout(res, timeout); map.once('idle', () => { clearTimeout(t); res(); }); });
}

function pickMime() {
  const list = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  return list.find(m => window.MediaRecorder && MediaRecorder.isTypeSupported(m)) || '';
}

async function exportVideo(opts = {}) {
  if (!P) { toast('Ajoute au moins 2 étapes.'); return null; }
  if (!window.MediaRecorder) { toast("Ton navigateur ne supporte pas l'enregistrement vidéo."); return null; }
  let result = null, wake = null;
  hiddenDuringRec = false;
  pause();
  const btn = $('exportBtn'), box = $('exportOverlay');
  btn.disabled = true;
  const [rw, rh] = ratioParts();
  const short = +S.set.res;
  const outW = Math.round((rw <= rh ? short : (short * rw) / rh) / 2) * 2;
  const outH = Math.round((rw <= rh ? (short * rh) / rw : short) / 2) * 2;
  const stage = $('stage');
  const cssW = stage.clientWidth;
  const prevRatio = map.getPixelRatio();
  const setBox = (txt, p) => { box.hidden = false; box.innerHTML = `<div>${txt}</div>${p == null ? '' : `<progress max="1" value="${p}"></progress>`}`; };

  try {
    audio.init();
    await Promise.race([audio.ctx.resume(), new Promise(r => setTimeout(r, 1500))]);
    try { wake = await Promise.race([navigator.wakeLock.request('screen'), new Promise((_, rj) => setTimeout(rj, 1500))]); } catch (_) { /* optionnel */ }
    await ensureSprites();
    map.setPixelRatio(clamp(outW / cssW, 1, 8));
    map.resize();
    recCanvas = document.createElement('canvas');
    recCanvas.width = outW; recCanvas.height = outH;
    recCtx = recCanvas.getContext('2d');

    recording = true;
    lastReached = -2;
    if (S.set.preload) {
      const steps = clamp(Math.round(S.set.duration * 2), 24, 90);
      for (let i = 0; i <= steps; i++) {
        applyTime((i / steps) * S.set.duration);
        await settle(3000);
        setBox('Préchargement de la carte…', i / steps);
      }
    }
    seek(0);
    await settle(5000);
    setBox('Enregistrement en cours…', 0);

    const stream = recCanvas.captureStream(30);
    if (S.set.music !== 'none') audio.stream.getAudioTracks().forEach(tr => stream.addTrack(tr));
    const mime = pickMime();
    const bitrate = clamp(outW * outH * 30 * 0.18, 4e6, 60e6);
    recChunks = [];
    recorder = new MediaRecorder(stream, { mimeType: mime || undefined, videoBitsPerSecond: bitrate, audioBitsPerSecond: 192000 });
    recorder.ondataavailable = ev => { if (ev.data.size) recChunks.push(ev.data); };
    const stopped = new Promise(res => { recorder.onstop = res; });
    recorder.start(250);

    const prog = setInterval(() => setBox('Enregistrement en cours…', T / S.set.duration), 300);
    const ended = new Promise(res => { onPlaybackEnd = res; });
    loop.fading = false;
    T = 0;
    playing = true;
    audio.setVolume(S.set.volume);
    await Promise.race([audio.start(0), new Promise(r => setTimeout(r, 1500))]);
    lastNow = performance.now();
    requestAnimationFrame(loop);
    await ended;
    clearInterval(prog);
    await new Promise(r => setTimeout(r, 700));
    recorder.stop();
    audio.stop();
    await stopped;

    const ext = (recorder.mimeType || mime).includes('mp4') ? 'mp4' : 'webm';
    const blob = new Blob(recChunks, { type: recorder.mimeType || mime || 'video/webm' });
    if (blob.size < 2000) throw new Error('vidéo vide (enregistrement interrompu)');
    if (opts.download !== false && !window.RouteReel.noDownload) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${(S.title || 'voyage').replace(/[^\w\-]+/g, '_')}.${ext}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    }
    result = window.RouteReel.lastExport = { blob, ext, w: outW, h: outH, mime: blob.type };
    $('exportStatus').textContent = `✅ Vidéo exportée (${outW}×${outH}, ${(blob.size / 1e6).toFixed(1)} Mo, .${ext}).` +
      (hiddenDuringRec ? ' ⚠️ L\'onglet a été masqué pendant l\'export : la vidéo peut saccader. Recommence en gardant l\'onglet visible.' : '');
  } catch (err) {
    console.error(err);
    $('exportStatus').textContent = `❌ Échec de l'export : ${err.message || err}`;
  } finally {
    if (wake) wake.release().catch(() => {});
    recording = false;
    recCtx = null;
    playing = false;
    $('playBtn').textContent = '▶';
    box.hidden = true;
    map.setPixelRatio(prevRatio);
    map.resize();
    btn.disabled = false;
    seek(0);
  }
  return result;
}

/* ------------------------------------------------------------------ interface */
let toastTimer;
function toast(msg) {
  const el = $('toast');
  el.textContent = msg; el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 3500);
}

function fmtDist(km) { return `${Math.round(km * (S.set.unit === 'mi' ? 0.621371 : 1)).toLocaleString('fr-FR')} ${S.set.unit}`; }

function renderStops() {
  const box = $('stops');
  box.innerHTML = '';
  const n = S.stops.length;
  S.stops.forEach((s, i) => {
    const row = document.createElement('div');
    row.className = 'stop';
    const num = document.createElement('span');
    num.className = `num${i === 0 ? ' first' : i === n - 1 ? ' last' : s.via ? ' via' : ''}`;
    num.textContent = i + 1;
    const input = document.createElement('input');
    input.type = 'text'; input.value = s.name;
    input.addEventListener('change', () => { s.name = input.value || 'Étape'; commit(false); });
    input.title = s.country || '';
    row.append(num, input);
    if (s.photo) {
      const th = document.createElement('img');
      th.src = s.photo; th.title = 'Retirer la photo'; th.className = 'thumb';
      th.addEventListener('click', () => { delete s.photo; photoImgs.delete(s.id); commit(true); });
      row.append(th);
    }
    const mk = (txt, title, fn, dis) => {
      const b = document.createElement('button');
      b.textContent = txt; b.title = title; b.disabled = !!dis;
      b.addEventListener('click', fn);
      row.append(b);
    };
    mk('📷', s.photo ? 'Changer la photo' : 'Ajouter une photo', () => { photoTarget = s; $('photoFile').click(); });
    mk('↑', 'Monter', () => moveStop(i, -1), i === 0);
    mk('↓', 'Descendre', () => moveStop(i, 1), i === n - 1);
    mk('✕', 'Supprimer', () => { S.stops.splice(i, 1); commit(true); });
    box.append(row);
    if (i < n - 1) {
      const leg = document.createElement('div');
      leg.className = 'leg';
      const km = P && P.stopIdx.length === n ? P.stopDist[i + 1] - P.stopDist[i] : haversine([s.lng, s.lat], [S.stops[i + 1].lng, S.stops[i + 1].lat]);
      const sel = document.createElement('select');
      VEHICLES.forEach(v => sel.add(new Option(`${v.emoji} ${v.label}`, v.id, false, v.id === s.veh)));
      sel.addEventListener('change', () => { s.veh = sel.value; commit(true); });
      const via = document.createElement('label');
      via.className = 'muted';
      via.title = "Étape de passage : pas de nom, pas de pause";
      via.innerHTML = '<input type="checkbox"> passage';
      const cb = via.querySelector('input');
      cb.checked = !!S.stops[i + 1].via;
      cb.disabled = i + 1 === n - 1;
      cb.addEventListener('change', () => { S.stops[i + 1].via = cb.checked; commit(true); });
      leg.append(document.createTextNode(`${fmtDist(km)} `), sel, via);
      box.append(leg);
    }
  });
}

function renderVehBar() {
  const bar = $('vehBar');
  bar.innerHTML = '';
  VEHICLES.forEach(v => {
    const b = document.createElement('button');
    b.textContent = v.emoji; b.title = v.label;
    b.className = v.id === S.set.defVeh ? 'on' : '';
    b.addEventListener('click', () => {
      S.set.defVeh = v.id;
      S.stops.forEach(s => (s.veh = v.id));
      renderVehBar();
      commit(true);
    });
    bar.append(b);
  });
}

function moveStop(i, d) {
  const j = i + d;
  if (j < 0 || j >= S.stops.length) return;
  [S.stops[i], S.stops[j]] = [S.stops[j], S.stops[i]];
  commit(true);
}

function addStop(s) {
  S.stops.push(s);
  commit(true);
  if (S.stops.length === 1) map.jumpTo({ center: [s.lng, s.lat], zoom: 5 });
}

function shrinkImage(file, max = 720) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file);
    const im = new Image();
    im.onload = () => {
      const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      res(c.toDataURL('image/jpeg', 0.82));
    };
    im.onerror = rej;
    im.src = url;
  });
}

let quotaWarned = false;
function save() {
  try { localStorage.setItem('routereel:v1', JSON.stringify(S)); }
  catch (_) {
    if (!quotaWarned) { quotaWarned = true; toast('Photos trop lourdes pour la sauvegarde auto : utilise « Sauver le projet ».'); }
  }
}

/** Applique une modification : sauvegarde et, si le trajet change, le reconstruit. */
function commit(rebuild) {
  save();
  if (rebuild) { scheduleBuild(); renderStops(); }
  else { applyTime(T); }
}

function syncStage() {
  const [a, b] = ratioParts();
  const stage = $('stage');
  stage.style.setProperty('--ar', `${a}/${b}`);
  stage.style.setProperty('--arn', a / b);
  requestAnimationFrame(() => map && map.resize());
}

function syncUI() {
  const s = S.set;
  $('title').value = S.title;
  for (const id of ['ratio', 'camera', 'style', 'unit', 'res', 'music']) $(id).value = s[id];
  for (const id of ['duration', 'size', 'zoom', 'width', 'volume']) $(id).value = s[id];
  for (const id of ['color']) $(id).value = s[id];
  for (const id of ['globe', 'dashed', 'labels', 'roads', 'preload', 'highlight', 'model3d']) $(id).checked = s[id];
  outputs();
  renderVehBar();
  renderStops();
  syncStage();
}

function outputs() {
  $('durOut').textContent = `${S.set.duration} s`;
  $('sizeOut').textContent = `${(+S.set.size).toFixed(1)}×`;
  $('zoomOut').textContent = S.set.zoom;
  $('widthOut').textContent = S.set.width;
}

function bind() {
  const num = id => $(id).addEventListener('input', () => {
    S.set[id] = +$(id).value;
    outputs();
    if (id === 'duration') { if (P && P.stopIdx.length === S.stops.length) buildTimeline(); T = Math.min(T, S.set.duration); }
    if (id === 'width' || id === 'size') refreshSources();
    if (id === 'volume') audio.setVolume(S.set.volume);
    if (id === 'zoom') fitCache = {};
    save(); applyTime(T); updateTransport();
  });
  ['duration', 'size', 'zoom', 'width', 'volume'].forEach(num);

  $('title').addEventListener('input', () => { S.title = $('title').value; save(); applyTime(T); });
  $('ratio').addEventListener('change', () => { S.set.ratio = $('ratio').value; fitCache = {}; syncStage(); save(); setTimeout(() => applyTime(T), 120); });
  $('camera').addEventListener('change', () => { S.set.camera = $('camera').value; save(); applyTime(T); });
  $('unit').addEventListener('change', () => { S.set.unit = $('unit').value; save(); renderStops(); applyTime(T); });
  $('res').addEventListener('change', () => { S.set.res = $('res').value; save(); });
  $('style').addEventListener('change', () => { S.set.style = $('style').value; save(); refreshStyle(); });
  $('globe').addEventListener('change', () => { S.set.globe = $('globe').checked; fitCache = {}; save(); refreshStyle(); });
  $('color').addEventListener('input', () => { S.set.color = $('color').value; refreshSources(); save(); });
  for (const id of ['dashed', 'labels', 'preload']) $(id).addEventListener('change', () => { S.set[id] = $(id).checked; refreshSources(); save(); });
  for (const id of ['highlight', 'model3d']) $(id).addEventListener('change', () => { S.set[id] = $(id).checked; lastReached = -2; refreshSources(); applyTime(T); save(); });
  $('photoFile').addEventListener('change', async e => {
    const f = e.target.files[0];
    if (!f || !photoTarget) return;
    try {
      photoTarget.photo = await shrinkImage(f);
      photoImgs.delete(photoTarget.id);
      setPhotoImg(photoTarget);
      commit(true);
    } catch (_) { toast('Image illisible.'); }
    e.target.value = '';
  });
  $('roads').addEventListener('change', () => { S.set.roads = $('roads').checked; commit(true); });

  // musique
  $('music').addEventListener('change', () => {
    S.set.music = $('music').value;
    if (S.set.music === 'file' && !audio.url) { $('musicFile').click(); return; }
    audio.setMode(S.set.music); save();
    if (playing) audio.start(T);
  });
  $('musicBtn').addEventListener('click', () => $('musicFile').click());
  $('musicFile').addEventListener('change', e => {
    const f = e.target.files[0];
    if (!f) return;
    audio.setFile(f);
    S.set.music = 'file';
    $('music').value = 'file';
    $('musicName').textContent = f.name;
    if (playing) audio.start(T);
  });

  // lecture
  $('playBtn').addEventListener('click', () => (playing ? pause() : play()));
  $('scrub').addEventListener('input', () => { if (playing) pause(); seek((+$('scrub').value / 1000) * S.set.duration); });
  document.addEventListener('keydown', e => {
    if (e.code === 'Space' && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) { e.preventDefault(); $('playBtn').click(); }
  });
  $('exportBtn').addEventListener('click', exportVideo);

  // recherche de lieux
  let st;
  $('search').addEventListener('input', () => {
    clearTimeout(st);
    const q = $('search').value.trim();
    const list = $('results');
    if (q.length < 2) { list.hidden = true; return; }
    st = setTimeout(async () => {
      try {
        const res = await searchPlaces(q);
        list.innerHTML = '';
        res.forEach(r => {
          const li = document.createElement('li');
          li.textContent = r.name;
          const sm = document.createElement('small');
          sm.textContent = r.detail;
          li.append(sm);
          li.addEventListener('click', () => { addStop(newStop(r.name, r.lng, r.lat)); list.hidden = true; $('search').value = ''; });
          list.append(li);
        });
        list.hidden = !res.length;
        if (!res.length) toast('Aucun résultat.');
      } catch (_) { toast('Recherche indisponible (réseau).'); }
    }, 450);
  });
  document.addEventListener('click', e => { if (!e.target.closest('.searchbox')) $('results').hidden = true; });
  $('addOnMap').addEventListener('click', () => {
    addMode = !addMode;
    $('addOnMap').classList.toggle('active', addMode);
    map.getCanvas().style.cursor = addMode ? 'crosshair' : '';
    if (addMode) toast('Clique sur la carte pour ajouter une étape.');
  });

  // GPX / projets
  $('gpxBtn').addEventListener('click', () => $('gpxFile').click());
  $('gpxFile').addEventListener('change', async e => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const pts = parseGPX(await f.text());
      S.stops = pts.map(p => newStop(p.name, p.lng, p.lat, { via: p.via, straight: p.straight }));
      commit(true);
      toast(`${pts.length} points importés.`);
    } catch (err) { toast(err.message); }
    e.target.value = '';
  });
  $('saveBtn').addEventListener('click', () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' }));
    a.download = `${(S.title || 'voyage').replace(/[^\w\-]+/g, '_')}.routereel.json`;
    a.click();
  });
  $('loadBtn').addEventListener('click', () => $('loadFile').click());
  $('loadFile').addEventListener('change', async e => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      S = { ...DEFAULTS(), ...j, set: { ...DEFAULTS().set, ...j.set } };
      uid = Math.max(1, ...S.stops.map(s => s.id || 0)) + 1;
      loadedProject();
    } catch (_) { toast('Fichier de projet invalide.'); }
    e.target.value = '';
  });
  $('demoBtn').addEventListener('click', () => { demo(); loadedProject(); });

  new ResizeObserver(() => map && map.resize()).observe($('stage'));
}

function loadedProject() {
  T = 0; fitCache = {};
  syncUI();
  audio.setMode(S.set.music === 'file' && !audio.url ? 'voyage' : S.set.music);
  if (S.set.music === 'file' && !audio.url) { S.set.music = 'voyage'; $('music').value = 'voyage'; }
  refreshStyle();
  buildTimeline();
  scheduleBuild();
  save();
  updateTransport();
}

/* ------------------------------------------------------------------ démarrage */
function boot() {
  const sel = $('music');
  sel.add(new Option('🔇 Aucune', 'none'));
  PRESET_LIST.forEach(p => sel.add(new Option(`🎵 ${p.label}`, p.id)));
  sel.add(new Option('📁 Mon fichier audio', 'file'));

  try {
    const saved = JSON.parse(localStorage.getItem('routereel:v1'));
    if (saved && saved.stops) {
      S = { ...DEFAULTS(), ...saved, set: { ...DEFAULTS().set, ...saved.set } };
      uid = Math.max(1, ...S.stops.map(s => s.id || 0)) + 1;
      if (S.set.music === 'file') S.set.music = 'voyage';
    } else demo();
  } catch (_) { demo(); }

  initMap();
  loadCountries().then(j => {
    if (!j) return;
    if (mapReady) map.getSource('countries').setData(j);
    annotate(); computeRuns(); lastReached = -2; refreshSources(); renderStops(); applyTime(T);
  });
  bind();
  syncUI();
  audio.setMode(S.set.music);
  buildTimeline();
  scheduleBuild();
  updateTransport();
}
boot();

window.RouteReel = { exportVideo, state: () => S, refresh: () => { annotate(); buildTimeline(); applyTime(T); renderStops(); } };
