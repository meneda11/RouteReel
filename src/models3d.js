// Véhicules 3D procéduraux (three.js) pré-rendus en sprites sur 48 caps.
// Chaque sprite est une image de la maquette vue d'en haut/3-4 : fonctionne en Mercator comme en globe
// et s'enregistre dans la vidéo sans couche WebGL personnalisée.
export const HEADINGS = 48;
const SIZE = 192;
let T = null, renderer = null, scene, camera;

async function three() {
  if (!T) T = await import('https://unpkg.com/three@0.170.0/build/three.module.js');
  return T;
}

function build(THREE, id) {
  const g = new THREE.Group();
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.1, ...o });
  const add = (geo, mat, x = 0, y = 0, z = 0, rot) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (rot) m.rotation.set(...rot);
    g.add(m);
    return m;
  };
  const box = (w, h, d, c, x, y, z, o) => add(new THREE.BoxGeometry(w, h, d), M(c, o), x, y, z);
  const cylZ = (r, len, c, x, y, z) => add(new THREE.CylinderGeometry(r, r, len, 20), M(c), x, y, z, [Math.PI / 2, 0, 0]);
  const cylX = (r, len, c, x, y, z) => add(new THREE.CylinderGeometry(r, r, len, 20), M(c), x, y, z, [0, 0, Math.PI / 2]);
  const sph = (r, c, x, y, z, s = [1, 1, 1]) => { const m = add(new THREE.SphereGeometry(r, 20, 14), M(c), x, y, z); m.scale.set(...s); return m; };
  const wheels = (xs, zs, r, w, y) => xs.forEach(x => zs.forEach(z => cylX(r, w, 0x1b1b1b, x, y, z)));
  const glass = 0x274a6b;

  switch (id) {
    case 'plane':
      cylZ(0.28, 3.2, 0xf4f6fa, 0, 0, 0);
      add(new THREE.ConeGeometry(0.28, 0.7, 20), M(0xf4f6fa), 0, 0, -1.95, [-Math.PI / 2, 0, 0]);
      add(new THREE.ConeGeometry(0.28, 0.9, 20), M(0xe9edf5), 0, 0.02, 2.0, [Math.PI / 2, 0, 0]);
      box(4.2, 0.07, 0.75, 0xdfe5ef, 0, -0.05, 0.1);
      box(1.5, 0.06, 0.45, 0xdfe5ef, 0, 0.05, 1.75);
      box(0.07, 0.65, 0.55, 0xe23b3b, 0, 0.45, 1.7);
      box(3.2, 0.03, 0.2, 0xe23b3b, 0, 0.0, 0.1);
      cylZ(0.13, 0.6, 0x8f99ab, -1.1, -0.2, -0.15); cylZ(0.13, 0.6, 0x8f99ab, 1.1, -0.2, -0.15);
      box(0.3, 0.12, 0.5, glass, 0, 0.22, -1.2);
      break;
    case 'car':
      box(1.1, 0.4, 2.4, 0xd62f3a, 0, 0.05, 0);
      box(0.95, 0.38, 1.2, 0xe9edf3, 0, 0.42, 0.1);
      box(0.9, 0.3, 1.1, glass, 0, 0.43, 0.1);
      box(0.95, 0.08, 0.5, 0xd62f3a, 0, 0.63, 0.1);
      wheels([-0.58, 0.58], [-0.8, 0.8], 0.27, 0.18, -0.15);
      box(0.9, 0.1, 0.06, 0xffee99, 0, 0.1, -1.2);
      break;
    case 'moto':
      cylX(0.38, 0.14, 0x1b1b1b, 0, -0.1, -0.9); cylX(0.38, 0.14, 0x1b1b1b, 0, -0.1, 0.9);
      box(0.35, 0.35, 1.2, 0xd62f3a, 0, 0.3, 0.05);
      box(0.9, 0.06, 0.06, 0x333, 0, 0.62, -0.72);
      box(0.3, 0.55, 0.3, 0x2a6df4, 0, 0.8, 0.15);
      sph(0.2, 0xf2c18b, 0, 1.22, 0.1);
      sph(0.22, 0xd62f3a, 0, 1.28, 0.08, [1, 0.9, 1]);
      break;
    case 'camper':
      box(1.35, 1.2, 2.5, 0xf6f6f2, 0, 0.55, 0.35);
      box(1.3, 0.8, 0.9, 0xe9ecef, 0, 0.35, -1.3);
      box(1.2, 0.35, 0.05, glass, 0, 0.55, -1.76);
      box(1.37, 0.12, 2.5, 0x2a9d8f, 0, 0.4, 0.35);
      wheels([-0.7, 0.7], [-1.2, 0.9], 0.3, 0.2, -0.1);
      break;
    case 'bus':
      box(1.25, 1.1, 3.6, 0xf2b705, 0, 0.5, 0);
      box(1.27, 0.35, 3.3, glass, 0, 0.75, 0);
      box(1.27, 0.12, 3.6, 0xc47f00, 0, 0.2, 0);
      wheels([-0.65, 0.65], [-1.2, 1.2], 0.3, 0.2, -0.1);
      break;
    case 'train':
      box(1.1, 1.0, 2.6, 0xc8102e, 0, 0.35, -0.9);
      box(1.1, 0.5, 0.8, 0xc8102e, 0, 0.1, -2.35);
      box(1.12, 0.35, 0.5, glass, 0, 0.62, -2.05);
      box(1.1, 0.9, 2.6, 0xe8ecf2, 0, 0.3, 1.9);
      box(1.12, 0.3, 2.6, glass, 0, 0.5, 1.9);
      box(1.12, 0.1, 5.2, 0xc8102e, 0, 0.02, 0.1);
      break;
    case 'ship':
      box(1.5, 0.55, 3.6, 0x1e3a5f, 0, 0, 0.3);
      add(new THREE.ConeGeometry(0.75, 1.2, 4), M(0x1e3a5f), 0, 0, -2.1, [-Math.PI / 2, Math.PI / 4, 0]).scale.set(1, 1, 0.55);
      box(1.5, 0.12, 3.6, 0xc8102e, 0, -0.2, 0.3);
      box(1.1, 0.5, 1.8, 0xf4f6fa, 0, 0.5, 0.5);
      box(0.8, 0.45, 1.0, 0xf4f6fa, 0, 0.95, 0.6);
      add(new THREE.CylinderGeometry(0.22, 0.22, 0.6, 16), M(0xe23b3b), 0, 1.3, 0.9);
      break;
    case 'bike':
      add(new THREE.TorusGeometry(0.45, 0.06, 8, 24), M(0x1b1b1b), 0, 0.1, -0.9, [0, Math.PI / 2, 0]);
      add(new THREE.TorusGeometry(0.45, 0.06, 8, 24), M(0x1b1b1b), 0, 0.1, 0.9, [0, Math.PI / 2, 0]);
      box(0.08, 0.08, 1.8, 0x1f8a70, 0, 0.5, 0);
      box(0.4, 0.5, 0.35, 0xf2a900, 0, 1.0, 0.2);
      sph(0.2, 0xf2c18b, 0, 1.45, 0.0);
      sph(0.22, 0x2a6df4, 0, 1.52, -0.02, [1, 0.8, 1]);
      break;
    case 'walk':
      box(0.22, 0.6, 0.18, 0x2a3f6a, -0.14, 0.3, 0); box(0.22, 0.6, 0.18, 0x2a3f6a, 0.14, 0.3, 0);
      box(0.5, 0.65, 0.3, 0xe8553d, 0, 0.95, 0);
      box(0.4, 0.55, 0.22, 0x2f9e5b, 0, 1.0, 0.25);
      sph(0.22, 0xf2c18b, 0, 1.5, 0);
      sph(0.24, 0x5b3a1e, 0, 1.55, 0.04, [1, 0.8, 1]);
      break;
    case 'heli':
      sph(0.7, 0xd62f3a, 0, 0.2, -0.3, [0.85, 0.8, 1.35]);
      cylZ(0.12, 2.0, 0xd62f3a, 0, 0.3, 1.5);
      box(0.06, 0.5, 0.35, 0xd62f3a, 0, 0.55, 2.4);
      box(0.5, 0.4, 0.5, glass, 0, 0.3, -0.95);
      box(4.2, 0.04, 0.2, 0x333, 0, 0.95, -0.2); box(0.2, 0.04, 4.2, 0x333, 0, 0.96, -0.2);
      cylX(0.03, 1.4, 0x333, 0, -0.55, -0.4); cylX(0.03, 1.4, 0x333, 0, -0.55, 0.3);
      break;
    case 'rocket':
      cylZ(0.4, 2.4, 0xf4f6fa, 0, 0, 0);
      add(new THREE.ConeGeometry(0.4, 1.0, 24), M(0xe23b3b), 0, 0, -1.7, [-Math.PI / 2, 0, 0]);
      box(0.06, 1.1, 0.7, 0xe23b3b, 0, 0, 1.0); box(1.1, 0.06, 0.7, 0xe23b3b, 0, 0, 1.0);
      sph(0.16, glass, 0, 0.32, -0.6);
      add(new THREE.ConeGeometry(0.3, 1.1, 20), new THREE.MeshBasicMaterial({ color: 0xffa21f }), 0, 0, 2.2, [Math.PI / 2, 0, 0]);
      break;
    default:
      box(1, 1, 1, 0xcccccc, 0, 0, 0);
  }
  return g;
}

