/* =========================================================
   STACK BALL PRO — core: renderer, world, plates, fx
   ========================================================= */
'use strict';

const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const damp = (a, b, l, dt) => lerp(a, b, 1 - Math.exp(-l * dt));
const rnd = (a, b) => a + Math.random() * (b - a);
const rndInt = (a, b) => Math.floor(rnd(a, b + 1));
const norm = (a) => ((a % TAU) + TAU) % TAU;

const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }
};

/* ---------------- config ---------------- */
const C = {
  OUTER: 2.66,
  INNER: 0.80,
  THICK: 0.40,
  GAP: 0.44,
  BALL_R: 0.62,
  ORBIT: 1.72,
  LEVEL_PLATES: 22,
  VISIBLE: 13,
  FALL_SPEED: 13.5,
  DARK_HALF: 0.135
};
C.SPACING = C.THICK + C.GAP;

const canvas = document.getElementById('scene');

/* ---------------- renderer ---------------- */
const IS_MOBILE = (navigator.maxTouchPoints || 0) > 0 &&
  /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || '');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: (window.devicePixelRatio || 1) <= 1.3,   /* MSAA only where it is cheap */
  powerPreference: 'high-performance',
  stencil: false,
  depth: true
});
let renderScale = IS_MOBILE ? 0.82 : 1;   /* adaptive resolution factor */
const MAX_PIXELS = 1250000;               /* hard cap on shaded pixels */
renderer.setPixelRatio(1);
renderer.toneMapping = THREE.LinearToneMapping;
renderer.toneMappingExposure = 0.98;
if ('outputColorSpace' in renderer) renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.setSize(window.innerWidth, window.innerHeight, false);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x05080f, 0.026);

const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 400);
camera.position.set(0, 7.2, 11.6);

/* ---------------- procedural environment (studio HDR-ish) ---------------- */
function makeEnvTexture() {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 256;
  const g = cv.getContext('2d');

  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.00, '#2c3f58');
  grad.addColorStop(0.30, '#111a2a');
  grad.addColorStop(0.52, '#04060b');
  grad.addColorStop(1.00, '#0a1220');
  g.fillStyle = grad; g.fillRect(0, 0, 512, 256);

  const blob = (x, y, r, col, a) => {
    const rg = g.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, col); rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.globalAlpha = a; g.fillStyle = rg;
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.globalAlpha = 1;
  };
  blob(90, 46, 82, '#ffffff', 1.0);
  blob(320, 30, 62, '#e8f6ff', 0.95);
  blob(210, 120, 130, '#2f7bff', 0.35);
  blob(430, 96, 70, '#ff7a2f', 0.35);
  blob(20, 150, 80, '#12d6c0', 0.25);

  const tex = new THREE.CanvasTexture(cv);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();
{
  const t = makeEnvTexture();
  const rt = pmrem.fromEquirectangular(t);
  scene.environment = rt.texture;
  t.dispose();
  pmrem.dispose();
}

