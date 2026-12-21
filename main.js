// main.js — Ses geri getirildi + Silah havaya bakma hatası kesin çözüldü

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { WeaponSystem } from './weapons.js';
import { NPCSystem } from './npc-bloom.js';

// ============================================================
// 1. SAHNE, KAMERA, RENDERER
// ============================================================
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87a7c7);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.05, 500);
camera.rotation.order = 'YXZ';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);

scene.add(new THREE.AmbientLight(0xffffff, 0.7));
const sun = new THREE.DirectionalLight(0xffffff, 1.2);
sun.position.set(10, 20, 10);
sun.castShadow = true;
scene.add(sun);

// ============================================================
// 2. SES SİSTEMİ (audio.js'deki isim ne olursa olsun bulur)
// ============================================================
let audio = { playGlock() {}, playAKM() {} };

async function initAudio() {
  try {
    const mod = await import('./audio.js');
    // audio.js içindeki tüm export'ları tara
    const candidates = [mod.AudioSystem, mod.AudioManager, mod.GameAudio, mod.default];
    for (const Ctor of candidates) {
      if (typeof Ctor === 'function') {
        try {
          audio = new Ctor();
          console.log('Ses sistemi başlatıldı:', Ctor.name);
          return;
        } catch (e) {}
      }
    }
    // Sınıf değil de obje export edilmişse
    if (mod.audio && typeof mod.audio.playGlock === 'function') {
      audio = mod.audio;
    } else if (typeof mod.playGlock === 'function') {
      audio = mod;
    }
  } catch (e) {
    console.warn('audio.js yüklenemedi, sessiz mod:', e);
  }
}
initAudio();

// ============================================================
// 3. HARİTA
// ============================================================
const collision = { hasGround: false, addMesh() {}, checkMove() { return true; } };

const loader = new GLTFLoader();
loader.load('./map.glb', (gltf) => {
  const map = gltf.scene;
  map.traverse(o => {
    if (o.isMesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  scene.add(map);
}, undefined, () => {
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(100, 100),
    new THREE.MeshStandardMaterial({ color: 0x3a2a1a })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
});

// ============================================================
// 4. OYUNCU
// ============================================================
const player = {
  position: new THREE.Vector3(0, 1.7, 5),
  velocity: new THREE.Vector3(),
  yaw: 0,
  pitch: 0,
  height: 1.7,
  radius: 0.4,
  speed: 4.5,
  sprintSpeed: 7.0,
  onGround: true
};
camera.position.copy(player.position);

// ============================================================
// 5. SİLAH SİSTEMİ
// ============================================================
const weaponSystem = new WeaponSystem(scene, camera, audio, collision);
window.__fpsWeaponSystem = weaponSystem;

// ✅ Silahın yukarı bakmasını çözen fonksiyon
function fixWeaponOrientation() {
  for (const id of Object.keys(weaponSystem.weapons)) {
    const inst = weaponSystem.weapons[id];
    if (!inst) continue;
    if (inst.orientGroup) {
      inst.orientGroup.rotation.set(0, 0, 0);
      inst.orientGroup.quaternion.identity();
    }
    if (inst.pivot) {
      inst.pivot.rotation.set(0, 0, 0);
    }
    if (inst.model) {
      // Modeli yatay hale getir (X ekseninde -90°)
      inst.model.rotation.set(-Math.PI / 2, 0, 0);
      inst.model.updateMatrixWorld(true);
    }
  }
}

weaponSystem.loadAll().then(() => {
  weaponSystem.equip('glock');
  // İlk yüklemede düzelt
  fixWeaponOrientation();
  setTimeout(fixWeaponOrientation, 200);
  setTimeout(fixWeaponOrientation, 800);
}).catch(err => {
  console.warn('Silah yükleme hatası:', err);
});

// ============================================================
// 6. NPC SİSTEMİ
// ============================================================
const npcSystem = new NPCSystem(scene, camera, collision, weaponSystem);
window.__npcSystem = npcSystem;

if (weaponSystem.setNPCSystem) {
  weaponSystem.setNPCSystem(npcSystem);
}

// ============================================================
// 7. GİRİŞ
// ============================================================
const keys = {};
window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'Digit1') { weaponSystem.equip('glock'); setTimeout(fixWeaponOrientation, 50); }
  if (e.code === 'Digit2') { weaponSystem.equip('akm'); setTimeout(fixWeaponOrientation, 50); }
  if (e.code === 'KeyR') weaponSystem.reload();
  if (e.code === 'Tab' || e.code === 'KeyP') {
    e.preventDefault();
    if (weaponSystem.phoneUI) weaponSystem.phoneUI.toggle();
  }
});
window.addEventListener('keyup', (e) => { keys[e.code] = false; });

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
    const now = performance.now() / 1000;
    if (weaponSystem.tryShoot(now)) {
      npcSystem.onPlayerShoot(camera);
    }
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
// 8. DOKUNMATİK BUTONLAR
// ============================================================
function bindTouchButtons() {
  const fireBtn = document.querySelector('#btn-fire, #fire-btn, [data-action="fire"]');
  if (fireBtn && !fireBtn.dataset.bound) {
    fireBtn.dataset.bound = '1';
    fireBtn.addEventListener('touchstart', (e) => {
      e.preventDefault();
      const now = performance.now() / 1000;
      if (weaponSystem.tryShoot(now)) npcSystem.onPlayerShoot(camera);
    });
  }

  const reloadBtn = document.querySelector('#btn-reload, #reload-btn, [data-action="reload"]');
  if (reloadBtn && !reloadBtn.dataset.bound) {
    reloadBtn.dataset.bound = '1';
    reloadBtn.addEventListener('click', () => weaponSystem.reload());
  }

  const adsBtn = document.querySelector('#btn-ads, #ads-btn, [data-action="ads"]');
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
// 9. HAREKET
// ============================================================
function updatePlayer(dt) {
  const forward = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  const right = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw));

  let move = new THREE.Vector3();
  let isMoving = false;
  let isSprinting = false;

  if (keys['KeyW'] || keys['ArrowUp']) { move.add(forward); isMoving = true; }
  if (keys['KeyS'] || keys['ArrowDown']) { move.sub(forward); isMoving = true; }
  if (keys['KeyA'] || keys['ArrowLeft']) { move.sub(right); isMoving = true; }
  if (keys['KeyD'] || keys['ArrowRight']) { move.add(right); isMoving = true; }
  if (keys['ShiftLeft'] || keys['ShiftRight']) isSprinting = true;

  const joy = window.__joystick;
  if (joy && (Math.abs(joy.x) > 0.1 || Math.abs(joy.y) > 0.1)) {
    move.add(forward.clone().multiplyScalar(-joy.y));
    move.add(right.clone().multiplyScalar(joy.x));
    isMoving = true;
  }

  const speed = isSprinting ? player.sprintSpeed : player.speed;

  if (move.lengthSq() > 0) {
    move.normalize();
    player.position.addScaledVector(move, speed * dt);
  }

  if ((keys['Space'] || window.__jumpPressed) && player.onGround) {
    player.velocity.y = 5.5;
    player.onGround = false;
    window.__jumpPressed = false;
  }

  if (!player.onGround) {
    player.velocity.y -= 15 * dt;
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

  if (isSprinting) weaponSystem.setMovementState('run');
  else if (isMoving) weaponSystem.setMovementState('walk');
  else weaponSystem.setMovementState('idle');
}

