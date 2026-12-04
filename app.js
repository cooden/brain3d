import * as THREE from './vendor/three.module.js';
import {
  buildCerebrum,
  buildCerebellumGeometry,
  buildBrainstemGeometry,
} from './brain-geo.js';

/* ============================================================
   分区数据
   ============================================================ */
const C_BLUE = '#002fa7';
const C_YELLOW = '#ffd400';

const REGIONS = {
  frontal: {
    idx: '01', zh: '额叶', en: 'Frontal Lobe', color: C_BLUE,
    pos: '大脑前部 · 中央沟之前',
    desc: '负责计划、决策、抑制冲动与自我监控。前额皮质整合来自全身的信息，运动皮质发出随意运动的指令，布洛卡区参与语言的组织与表达。',
  },
  parietal: {
    idx: '02', zh: '顶叶', en: 'Parietal Lobe', color: C_YELLOW,
    pos: '大脑顶部 · 中央沟之后',
    desc: '躯体感觉皮质在此接收触觉、温度、疼痛与本体感觉信号，并完成躯体定位。顶叶还参与空间定向、注意力分配与手眼协调。',
  },
  temporal: {
    idx: '03', zh: '颞叶', en: 'Temporal Lobe', color: C_YELLOW,
    pos: '外侧裂下方 · 大脑两侧',
    desc: '听觉皮质处理声音与语音信息。深部的海马是记忆编码与巩固的关键结构，韦尼克区则负责语言的理解。',
  },
  occipital: {
    idx: '04', zh: '枕叶', en: 'Occipital Lobe', color: C_BLUE,
    pos: '大脑后部 · 枕极',
    desc: '初级视皮质接收来自视网膜的信号，逐级处理形状、颜色、深度与运动。一侧损伤可造成对侧视野缺损。',
  },
  cerebellum: {
    idx: '05', zh: '小脑', en: 'Cerebellum', color: C_BLUE,
    pos: '大脑后下方 · 脑干背侧',
    desc: '协调运动的时序、幅度与精细度，维持平衡与肌张力。反复练习的动作在这里被固化，逐渐变为自动化的技能。',
  },
  brainstem: {
    idx: '06', zh: '脑干', en: 'Brain Stem', color: C_YELLOW,
    pos: '大脑下方 · 中脑至延髓',
    desc: '由中脑、脑桥与延髓组成，调控呼吸、心率、血压与觉醒等基本生命活动，同时是大脑与脊髓之间的传导通路。',
  },
};

/* ============================================================
   场景
   ============================================================ */
const canvas = document.getElementById('stage');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setClearColor(0xffffff, 1);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);

scene.add(new THREE.HemisphereLight(0xffffff, 0xe3e9ff, 1.0));

const keyLight = new THREE.DirectionalLight(0xffffff, 1.0);
keyLight.position.set(-2.6, 3.4, 2.4);
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0xffffff, 0.40);
fillLight.position.set(2.8, -1.2, 1.6);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight(0xffffff, 0.42);
rimLight.position.set(0.4, 1.2, -3.2);
scene.add(rimLight);

const root = new THREE.Group();
root.position.y = 0.06;
scene.add(root);

/* ---------- 材质：每个分区一份，便于单独高亮 ---------- */
const materials = {};
Object.entries(REGIONS).forEach(([key, r]) => {
  materials[key] = new THREE.MeshStandardMaterial({
    color: new THREE.Color(r.color),
    roughness: 0.80,
    metalness: 0.0,
    side: THREE.DoubleSide,
    emissive: new THREE.Color(r.color),
    emissiveIntensity: 0,
  });
});

const meshes = [];   // { mesh, region }

/* ---------- 大脑半球 ---------- */
const buckets = buildCerebrum();
buckets.forEach((b, key) => {
  const [region, hemi] = key.split('|');
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  geo.setIndex(b.idx);
  geo.computeVertexNormals();
  geo.translate(hemi === 'R' ? 0.013 : -0.013, 0, 0);

  const mesh = new THREE.Mesh(geo, materials[region]);
  mesh.userData.region = region;
  root.add(mesh);
  meshes.push({ mesh, region });
});

/* ---------- 小脑 ---------- */
const cerebellum = new THREE.Mesh(buildCerebellumGeometry(), materials.cerebellum);
cerebellum.position.set(0, -0.33, -0.60);
cerebellum.rotation.x = 0.10;
cerebellum.userData.region = 'cerebellum';
root.add(cerebellum);
meshes.push({ mesh: cerebellum, region: 'cerebellum' });

/* ---------- 脑干 ---------- */
const brainstem = new THREE.Mesh(buildBrainstemGeometry(), materials.brainstem);
brainstem.position.set(0, -0.10, -0.28);
brainstem.rotation.x = -0.10;
brainstem.userData.region = 'brainstem';
root.add(brainstem);
meshes.push({ mesh: brainstem, region: 'brainstem' });

/* ============================================================
   相机轨道
   ============================================================ */
const view = { yaw: 0.66, pitch: 0.10, dist: 4.4 };
const goal = { yaw: view.yaw, pitch: view.pitch, dist: view.dist };

const PITCH_LIMIT = 1.15;
const DIST_MIN = 2.8;
const DIST_MAX = 7.2;

let autoRotate = true;

function syncCamera() {
  const cp = Math.cos(view.pitch);
  camera.position.set(
    view.dist * cp * Math.sin(view.yaw),
    view.dist * Math.sin(view.pitch),
    view.dist * cp * Math.cos(view.yaw),
  );
  camera.lookAt(0, -0.02, 0);
}

/* ============================================================
   交互
   ============================================================ */
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const pickList = meshes.map((m) => m.mesh);