/* ---------------- backdrop ---------------- */
const backdrop = new THREE.Mesh(
  new THREE.SphereGeometry(140, 20, 12),
  new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      cTop: { value: new THREE.Color(0x0d1a2e) },
      cMid: { value: new THREE.Color(0x0a1322) },
      cBot: { value: new THREE.Color(0x010206) },
      cGlow: { value: new THREE.Color(0x1b4a78) }
    },
    vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      varying vec3 vP; uniform vec3 cTop,cMid,cBot,cGlow;
      void main(){
        vec3 d = normalize(vP);
        float t = clamp(d.y*0.5+0.5, 0.0, 1.0);
        vec3 c = mix(cBot, cMid, smoothstep(0.10, 0.52, t));
        c = mix(c, cTop, smoothstep(0.55, 1.0, t));
        c += cGlow * pow(max(0.0, 1.0 - abs(d.y - 0.02)*3.0), 3.0) * 1.05;
        gl_FragColor = vec4(c, 1.0);
      }`
  })
);
backdrop.frustumCulled = false;
scene.add(backdrop);

/* ---------------- lights ---------------- */
const hemi = new THREE.HemisphereLight(0x9dc3ff, 0x0a1018, 0.3);
scene.add(hemi);

const key = new THREE.DirectionalLight(0xffffff, 1.25);
key.position.set(8, 11, 7);
scene.add(key);
scene.add(key.target);

const fill = new THREE.DirectionalLight(0x4ea8ff, 0.85);
fill.position.set(-9, 2, -7);
scene.add(fill);
scene.add(fill.target);

const ballLight = new THREE.PointLight(0x36f2d8, 12, 16, 2.0);
scene.add(ballLight);

/* a cheap directional "rim" that rides with the camera (replaces 2 point lights) */
const frontLight = new THREE.DirectionalLight(0xeaf4ff, 0.85);
frontLight.position.set(3, 9, 16);
scene.add(frontLight);
scene.add(frontLight.target);

/* ---------------- central pole ---------------- */
const poleMat = new THREE.MeshStandardMaterial({
  color: 0x101520, metalness: 0.65, roughness: 0.5, envMapIntensity: 1.3
});
const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 320, 24, 1), poleMat);
scene.add(pole);

function makeStripeTexture() {
  const cv = document.createElement('canvas');
  cv.width = 8; cv.height = 256;
  const g = cv.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 8, 256);
  for (let i = 0; i < 8; i++) {
    const y = i * 32 + 10;
    const gr = g.createLinearGradient(0, y, 0, y + 12);
    gr.addColorStop(0, 'rgba(70,240,220,0)');
    gr.addColorStop(0.5, 'rgba(120,255,240,1)');
    gr.addColorStop(1, 'rgba(70,240,220,0)');
    g.fillStyle = gr; g.fillRect(0, y, 8, 12);
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1, 26);
  if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const poleGlow = new THREE.Mesh(
  new THREE.CylinderGeometry(0.595, 0.595, 320, 24, 1, true),
  new THREE.MeshBasicMaterial({
    map: makeStripeTexture(), transparent: true, opacity: 0.3,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false
  })
);
scene.add(poleGlow);

/* ---------------- dust motes ---------------- */
function makeSoftSprite() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d');
  const rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  rg.addColorStop(0, 'rgba(255,255,255,1)');
  rg.addColorStop(0.35, 'rgba(180,235,255,0.75)');
  rg.addColorStop(1, 'rgba(120,200,255,0)');
  g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(cv);
  if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const softTex = makeSoftSprite();

const DUST_N = 150;
const dustGeo = new THREE.BufferGeometry();
{
  const pos = new Float32Array(DUST_N * 3);
  for (let i = 0; i < DUST_N; i++) {
    pos[i * 3 + 0] = rnd(-16, 16);
    pos[i * 3 + 1] = rnd(-16, 16);
    pos[i * 3 + 2] = rnd(-16, 16);
  }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
}
const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
  size: 0.26, map: softTex, transparent: true, opacity: 0.55,
  blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true, color: 0x9fd8ff, fog: false
}));
scene.add(dust);

/* ---------------- materials ---------------- */
const safeMats = [0x0a63e8, 0x00a35c, 0x6d17e0, 0x0080b8, 0xb5179c, 0x76c400].map((c) =>
  new THREE.MeshStandardMaterial({
    color: c, metalness: 0.22, roughness: 0.19, envMapIntensity: 0.8
  })
);

const darkMat = new THREE.MeshStandardMaterial({
  color: 0x101018, metalness: 0.8, roughness: 0.42,
  emissive: 0x5c0012, emissiveIntensity: 0.5, envMapIntensity: 0.6
});

const goldMat = new THREE.MeshStandardMaterial({
  color: 0xffb42a, metalness: 0.78, roughness: 0.24,
  emissive: 0xff7d00, emissiveIntensity: 0.55, envMapIntensity: 1.3
});

const crystalMat = new THREE.MeshStandardMaterial({
  color: 0x6ee0ff, metalness: 0.3, roughness: 0.05,
  transparent: true, opacity: 0.6,
  emissive: 0x0e7091, emissiveIntensity: 1.1, envMapIntensity: 1.6
});

const goalMat = new THREE.MeshStandardMaterial({
  color: 0xf2fbff, metalness: 0.9, roughness: 0.08,
  emissive: 0x2fe9ff, emissiveIntensity: 2.1, envMapIntensity: 1.8
});

/* ---------------- geometry helpers ---------------- */
const geoCache = new Map();

function fullRingGeo(inner, outer, t) {
  const k = 'R|' + inner + '|' + outer + '|' + t;
  if (geoCache.has(k)) return geoCache.get(k);
  const r = Math.min(0.07, (outer - inner) / 4, t / 3);
  const p = [
    new THREE.Vector2(inner, -t / 2 + r),
    new THREE.Vector2(inner + r, -t / 2),
    new THREE.Vector2(outer - r, -t / 2),
    new THREE.Vector2(outer, -t / 2 + r),
    new THREE.Vector2(outer, t / 2 - r),
    new THREE.Vector2(outer - r, t / 2),
    new THREE.Vector2(inner + r, t / 2),
    new THREE.Vector2(inner, t / 2 - r),
    new THREE.Vector2(inner, -t / 2 + r)
  ];
  const g = new THREE.LatheGeometry(p, 56);
  geoCache.set(k, g);
  return g;
}

function sectorGeo(inner, outer, a0, a1, t) {
  const span = a1 - a0;
  if (span >= TAU - 1e-3) return fullRingGeo(inner, outer, t);
  const k = 'S|' + inner + '|' + outer + '|' + t + '|' + a0.toFixed(3) + '|' + a1.toFixed(3);
  if (geoCache.has(k)) return geoCache.get(k);

  const shape = new THREE.Shape();
  const N = Math.max(3, Math.ceil(span / 0.17));
  shape.moveTo(Math.cos(a0) * outer, Math.sin(a0) * outer);
  for (let i = 1; i <= N; i++) { const a = a0 + span * i / N; shape.lineTo(Math.cos(a) * outer, Math.sin(a) * outer); }
  for (let i = N; i >= 0; i--) { const a = a0 + span * i / N; shape.lineTo(Math.cos(a) * inner, Math.sin(a) * inner); }
  shape.closePath();

  const depth = Math.max(0.02, t - 0.08);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.038,
    bevelSegments: 1, curveSegments: 1, steps: 1
  });
  g.rotateX(Math.PI / 2);
  g.computeBoundingBox();
  const cy = (g.boundingBox.max.y + g.boundingBox.min.y) / 2;
  g.translate(0, -cy, 0);
  g.computeVertexNormals();
  geoCache.set(k, g);
  return g;
}

/* ---------------- plate pool ---------------- */
const PLATE_SUBS = 3;
const platePool = [];
const plateByIndex = new Map();
let lastSafeColor = -1;

for (let i = 0; i < C.VISIBLE; i++) {
  const group = new THREE.Group();
  const subs = [];
  for (let j = 0; j < PLATE_SUBS; j++) {
    const sg = new THREE.Group();
    const dark = new THREE.Mesh(fullRingGeo(C.INNER, C.OUTER, C.THICK), darkMat);
    const safe = new THREE.Mesh(fullRingGeo(C.INNER, C.OUTER, C.THICK), safeMats[0]);
    dark.visible = false; safe.visible = false;
    sg.add(dark, safe);
    group.add(sg);
    subs.push({ g: sg, dark, safe });
  }
  scene.add(group);
  platePool.push({
    group, subs, index: -1, y: 0, type: 'normal',
    darkCount: 0, step: TAU, each: 0, offset: 0, colorHex: 0xffffff, broken: false
  });
}

function genPattern(index) {
  const d = clamp((index - 4) / 62, 0, 1);

  let type = 'normal';
  const r = Math.random();
  if (index > 7 && r < 0.075) type = 'gold';
  else if (index > 11 && r < 0.15) type = 'crystal';
  if (index > 2 && (index + 1) % C.LEVEL_PLATES === 0) type = 'goal';

  if (type !== 'normal' || index < 4) {
    return { type, darkCount: 0, step: TAU, each: 0, offset: Math.random() * TAU };
  }

  const frac = 0.18 + 0.36 * d;          // total dangerous arc fraction
  const k = d < 0.38 ? 2 : 3;
  const step = TAU / k;
  let each = TAU * frac / k;
  each = Math.round(each / 0.05) * 0.05;  // quantize -> geometry reuse
  return { type, darkCount: k, step, each, offset: Math.random() * TAU };
}

function configurePlate(p, index) {
  const pat = genPattern(index);
  p.index = index;
  p.y = -index * C.SPACING;
  p.type = pat.type;
  p.darkCount = pat.darkCount;
  p.step = pat.step;
  p.each = pat.each;
  p.offset = pat.offset;
  p.broken = false;
  p.group.visible = true;
  p.group.position.set(0, p.y, 0);
  p.group.rotation.y = -pat.offset;

  let ci = rndInt(0, safeMats.length - 1);
  if (ci === lastSafeColor) ci = (ci + 1) % safeMats.length;
  lastSafeColor = ci;
  p.ci = ci;
  const safeAll = safeMats[ci];

  if (pat.darkCount === 0) {
    let mat = safeAll;
    if (pat.type === 'gold') mat = goldMat;
    else if (pat.type === 'crystal') mat = crystalMat;
    else if (pat.type === 'goal') mat = goalMat;
    p.colorHex = mat.color.getHex();

    const sub = p.subs[0];
    sub.safe.geometry = fullRingGeo(C.INNER, C.OUTER, C.THICK);
    sub.safe.material = mat;
    sub.safe.visible = true;
    sub.dark.visible = false;
    sub.g.rotation.y = 0;
    for (let j = 1; j < PLATE_SUBS; j++) {
      p.subs[j].dark.visible = false;
      p.subs[j].safe.visible = false;
    }
    return;
  }

  p.colorHex = safeAll.color.getHex();
  const wedgeGeo = sectorGeo(C.INNER, C.OUTER, 0, pat.each, C.THICK);
  const arcGeo = sectorGeo(C.INNER, C.OUTER, pat.each, pat.step, C.THICK);

  for (let j = 0; j < PLATE_SUBS; j++) {
    const sub = p.subs[j];
    if (j < pat.darkCount) {
      sub.g.rotation.y = -j * pat.step;
      sub.dark.geometry = wedgeGeo; sub.dark.material = darkMat; sub.dark.visible = true;
      sub.safe.geometry = arcGeo; sub.safe.material = safeAll; sub.safe.visible = true;
    } else {
      sub.dark.visible = false;
      sub.safe.visible = false;
    }
  }
}

function ensurePlates(from, count) {
  plateByIndex.clear();
  for (const p of platePool) {
    if (p.index >= from && p.index < from + count) plateByIndex.set(p.index, p);
  }
  const free = [];
  for (const p of platePool) if (!plateByIndex.has(p.index)) free.push(p);

  for (let i = from; i < from + count; i++) {
    if (!plateByIndex.has(i)) {
      const p = free.pop();
      if (!p) break;
      configurePlate(p, i);
      plateByIndex.set(i, p);
    }
  }
}

function getPlate(i) { return plateByIndex.get(i) || null; }

function plateTopY(p) { return p.y + C.THICK / 2; }
function restY(i) { return -i * C.SPACING + C.THICK / 2 + C.BALL_R; }

function isDanger(p, ang) {
  if (!p || !p.darkCount) return false;
  const half = C.DARK_HALF;
  for (let j = 0; j < p.darkCount; j++) {
    const a0 = p.offset + j * p.step;
    const rel = norm(ang - a0);
    const dist = rel <= p.each ? 0 : Math.min(rel - p.each, TAU - rel);
    if (dist <= half) return true;
  }
  return false;
}

/* smallest angular distance from the ball to a dark sector boundary (>=0), or -1 if none */
function darkGap(p, ang) {
  if (!p || !p.darkCount) return -1;
  let best = Infinity;
  for (let j = 0; j < p.darkCount; j++) {
    const a0 = p.offset + j * p.step;
    const rel = norm(ang - a0);
    if (rel <= p.each) return 0;
    best = Math.min(best, rel - p.each, TAU - rel);
  }
  return best;
}

/* ---------------- ball ---------------- */
const ballGroup = new THREE.Group();
scene.add(ballGroup);

const ballMat = new THREE.MeshPhysicalMaterial({
  color: 0xb9cbe0, metalness: 0.85, roughness: 0.14,
  clearcoat: 1.0, clearcoatRoughness: 0.05,
  emissive: 0x123642, emissiveIntensity: 0.6, envMapIntensity: 1.6
});
const ballMesh = new THREE.Mesh(new THREE.SphereGeometry(C.BALL_R, 30, 22), ballMat);
ballGroup.add(ballMesh);

function makeRingGlowTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  const rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  rg.addColorStop(0.0, 'rgba(255,255,255,0)');
  rg.addColorStop(0.42, 'rgba(255,255,255,0)');
  rg.addColorStop(0.62, 'rgba(255,255,255,0.95)');
  rg.addColorStop(0.78, 'rgba(255,255,255,0.45)');
  rg.addColorStop(1.0, 'rgba(255,255,255,0)');
  g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(cv);
  if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const ringGlowTex = makeRingGlowTexture();
const ballGlow = new THREE.Sprite(new THREE.SpriteMaterial({
  map: ringGlowTex, color: 0x46f7e0, transparent: true, opacity: 0.5,
  blending: THREE.AdditiveBlending, depthWrite: false, fog: false
}));
ballGlow.scale.setScalar(2.9);
ballGroup.add(ballGlow);

/* contact shadow blob */
function makeBlobTexture() {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const g = cv.getContext('2d');
  const rg = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  rg.addColorStop(0, 'rgba(0,0,0,0.75)');
  rg.addColorStop(0.55, 'rgba(0,0,0,0.32)');
  rg.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = rg; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(cv);
  if ('colorSpace' in t) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const shadowBlob = new THREE.Mesh(
  new THREE.PlaneGeometry(1.7, 1.7),
  new THREE.MeshBasicMaterial({ map: makeBlobTexture(), transparent: true, depthWrite: false, opacity: 0.9, fog: false })
);
shadowBlob.rotation.x = -Math.PI / 2;
scene.add(shadowBlob);

/* ---------------- target reticle on the plate under the ball ---------------- */
const halo = new THREE.Group();
{
  const gb = new THREE.TorusGeometry(0.96, 0.075, 8, 40);
  gb.rotateX(Math.PI / 2);
  halo.add(new THREE.Mesh(gb, new THREE.MeshBasicMaterial({
    color: 0x02040a, transparent: true, opacity: 0.5, depthWrite: false, fog: false
  })));
  const g = new THREE.TorusGeometry(0.96, 0.042, 8, 40);
  g.rotateX(Math.PI / 2);
  const m = new THREE.MeshBasicMaterial({
    color: 0x36f7d6, transparent: true, opacity: 0.95,
    depthWrite: false, fog: false
  });
  halo.add(new THREE.Mesh(g, m));
  halo.userData.mat = m;
  const g2 = new THREE.RingGeometry(0.98, 1.24, 40, 1);
  g2.rotateX(-Math.PI / 2);
  const m2 = new THREE.MeshBasicMaterial({
    color: 0x36f7d6, transparent: true, opacity: 0.22,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false
  });
  halo.add(new THREE.Mesh(g2, m2));
  halo.userData.mat2 = m2;
  halo.position.y = -C.BALL_R * 0.9;
}
ballGroup.add(halo);

/* ---------------- shards (instanced) ---------------- */
const SHARD_MAX = 300;
const shardGeo = new THREE.BoxGeometry(0.34, 0.085, 0.24);
const shardMat = new THREE.MeshStandardMaterial({ metalness: 0.75, roughness: 0.32, flatShading: true, envMapIntensity: 1.2 });
const shardMesh = new THREE.InstancedMesh(shardGeo, shardMat, SHARD_MAX);
shardMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
shardMesh.frustumCulled = false;
scene.add(shardMesh);

const shards = [];
const _dummy = new THREE.Object3D();
const _col = new THREE.Color();
for (let i = 0; i < SHARD_MAX; i++) {
  shards.push({ alive: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, wx: 0, wy: 0, wz: 0, s: 1, life: 0, max: 1 });
  _dummy.position.set(0, -9999, 0); _dummy.scale.setScalar(0.0001); _dummy.updateMatrix();
  shardMesh.setMatrixAt(i, _dummy.matrix);
  shardMesh.setColorAt(i, _col.setHex(0xffffff));
}
shardMesh.instanceMatrix.needsUpdate = true;
if (shardMesh.instanceColor) shardMesh.instanceColor.needsUpdate = true;

let shardCursor = 0;
function spawnShatter(pos, colorHex, count, power, spreadR) {
  _col.setHex(colorHex);
  for (let n = 0; n < count; n++) {
    const idx = shardCursor;
    const s = shards[idx];
    shardCursor = (shardCursor + 1) % SHARD_MAX;
    const a = Math.random() * TAU;
    const rr = rnd(spreadR * 0.35, spreadR);
    s.alive = true;
    s.x = Math.cos(a) * rr;
    s.y = pos.y + rnd(-C.THICK * 0.5, C.THICK * 0.5);
    s.z = Math.sin(a) * rr;
    const sp = rnd(1.6, 5.6) * power;
    s.vx = Math.cos(a) * sp + pos.vx;
    s.vy = rnd(-0.4, 1) * power * 1.7 + pos.vy;
    s.vz = Math.sin(a) * sp + pos.vz;
    s.rx = rnd(0, TAU); s.ry = rnd(0, TAU); s.rz = rnd(0, TAU);
    s.wx = rnd(-7, 7); s.wy = rnd(-7, 7); s.wz = rnd(-7, 7);
    s.s = rnd(0.45, 1.25);
    s.max = rnd(0.65, 1.25);
    s.life = s.max;
    shardMesh.setColorAt(idx, _col);
  }
  if (shardMesh.instanceColor) shardMesh.instanceColor.needsUpdate = true;
}

function updateShards(dt) {
  let any = false;
  for (let i = 0; i < SHARD_MAX; i++) {
    const s = shards[i];
    if (!s.alive) continue;
    any = true;
    s.life -= dt;
    if (s.life <= 0) {
      s.alive = false;
      _dummy.position.set(0, -9999, 0); _dummy.scale.setScalar(0.0001); _dummy.rotation.set(0, 0, 0);
      _dummy.updateMatrix(); shardMesh.setMatrixAt(i, _dummy.matrix);
      continue;
    }
    s.vy -= 17 * dt;
    s.vx *= (1 - 1.6 * dt); s.vz *= (1 - 1.6 * dt);
    s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
    s.rx += s.wx * dt; s.ry += s.wy * dt; s.rz += s.wz * dt;
    const k = clamp(s.life / s.max, 0, 1);
    const sc = s.s * (0.35 + 0.65 * k);
    _dummy.position.set(s.x, s.y, s.z);
    _dummy.rotation.set(s.rx, s.ry, s.rz);
    _dummy.scale.setScalar(sc);
    _dummy.updateMatrix();
    shardMesh.setMatrixAt(i, _dummy.matrix);
  }
  if (any) shardMesh.instanceMatrix.needsUpdate = true;
}

/* ---------------- shockwave rings ---------------- */
const waves = [];
const waveGeo = new THREE.RingGeometry(0.86, 1.0, 40);
for (let i = 0; i < 10; i++) {
  const m = new THREE.Mesh(waveGeo, new THREE.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
    depthWrite: false, side: THREE.DoubleSide, fog: false
  }));
  m.rotation.x = -Math.PI / 2;
  m.visible = false;
  scene.add(m);
  waves.push({ mesh: m, life: 0, max: 1, from: 0.5, to: 3.2 });
}
let waveCursor = 0;
function spawnWave(y, colorHex, from, to, life, strength) {
  const w = waves[waveCursor];
  waveCursor = (waveCursor + 1) % waves.length;
  w.mesh.position.set(0, y, 0);
  w.mesh.material.color.setHex(colorHex);
  w.mesh.material.opacity = strength;
  w.mesh.scale.setScalar(from);
  w.mesh.visible = true;
  w.life = life; w.max = life; w.from = from; w.to = to; w.strength = strength;
}
function updateWaves(dt) {
  for (const w of waves) {
    if (!w.mesh.visible) continue;
    w.life -= dt;
    if (w.life <= 0) { w.mesh.visible = false; continue; }
    const t = 1 - w.life / w.max;
    const e = 1 - Math.pow(1 - t, 2.2);
    w.mesh.scale.setScalar(lerp(w.from, w.to, e));
    w.mesh.material.opacity = w.strength * (1 - t) * (1 - t);
  }
}

/* ---------------- drill sparks (glowing chips while you drill) ---------------- */
const SPARK_MAX = 170;
const sparkGeo = new THREE.SphereGeometry(0.075, 6, 5);
const sparkMat = new THREE.MeshBasicMaterial({
  transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, fog: false
});
const sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, SPARK_MAX);
sparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
sparkMesh.frustumCulled = false;
scene.add(sparkMesh);

const sparks = [];
let sparkCursor = 0;
for (let i = 0; i < SPARK_MAX; i++) {
  sparks.push({ alive: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 1, life: 0, max: 1 });
  _dummy.position.set(0, -9999, 0); _dummy.scale.setScalar(0.0001); _dummy.updateMatrix();
  sparkMesh.setMatrixAt(i, _dummy.matrix);
  sparkMesh.setColorAt(i, _col.setHex(0xffffff));
}
sparkMesh.instanceMatrix.needsUpdate = true;
if (sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true;

function spawnSparks(px, py, pz, count, colorHex, speed) {
  _col.setHex(colorHex);
  for (let n = 0; n < count; n++) {
    const i = sparkCursor; sparkCursor = (sparkCursor + 1) % SPARK_MAX;
    const s = sparks[i];
    const a = Math.random() * TAU;
    s.alive = true;
    s.x = px + Math.cos(a) * rnd(0.05, 0.45);
    s.y = py + rnd(-0.22, 0.3);
    s.z = pz + Math.sin(a) * rnd(0.05, 0.45);
    s.vx = Math.cos(a) * rnd(1.2, 4.2) * speed;
    s.vy = rnd(0.6, 1.5) * rnd(1.6, 4.4) * speed;
    s.vz = Math.sin(a) * rnd(1.2, 4.2) * speed;
    s.s = rnd(0.5, 1.4);
    s.max = rnd(0.24, 0.52);
    s.life = s.max;
    sparkMesh.setColorAt(i, _col);
  }
  if (sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true;
}

function updateSparks(dt) {
  let any = false;
  for (let i = 0; i < SPARK_MAX; i++) {
    const s = sparks[i];
    if (!s.alive) continue;
    any = true;
    s.life -= dt;
    if (s.life <= 0) {
      s.alive = false;
      _dummy.position.set(0, -9999, 0); _dummy.scale.setScalar(0.0001); _dummy.rotation.set(0, 0, 0);
      _dummy.updateMatrix(); sparkMesh.setMatrixAt(i, _dummy.matrix);
      continue;
    }
    s.vy -= 12 * dt;
    s.vx *= (1 - 2.4 * dt); s.vz *= (1 - 2.4 * dt);
    s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
    const k = clamp(s.life / s.max, 0, 1);
    _dummy.position.set(s.x, s.y, s.z);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.setScalar(s.s * (0.22 + 0.78 * k));
    _dummy.updateMatrix();
    sparkMesh.setMatrixAt(i, _dummy.matrix);
  }
  if (any) sparkMesh.instanceMatrix.needsUpdate = true;
}

/* ---------------- impact flashes (billboard sparks burst) ---------------- */
const flashPool = [];
let flashCursor = 0;
for (let i = 0; i < 8; i++) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({
    map: softTex, color: 0xffffff, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false
  }));
  s.visible = false;
  scene.add(s);
  flashPool.push({ s, life: 0, max: 0.25, size: 3 });
}
function spawnFlash(x, y, z, colorHex, size, life) {
  const f = flashPool[flashCursor]; flashCursor = (flashCursor + 1) % flashPool.length;
  f.s.position.set(x, y, z);
  f.s.material.color.setHex(colorHex);
  f.s.visible = true;
  f.life = f.max = life || 0.26;
  f.size = size || 3;
  f.s.scale.setScalar(f.size * 0.55);
}
function updateFlash(dt) {
  for (const f of flashPool) {
    if (!f.s.visible) continue;
    f.life -= dt;
    if (f.life <= 0) { f.s.visible = false; continue; }
    const t = 1 - f.life / f.max;
    f.s.scale.setScalar(f.size * (0.5 + 0.95 * t));
    f.s.material.opacity = (1 - t) * 0.85;
  }
}

/* ---------------- drill gyro rings on the ball ---------------- */
const drillRings = [];
for (let i = 0; i < 2; i++) {
  const g = new THREE.TorusGeometry(0.8 + i * 0.17, 0.042, 8, 42);
  const m = new THREE.MeshBasicMaterial({
    color: 0xffc247, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, fog: false
  });
  const mesh = new THREE.Mesh(g, m);
  mesh.rotation.x = Math.PI / 2 + (i ? 0.55 : 0);
  mesh.rotation.z = i ? 0.7 : 0;
  ballGroup.add(mesh);
  drillRings.push(mesh);
}

/* ---------------- ball trail ---------------- */
const TRAIL_N = 16;
const trailGeo = new THREE.SphereGeometry(1, 8, 6);
const trailMat = new THREE.MeshBasicMaterial({
  color: 0x3df6e0, transparent: true, opacity: 0.34,
  blending: THREE.AdditiveBlending, depthWrite: false, fog: false
});
const trail = new THREE.InstancedMesh(trailGeo, trailMat, TRAIL_N);
trail.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
trail.frustumCulled = false;
scene.add(trail);
const trailPts = [];
for (let i = 0; i < TRAIL_N; i++) trailPts.push(new THREE.Vector3(0, 0, 0));
function updateTrail(ballPos, colorHex, intensity) {
  for (let i = TRAIL_N - 1; i > 0; i--) trailPts[i].copy(trailPts[i - 1]);
  trailPts[0].copy(ballPos);
  trailMat.color.setHex(colorHex);
  trailMat.opacity = 0.1 + 0.34 * intensity;
  for (let i = 0; i < TRAIL_N; i++) {
    const k = 1 - i / TRAIL_N;
    const sc = 0.38 * k * (0.35 + 0.65 * intensity);
    _dummy.position.copy(trailPts[i]);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.setScalar(Math.max(sc, 0.0001));
    _dummy.updateMatrix();
    trail.setMatrixAt(i, _dummy.matrix);
  }
  trail.instanceMatrix.needsUpdate = true;
}

/* ---------------- helpers ---------------- */
function targetPixelRatio() {
  const dpr = window.devicePixelRatio || 1;
  let pr = Math.min(dpr, 1.6) * renderScale;
  const css = Math.max(1, window.innerWidth * window.innerHeight);
  if (css * pr * pr > MAX_PIXELS) pr = Math.sqrt(MAX_PIXELS / css);
  return Math.max(0.5, pr);
}
function applyRendererScale() {
  renderer.setPixelRatio(targetPixelRatio());
  renderer.setSize(window.innerWidth, window.innerHeight, false);
}
applyRendererScale();

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  applyRendererScale();
}
window.addEventListener('resize', resize);
