import * as THREE from './vendor/three.module.js';

/* ============================================================
   值噪声：用来生成脑沟与脑回的起伏
   ============================================================ */
function hash3(ix, iy, iz) {
  let h = Math.imul(ix, 374761393) ^ Math.imul(iy, 668265263) ^ Math.imul(iz, 1442695040);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const w = zf * zf * (3 - 2 * zf);

  const c000 = hash3(xi, yi, zi), c100 = hash3(xi + 1, yi, zi);
  const c010 = hash3(xi, yi + 1, zi), c110 = hash3(xi + 1, yi + 1, zi);
  const c001 = hash3(xi, yi, zi + 1), c101 = hash3(xi + 1, yi, zi + 1);
  const c011 = hash3(xi, yi + 1, zi + 1), c111 = hash3(xi + 1, yi + 1, zi + 1);

  const x00 = c000 + (c100 - c000) * u;
  const x10 = c010 + (c110 - c010) * u;
  const x01 = c001 + (c101 - c001) * u;
  const x11 = c011 + (c111 - c011) * u;
  const y0 = x00 + (x10 - x00) * v;
  const y1 = x01 + (x11 - x01) * v;
  return y0 + (y1 - y0) * w;
}

/* ============================================================
   大脑表面：单位方向 -> 大脑表面坐标
   坐标约定：+Z 额侧，-Z 枕侧，+Y 上方，+X 右侧
   ============================================================ */
function gyri(dx, dy, dz) {
  // 三倍频脊状噪声，沿前后方向拉长，接近脑回走向
  let n = 0, amp = 1, f = 8.0, norm = 0;
  for (let o = 0; o < 3; o++) {
    const v = noise3(dx * f + 11.7, dy * f * 0.72 + 3.4, dz * f * 1.28 + 6.9);
    n += (1 - Math.abs(2 * v - 1)) * amp;
    norm += amp;
    amp *= 0.5;
    f *= 2.05;
  }
  n /= norm;
  return (n - 0.52) * 0.088;
}

export function brainPoint(dx, dy, dz) {
  const ax = Math.abs(dx);
  const side = dx >= 0 ? 1 : -1;

  // 基础椭球：前后长、左右窄、上下扁
  let px = dx * 0.86;
  let py = dy * 0.60;
  let pz = dz * 1.08;

  // 额极与枕极都收窄
  px *= 1 - 0.20 * Math.max(0, dz) * Math.max(0, dz);
  px *= 1 - 0.14 * Math.max(0, -dz) * Math.max(0, -dz);

  // 整体后高前低
  py += -0.05 * dz;

  // 额叶上部下降，额极压低
  const fr = Math.max(0, dz);
  py -= 0.11 * fr * fr * Math.max(0, dy * 0.5 + 0.5);

  // 颞叶：前中下部向外下方延伸
  const tempBand = Math.exp(-Math.pow((dy + 0.34) / 0.30, 2))
    * Math.exp(-Math.pow((dz - 0.12) / 0.50, 2))
    * Math.pow(ax, 1.1);
  py -= tempBand * 0.13;
  px += side * tempBand * 0.10;

  // 颞叶横向外鼓
  const band = Math.exp(-Math.pow((dy + 0.30) / 0.26, 2)) * Math.pow(ax, 1.3);
  px += side * band * 0.08;

  // 外侧裂：颞叶上方刻一道斜向的沟
  const sylv = Math.exp(-Math.pow((dy + 0.06 + 0.07 * dz) / 0.072, 2)) * Math.pow(ax, 1.1);
  px -= side * sylv * 0.070;

  // 顶面压平，底面削平
  if (py > 0.34) py = 0.34 + (py - 0.34) * 0.45;
  if (py < -0.26) py = -0.26 + (py + 0.26) * 0.40;

  const s = 1 + gyri(dx, dy, dz);
  return [px * s, py * s, pz * s];
}

/* ============================================================
   分区判定：比较方向向量与各叶锚点的夹角
   ============================================================ */
const ANCHORS = [
  ['frontal', new THREE.Vector3(0.55, 0.30, 0.72).normalize()],
  ['parietal', new THREE.Vector3(0.55, 0.85, -0.15).normalize()],
  ['occipital', new THREE.Vector3(0.35, 0.05, -1.00).normalize()],
  ['temporal', new THREE.Vector3(0.95, -0.55, 0.25).normalize()],
];

