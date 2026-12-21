// main.js — WeaponSystem ile uyumlu FPS iskeleti

import * as THREE from 'three';
import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';
import { WeaponSystem, WEAPON_CONFIG } from './weapons.js';

// ------------------------------------------------------------
// Sahne, kamera, renderer
// ------------------------------------------------------------
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87a7c7);
scene.fog = new THREE.Fog(0x87a7c7, 25, 90);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.05, 200);
camera.position.set(0, 1.7, 6);
scene.add(camera);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

// ------------------------------------------------------------
// Işık
// ------------------------------------------------------------
const hemi = new THREE.HemisphereLight(0xffffff, 0x444455, 0.9);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xffffff, 1.4);
sun.position.set(12, 20, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -30;
sun.shadow.camera.right = 30;
sun.shadow.camera.top = 30;
sun.shadow.camera.bottom = -30;
scene.add(sun);

// ------------------------------------------------------------
// Zemin + basit arena
// ------------------------------------------------------------
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(120, 120),
  new THREE.MeshStandardMaterial({ color: 0x3a4a3a, roughness: 0.95 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const grid = new THREE.GridHelper(120, 60, 0x556655, 0x445544);
grid.position.y = 0.01;
scene.add(grid);

// Birkaç kutu engel
const wallMat = new THREE.MeshStandardMaterial({ color: 0x8a8a8a, roughness: 0.8 });
const walls = [
  { pos: [0, 1.5, -12], size: [8, 3, 1] },
  { pos: [-8, 1.5, 0], size: [1, 3, 8] },
  { pos: [8, 1.5, 0], size: [1, 3, 8] },
  { pos: [0, 1.5, 12], size: [8, 3, 1] },
];
for (const w of walls) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(...w.size), wallMat);
  m.position.set(...w.pos);
  m.castShadow = true;
  m.receiveShadow = true;
  scene.add(m);
}

// ------------------------------------------------------------
// PointerLockControls
// ------------------------------------------------------------
const controls = new PointerLockControls(camera, renderer.domElement);
scene.add(controls.getObject ? controls.getObject() : new THREE.Object3D());

const startScreen = document.getElementById('start-screen');
startScreen.addEventListener('click', () => controls.lock());
controls.addEventListener('lock', () => startScreen.classList.add('hidden'));
controls.addEventListener('unlock', () => startScreen.classList.remove('hidden'));

// ------------------------------------------------------------
// Ses (basit WebAudio)
// ------------------------------------------------------------
class AudioSystem {
  constructor() {
    this.ctx = null;
  }
  _ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    return this.ctx;
  }
  _burst(freq, dur, gainVal) {
    const ctx = this._ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.3, now + dur);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur);
  }
  playGlock() { this._burst(520, 0.08, 0.18); }
  playAKM()   { this._burst(320, 0.12, 0.25); }
}

const audio = new AudioSystem();

// ------------------------------------------------------------
// WeaponSystem
// ------------------------------------------------------------
const weaponSystem = new WeaponSystem(scene, camera, audio, null);

// UI referansları
const ui = {
  weaponName: document.getElementById('weapon-name'),
  ammoCurrent: document.getElementById('ammo-current'),
  ammoMax: document.getElementById('ammo-max'),
  updateWeaponName(name) { this.weaponName.textContent = name; },
  updateAmmo(cur, max) {
    this.ammoCurrent.textContent = cur;
    this.ammoMax.textContent = max;
  }
};
window.__fpsUI = ui;

// Silahları yükle ve ilkini kuşan
(async () => {
  await weaponSystem.loadAll();
  weaponSystem.equip('glock');
  // Yerden alınabilir bir AKM bırak
  weaponSystem.dropWeaponAt('akm', new THREE.Vector3(3, 0, -4));
})();

// ------------------------------------------------------------
// Girdi
// ------------------------------------------------------------
const keys = {};
window.addEventListener('keydown', (e) => {
  keys[e.code] = true;

  if (e.code === 'KeyR') weaponSystem.reload();
  if (e.code === 'Digit1') weaponSystem.equip('glock');
  if (e.code === 'Digit2') weaponSystem.equip('akm');
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });

// Ateş (sol tık)
window.addEventListener('mousedown', (e) => {
  if (!controls.isLocked) return;
  if (e.button === 0) {
    const now = performance.now() / 1000;
    weaponSystem.tryShoot(now);
    // UI ammo güncelle
    const inst = weaponSystem.getCurrent();
    if (inst) ui.updateAmmo(inst.ammo, inst.maxAmmo);
  }
  // ADS (sağ tık)
  if (e.button === 2) weaponSystem.setADS(true);
});
window.addEventListener('mouseup', (e) => {
  if (e.button === 2) weaponSystem.setADS(false);
});
window.addEventListener('contextmenu', (e) => e.preventDefault());

// ------------------------------------------------------------
// Oyuncu hareketi
// ------------------------------------------------------------
const player = {
  velocity: new THREE.Vector3(),
  speed: 6.5,
  runMultiplier: 1.6,
  height: 1.7,
  radius: 0.35
};

function updateMovement(dt) {
  if (!controls.isLocked) {
    weaponSystem.setMovementState('idle');
    return;
  }

  const forward = new THREE.Vector3();
  camera.getWorldDirection(forward);
  forward.y = 0;
  forward.normalize();

  const right = new THREE.Vector3().crossVectors(forward, camera.up).normalize();

  const input = new THREE.Vector3();
  if (keys['KeyW']) input.add(forward);
  if (keys['KeyS']) input.sub(forward);
  if (keys['KeyD']) input.add(right);
  if (keys['KeyA']) input.sub(right);

  const isMoving = input.lengthSq() > 0;
  const isRunning = isMoving && keys['ShiftLeft'];
  const speed = player.speed * (isRunning ? player.runMultiplier : 1);

  if (isMoving) {
    input.normalize();
    player.velocity.copy(input).multiplyScalar(speed);
    weaponSystem.setMovementState(isRunning ? 'run' : 'walk');
  } else {
    player.velocity.set(0, 0, 0);
    weaponSystem.setMovementState('idle');
  }

  // Basit pozisyon güncelle (çarpışma yok)
  camera.position.addScaledVector(player.velocity, dt);

  // Arena sınırları
  const limit = 55;
  camera.position.x = THREE.MathUtils.clamp(camera.position.x, -limit, limit);
  camera.position.z = THREE.MathUtils.clamp(camera.position.z, -limit, limit);
  camera.position.y = player.height;
}

// ------------------------------------------------------------
// Döngü
// ------------------------------------------------------------
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);

  updateMovement(dt);

  weaponSystem.update(dt);
  weaponSystem.updatePickups(dt, camera.position, (id) => {
    // Yerden silah alma
    weaponSystem.equip(id);
    console.log('Silah alındı:', id);
  });

  renderer.render(scene, camera);
}
animate();

// ------------------------------------------------------------
// Pencere yeniden boyutlandırma
// ------------------------------------------------------------
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// Debug
window.__weaponSystem = weaponSystem;
console.log('WEAPON_CONFIG:', Object.keys(WEAPON_CONFIG));