let hoverRegion = null;
let selectedRegion = null;
let dragging = false;
let dragMoved = 0;
let lastX = 0, lastY = 0, lastT = 0;

const listEl = document.getElementById('regionList');
const items = {};

function setHover(region) {
  if (hoverRegion === region) return;
  hoverRegion = region;
  canvas.classList.toggle('is-over', !!region && !dragging);
}

function select(region) {
  selectedRegion = region;
  Object.entries(items).forEach(([k, el]) => el.classList.toggle('is-active', k === region));
  renderInfo(region);
}

function renderInfo(region) {
  const d = region ? REGIONS[region] : null;
  document.getElementById('infoIdx').textContent = d ? d.idx : '00';
  document.getElementById('infoZh').textContent = d ? d.zh : '选择一个脑区';
  document.getElementById('infoEn').textContent = d ? d.en.toUpperCase() : 'SELECT A REGION';
  document.getElementById('infoPos').textContent = d ? d.pos : '六个分区 · 点击查看';
  document.getElementById('infoDesc').textContent = d
    ? d.desc
    : '拖拽旋转模型，滚轮缩放。点击模型上的色块，或点击左下角编号，查看该区的解剖位置与主要功能。';
}

Object.entries(REGIONS).forEach(([key, r]) => {
  const el = document.createElement('div');
  el.className = 'item';
  el.innerHTML =
    '<span class="it-idx">' + r.idx + '</span>' +
    '<span class="it-dot" style="background:' + r.color + '"></span>' +
    '<span class="it-zh">' + r.zh + '</span>' +
    '<span class="it-en">' + r.en + '</span>';
  el.addEventListener('pointerenter', () => setHover(key));
  el.addEventListener('pointerleave', () => setHover(null));
  el.addEventListener('click', () => select(key));
  listEl.appendChild(el);
  items[key] = el;
});

function pick(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(pickList, false);
  return hits.length ? hits[0].object.userData.region : null;
}

let hoverPending = false;
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  dragging = true;
  dragMoved = 0;
  lastX = e.clientX;
  lastY = e.clientY;
  lastT = performance.now();
  canvas.classList.add('is-dragging');
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* 合成事件无真实指针，忽略 */ }
});

canvas.addEventListener('pointermove', (e) => {
  if (dragging) {
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    dragMoved += Math.abs(dx) + Math.abs(dy);
    lastX = e.clientX;
    lastY = e.clientY;
    goal.yaw -= dx * 0.0068;
    goal.pitch = Math.max(-PITCH_LIMIT, Math.min(PITCH_LIMIT, goal.pitch + dy * 0.0055));
    setHover(null);
    return;
  }

  if (!hoverPending) {
    hoverPending = true;
    requestAnimationFrame(() => {
      hoverPending = false;
      setHover(pick(e.clientX, e.clientY));
    });
  }
});

canvas.addEventListener('pointerup', (e) => {
  if (!dragging) return;
  const dt = performance.now() - lastT;
  dragging = false;
  canvas.classList.remove('is-dragging');
  if (dragMoved < 7 && dt < 500) {
    const region = pick(e.clientX, e.clientY);
    if (region) select(region);
  }
  setHover(pick(e.clientX, e.clientY));
});

canvas.addEventListener('pointerleave', () => {
  if (!dragging) setHover(null);
});

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  goal.dist = Math.max(DIST_MIN, Math.min(DIST_MAX, goal.dist + e.deltaY * 0.0022));
}, { passive: false });

// 双指缩放
let pinchStart = 0;
let pinchDist = 0;
canvas.addEventListener('touchmove', (e) => {
  if (e.touches.length !== 2) return;
  const a = e.touches[0], b = e.touches[1];
  const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  if (!pinchStart) { pinchStart = d; pinchDist = goal.dist; return; }
  goal.dist = Math.max(DIST_MIN, Math.min(DIST_MAX, pinchDist * (pinchStart / d)));
}, { passive: true });
canvas.addEventListener('touchend', () => { pinchStart = 0; });

/* ---------- 按钮 ---------- */
const btnAuto = document.getElementById('btnAuto');
btnAuto.addEventListener('click', () => {
  autoRotate = !autoRotate;
  btnAuto.classList.toggle('is-on', autoRotate);
});

document.getElementById('btnReset').addEventListener('click', () => {
  goal.yaw = 0.66;
  goal.pitch = 0.10;
  goal.dist = 4.4;
  select(null);
});

/* ============================================================
   渲染循环
   ============================================================ */
function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();
syncCamera();

const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);

  const dt = Math.min(clock.getDelta(), 0.05);

  if (autoRotate && !dragging) {
    goal.yaw += dt * 0.14;
  }

  const k = 1 - Math.pow(0.0015, dt);
  view.yaw += (goal.yaw - view.yaw) * k;
  view.pitch += (goal.pitch - view.pitch) * k;
  view.dist += (goal.dist - view.dist) * k;
  syncCamera();

  // 悬停 / 选中的分区微微外扩并提亮
  for (let i = 0; i < meshes.length; i++) {
    const item = meshes[i];
    const active = item.region === hoverRegion || item.region === selectedRegion;
    const target = active ? 1.022 : 1;
    item.mesh.scale.x += (target - item.mesh.scale.x) * 0.18;
    item.mesh.scale.y = item.mesh.scale.x;
    item.mesh.scale.z = item.mesh.scale.x;
  }

  for (let i = 0; i < meshes.length; i++) {
    const region = meshes[i].region;
    const mat = materials[region];
    const target = region === selectedRegion ? 0.32 : (region === hoverRegion ? 0.18 : 0);
    mat.emissiveIntensity += (target - mat.emissiveIntensity) * 0.15;
  }

  renderer.render(scene, camera);
}

renderInfo(null);
animate();