const _dir = new THREE.Vector3();
function classify(dx, dy, dz) {
  _dir.set(Math.abs(dx), dy, dz);
  let best = 'frontal';
  let bestDot = -Infinity;
  for (let i = 0; i < ANCHORS.length; i++) {
    const d = _dir.dot(ANCHORS[i][1]);
    if (d > bestDot) { bestDot = d; best = ANCHORS[i][0]; }
  }
  return best;
}

/* ============================================================
   大脑半球：按 分区 × 左右 拆成独立块面，块之间留出白缝
   ============================================================ */
const SEG_U = 256;
const SEG_V = 168;

export function buildCerebrum() {
  const verts = new Map();
  const buckets = new Map();

  function vertex(i, j, poleId) {
    const id = poleId || (i + ',' + j);
    let v = verts.get(id);
    if (v) return v;

    const theta = (i / SEG_U) * Math.PI * 2;
    const phi = (j / SEG_V) * Math.PI;
    const sp = Math.sin(phi);
    const dx = sp * Math.cos(theta);
    const dy = Math.cos(phi);
    const dz = sp * Math.sin(theta);

    v = {
      id,
      p: brainPoint(dx, dy, dz),
      key: classify(dx, dy, dz) + (dx >= 0 ? '|R' : '|L'),
    };
    verts.set(id, v);
    return v;
  }

  function bucketOf(key) {
    let b = buckets.get(key);
    if (!b) { b = { pos: [], idx: [], map: new Map() }; buckets.set(key, b); }
    return b;
  }

  function indexOf(b, v) {
    let i = b.map.get(v.id);
    if (i === undefined) {
      i = b.pos.length / 3;
      b.pos.push(v.p[0], v.p[1], v.p[2]);
      b.map.set(v.id, i);
    }
    return i;
  }

  function tri(v1, v2, v3) {
    if (v1.key !== v2.key || v2.key !== v3.key) return; // 跨区不连面，天然形成白缝
    const b = bucketOf(v1.key);
    b.idx.push(indexOf(b, v1), indexOf(b, v2), indexOf(b, v3));
  }

  for (let j = 0; j < SEG_V; j++) {
    for (let i = 0; i < SEG_U; i++) {
      const i2 = (i + 1) % SEG_U;
      if (j === 0) {
        const pole = vertex(0, 0, 'poleN');
        tri(pole, vertex(i2, 1), vertex(i, 1));
      } else if (j === SEG_V - 1) {
        const pole = vertex(0, SEG_V, 'poleS');
        tri(vertex(i, j), vertex(i2, j), pole);
      } else {
        const a = vertex(i, j), b = vertex(i2, j);
        const c = vertex(i, j + 1), d = vertex(i2, j + 1);
        tri(a, b, d);
        tri(a, d, c);
      }
    }
  }

  return buckets;
}

/* ============================================================
   小脑：带密集横纹的扁球
   ============================================================ */
export function buildCerebellumGeometry() {
  const g = new THREE.SphereGeometry(1, 160, 110);
  const pos = g.attributes.position;
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    const folia = Math.sin(v.y * 62 + Math.sin(v.z * 3) * 0.6) * 0.034;
    const bump = (noise3(v.x * 6.1 + 2.1, v.y * 6.1 + 7.3, v.z * 6.1 + 1.4) - 0.5) * 0.07;
    const r = 1 + folia + bump;
    pos.setXYZ(i, v.x * 0.36 * r, v.y * 0.25 * r, v.z * 0.33 * r);
  }
  g.computeVertexNormals();
  return g;
}

/* ============================================================
   脑干：旋成体（上宽下窄，中部有脑桥隆起）
   ============================================================ */
export function buildBrainstemGeometry() {
  const profile = [
    [0.260, 0.04],
    [0.250, -0.08],
    [0.235, -0.20],
    [0.212, -0.30],
    [0.180, -0.40],
    [0.152, -0.50],
    [0.150, -0.58],
    [0.125, -0.66],
    [0.085, -0.72],
  ].map(([r, y]) => new THREE.Vector2(r, y));

  const g = new THREE.LatheGeometry(profile, 64);
  g.scale(1, 1, 0.88);
  g.computeVertexNormals();
  return g;
}
