// main.js — Tam düzenlenmiş, silah görünür, eski harita ve eski doğuş noktası

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { WeaponSystem } from './weapons.js';

// ============================================================
// 1. SAHNE, KAMERA, RENDERER
// ============================================================
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87a7c7);

// ✅ near = 0.01 yapıldı ki silah kameranın önünde kesilmesin
const camera = new THREE.PerspectiveCamera(
  75,
  window.innerWidth / window.innerHeight,
  0.01,
  500
);
camera.rotation.order = 'YXZ';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
document.body.appendChild(renderer.domElement);

// Işıklar
scene.add(new THREE.AmbientLight(0xffffff, 0.8));
const sun = new THREE.DirectionalLight(0xffffff, 1.3);
sun.position.set(15, 30, 10);
scene.add(sun);

// ============================================================
// 2. HARİTA (map.glb)
// ============================================================
const loader = new GLTFLoader();
loader.load('./map.glb', (gltf) => {
  const map = gltf.scene;
  scene.add(map);
}, undefined, () => {
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(200, 200),
    new THREE.MeshStandardMaterial({ color: 0x3a2a1a })
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
});

// ============================================================
// 3. OYUNCU (Eski doğuş noktası: 0, 1.7, 5)
// ============================================================
const player = {
  position: new THREE.Vector3(0, 1.7, 5),
  velocity: new THREE.Vector3(),
  yaw: 0,
  pitch: 0,
  height: 1.7,
  speed: 5.0,
  sprintSpeed: 8.0,
  onGround: true
};
camera.position.copy(player.position);

// ============================================================
// 4. SİLAH SİSTEMİ
// ============================================================
const weaponSystem = new WeaponSystem(scene, camera);
window.__fpsWeaponSystem = weaponSystem;

weaponSystem.loadAll().then(() => {
  weaponSystem.equip('glock');
}).catch(err => {
  console.warn('Silah yükleme hatası:', err);
});

// ============================================================
// 5. GİRİŞ (Klavye, Fare, Pointer Lock)
// ============================================================
const keys = {};
window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'Digit1') weaponSystem.equip('glock');
  if (e.code === 'Digit2') weaponSystem.equip('akm');
  if (e.code === 'KeyR') weaponSystem.reload();
  if (e.key === 'k' || e.key === 'K') weaponSystem.cycleYaw();
});
window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
});

renderer.domElement.addEventListener('click', () => {
  if (!document.pointerLockElement) renderer.domElement.requestPointerLock();
});

document.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement === renderer.domElement) {
    player.yaw -= e.movementX * 0.0022;
    player.pitch -= e.movementY * 0.0022;
    player.pitch = Math.max(-Math.PI / 2 + 0.05, Math.min(Math.PI / 2 - 0.05, player.pitch));
  }
});

document.addEventListener('mousedown', (e) => {
  if (e.button === 0 && document.pointerLockElement === renderer.domElement) {
    weaponSystem.tryShoot(performance.now() / 1000);
  }
  if (e.button === 2) {
    weaponSystem.setADS(true);
    camera.fov = weaponSystem.getCurrent()?.cfg.adsFov || 60;
    camera.updateProjectionMatrix();
  }
});

document.addEventListener('mouseup', (e) => {
  if (e.button === 2) {
    weaponSystem.setADS(false);
    camera.fov = weaponSystem.getCurrent()?.cfg.normalFov || 75;
    camera.updateProjectionMatrix();
  }
});

// ============================================================
// 6. DOKUNMATİK BUTONLAR (HUD)
// ============================================================
function bindTouchButtons() {
  const fireBtn = document.querySelector('#btn-fire, #fire-btn, [data-action="fire"], .ates-btn');
  if (fireBtn && !fireBtn.dataset.bound) {
    fireBtn.dataset.bound = '1';
    fireBtn.addEventListener('touchstart', (e) => {
      e.preventDefault();
      weaponSystem.tryShoot(performance.now() / 1000);
    });
    fireBtn.addEventListener('click', (e) => {
      e.preventDefault();
      weaponSystem.tryShoot(performance.now() / 1000);
    });
  }

  const reloadBtn = document.querySelector('#btn-reload, #reload-btn, [data-action="reload"], .sarjor-btn');
  if (reloadBtn && !reloadBtn.dataset.bound) {
    reloadBtn.dataset.bound = '1';
    reloadBtn.addEventListener('click', () => weaponSystem.reload());
  }

  const adsBtn = document.querySelector('#btn-ads, #ads-btn, [data-action="ads"], .ads-btn');
  if (adsBtn && !adsBtn.dataset.bound) {
    adsBtn.dataset.bound = '1';
    adsBtn.addEventListener('touchstart', (e) => {
      e.preventDefault();
      weaponSystem.setADS(true);
      camera.fov = weaponSystem.getCurrent()?.cfg.adsFov || 60;
      camera.updateProjectionMatrix();
    });
    adsBtn.addEventListener('touchend', (e) => {
      e.preventDefault();
      weaponSystem.setADS(false);
      camera.fov = weaponSystem.getCurrent()?.cfg.normalFov || 75;
      camera.updateProjectionMatrix();
    });
  }
}
setTimeout(bindTouchButtons, 1000);
setTimeout(bindTouchButtons, 2000);

// ============================================================
// 7. HAREKET
// ============================================================
function updatePlayer(dt) {
  const forward = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  const right = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw));

  let move = new THREE.Vector3();
  let isSprinting = false;

  if (keys['KeyW'] || keys['ArrowUp']) move.add(forward);
  if (keys['KeyS'] || keys['ArrowDown']) move.sub(forward);
  if (keys['KeyA'] || keys['ArrowLeft']) move.sub(right);
  if (keys['KeyD'] || keys['ArrowRight']) move.add(right);
  if (keys['ShiftLeft'] || keys['ShiftRight']) isSprinting = true;

  // Joystick desteği (window.__joystick varsa)
  const joy = window.__joystick;
  if (joy && (Math.abs(joy.x) > 0.1 || Math.abs(joy.y) > 0.1)) {
    move.add(forward.clone().multiplyScalar(-joy.y));
    move.add(right.clone().multiplyScalar(joy.x));
  }

  const speed = isSprinting ? player.sprintSpeed : player.speed;

  if (move.lengthSq() > 0) {
    move.normalize();
    player.position.addScaledVector(move, speed * dt);
  }

  // Zıplama
  if ((keys['Space'] || window.__jumpPressed) && player.onGround) {
    player.velocity.y = 6.0;
    player.onGround = false;
    window.__jumpPressed = false;
  }

  // Yerçekimi
  if (!player.onGround) {
    player.velocity.y -= 16 * dt;
    player.position.y += player.velocity.y * dt;
    if (player.position.y <= player.height) {
      player.position.y = player.height;
      player.velocity.y = 0;
      player.onGround = true;
    }
  }

  camera.position.copy(player.position);
  camera.rotation.y = player.yaw;
  camera.rotation.x = player.pitch;
}

// ============================================================
// 8. OYUN DÖNGÜSÜ
// ============================================================
let lastTime = performance.now();

function animate() {
  requestAnimationFrame(animate);

  const now = performance.now();
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  updatePlayer(dt);
  weaponSystem.update(dt);

  renderer.render(scene, camera);
}
animate();

// ============================================================
// 9. PENCERE BOYUTU
// ============================================================
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