/** Génère HEADINGS images (ImageData) du véhicule, une par cap (0 = nord). */
export async function makeSprites(id) {
  const THREE = await three();
  if (!renderer) {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.setSize(SIZE, SIZE);
    renderer.setClearColor(0x000000, 0);
    scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x556070, 1.5));
    const sun = new THREE.DirectionalLight(0xffffff, 2.4);
    sun.position.set(-3, 6, 4);
    scene.add(sun);
    camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100);
    camera.position.set(0, 9.2, 6.4);
    camera.lookAt(0, 0, 0);
  }
  const model = build(THREE, id);
  const box = new THREE.Box3().setFromObject(model);
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const s = 1.85 / sphere.radius;
  const holder = new THREE.Group();
  model.position.sub(sphere.center);
  model.position.y += 0;
  holder.add(model);
  holder.scale.setScalar(s);
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(1.15, 32),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -1.25;
  shadow.scale.set(1, 1, 0.8);
  const root = new THREE.Group();
  root.add(shadow, holder);
  scene.add(root);

  const out = [];
  const c2 = document.createElement('canvas');
  c2.width = c2.height = SIZE;
  const x2 = c2.getContext('2d', { willReadFrequently: true });
  for (let k = 0; k < HEADINGS; k++) {
    holder.rotation.y = -((k / HEADINGS) * Math.PI * 2);
    shadow.rotation.z = 0;
    renderer.render(scene, camera);
    x2.clearRect(0, 0, SIZE, SIZE);
    x2.drawImage(renderer.domElement, 0, 0);
    out.push(x2.getImageData(0, 0, SIZE, SIZE));
  }
  scene.remove(root);
  root.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
  return out;
}