// ============================================================
// 10. DÖNGÜ
// ============================================================
let lastTime = performance.now();

function animate() {
  requestAnimationFrame(animate);

  const now = performance.now();
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;

  updatePlayer(dt);
  weaponSystem.update(dt);
  npcSystem.update(dt, player.position);

  window.__playerPos = player.position;

  // ✅ Her karede model rotasyonunu kilitle (yukarı bakmasını engeller)
  const cur = weaponSystem.getCurrent();
  if (cur && cur.model) {
    cur.model.rotation.set(-Math.PI / 2, 0, 0);
  }

  renderer.render(scene, camera);
}
animate();

// ============================================================
// 11. RESIZE
// ============================================================
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// ============================================================
// 12. HUD / SKOR
// ============================================================
window.__fpsUI = window.__fpsUI || {
  updateWeaponName(name) {
    const el = document.querySelector('#weapon-name, #weaponName');
    if (el) el.textContent = name;
  },
  updateAmmo(ammo, max) {
    const el = document.querySelector('#ammo, #ammo-count');
    if (el) el.textContent = `${ammo}/${max}`;
  },
  updateScore(score) {
    const el = document.querySelector('#score, #skor');
    if (el) el.textContent = `SKOR ${score}`;
  },
  damagePlayer(amount) {
    window.__playerHP = Math.max(0, (window.__playerHP ?? 100) - amount);
    const el = document.querySelector('#hp, #health');
    if (el) el.textContent = `HP ${window.__playerHP}`;
  }
};

// ============================================================
// 13. KONSOL TESTLERİ
// ============================================================
window.__spawnNPC = (n = 1) => npcSystem.spawnCount(n, player.position);
window.__clearNPCs = () => {
  for (const npc of [...npcSystem.npcs]) npcSystem.scene.remove(npc.object);
  npcSystem.npcs.length = 0;
};
window.__teleport = (x, y, z) => player.position.set(x, y, z);
