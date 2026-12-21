// main.js — Oyun çekirdeği: renderer, sahne, harita, oyuncu, döngü

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { CollisionSystem } from './collision.js';
import { AudioManager } from './audio.js';
import { WeaponSystem, WEAPON_CONFIG } from './weapons.js';
import { HUD } from './ui-hud.js';

// ---------- HATA YAKALAMA ----------
window.addEventListener('error', (e) => {
  const msg = e.message || 'Bilinmeyen hata';
  HUD.showError('Hata: ' + msg);
  console.error('[GLOBAL ERROR]', e.error || e);
});
window.addEventListener('unhandledrejection', (e) => {
  const msg = (e.reason && e.reason.message) ? e.reason.message : String(e.reason);
  HUD.showError('Promise hatası: ' + msg);
  console.error('[UNHANDLED REJECTION]', e.reason);
});
document.getElementById('error-close').addEventListener('click', () => {
  document.getElementById('error-banner').classList.add('hidden');
});

// ---------- TEMEL DEĞİŞKENLER ----------
const canvas = document.getElementById('game-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87a9c9);
scene.fog = new THREE.Fog(0x87a9c9, 25, 70);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.05, 120);
camera.rotation.order = 'YXZ';
scene.add(camera);

// Işık
const hemi = new THREE.HemisphereLight(0xffffff, 0x334455, 1.1);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffffff, 1.6);
sun.position.set(30, 50, 20);
scene.add(sun);

// ---------- OYUNCU ----------
const player = {
  pos: new THREE.Vector3(0, 0.2, 5),
  vel: new THREE.Vector3(),
  yaw: 0,
  pitch: 0,
  onGround: false,
  hp: 100,
  score: 0,
  spawn: new THREE.Vector3(0, 0.2, 5),
  respawnY: -15,
  speedWalk: 4.2,
  speedRun: 6.8,
  jumpVel: 5.2,
  gravity: -16,
  eyeHeight: 1.65
};

// ---------- HARİTA / ÇARPIŞMA ----------
let collision = new CollisionSystem(scene, [], null, player.respawnY);
let mapMeshes = [];
let mapLoaded = false;

const loader = new GLTFLoader();
const mapFile = './map.glb';

(async function loadMap() {
  try {
    const gltf = await loader.loadAsync(mapFile);
    scene.add(gltf.scene);
    mapMeshes = [];
    gltf.scene.traverse(o => {
      if (o.isMesh) {
        mapMeshes.push(o);
        o.castShadow = false;
        o.receiveShadow = false;
        if (o.material && o.material.map) {
          o.material.map.colorSpace = THREE.SRGBColorSpace;
        }
      }
    });

    // Collider'ları hesapla (büyük mesh'lerin bounding box'ları)
    const colliders = [];
    mapMeshes.forEach(mesh => {
      mesh.updateWorldMatrix(true, false);
      const box = new THREE.Box3().setFromObject(mesh);
      const size = box.getSize(new THREE.Vector3());
      // sadece duvar gibi dik olanlar
      if (size.y > 1.0 && (size.x < 6 || size.z < 6)) {
        colliders.push(box);
      }
      // her zaman duvar olarak ekle (kutu benzeri)
      // zemin değilse ekle:
      if (size.y > 0.4 && size.x < 12 && size.z < 12 && !(size.y < 0.6 && Math.abs(box.min.y) < 0.5)) {
        colliders.push(box);
      }
    });

    // Sınırlar
    const overall = new THREE.Box3().setFromObject(gltf.scene);
    const bounds = {
      min: new THREE.Vector3(overall.min.x + 0.5, overall.min.y, overall.min.z + 0.5),
      max: new THREE.Vector3(overall.max.x - 0.5, overall.max.y + 10, overall.max.z - 0.5)
    };

    collision = new CollisionSystem(scene, colliders, bounds, player.respawnY);

    // Güvenli spawn: harita üstü
    const groundY = collision.sampleGround(new THREE.Vector3(0, overall.max.y, 0), mapMeshes);
    const spawnY = groundY !== null ? groundY : (overall.min.y + 1);
    player.spawn.set(0, spawnY, 5);
    player.pos.copy(player.spawn);

    mapLoaded = true;
  } catch (e) {
    console.warn('[map] map.glb yüklenemedi, fallback zemin:', e.message);
    // Basit fallback zemin
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 60),
      new THREE.MeshStandardMaterial({ color: 0x445544 })
    );
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);
    mapMeshes.push(ground);

    // Birkaç kutu duvar
    for (let i = 0; i < 8; i++) {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(2, 2.5, 2),
        new THREE.MeshStandardMaterial({ color: 0x887766 })
      );
      const angle = (i / 8) * Math.PI * 2;
      const r = 8;
      box.position.set(Math.cos(angle) * r, 1.25, Math.sin(angle) * r);
      scene.add(box);
      mapMeshes.push(box);
    }

    const colliders = [];
    mapMeshes.forEach(m => {
      if (m.geometry.type === 'BoxGeometry') {
        m.updateWorldMatrix(true, false);
        colliders.push(new THREE.Box3().setFromObject(m));
      }
    });
    collision = new CollisionSystem(
      scene,
      colliders,
      { min: new THREE.Vector3(-28, -5, -28), max: new THREE.Vector3(28, 20, 28) },
      player.respawnY
    );
    player.spawn.set(0, 0.01, 5);
    player.pos.copy(player.spawn);
    mapLoaded = true;
  }
})();

// ---------- SES ----------
const audio = new AudioManager();
window.__fpsAudio = audio;

// ---------- SİLAH SİSTEMİ ----------
const weapons = new WeaponSystem(scene, camera, audio, collision);
weapons.loadAll().then(() => {
  // İlk silah Glock
  weapons.equip('glock');
  const inst = weapons.getCurrent();
  if (inst) {
    hud.updateWeaponName(inst.cfg.displayName);
    hud.updateAmmo(inst.ammo, inst.maxAmmo);
  }
  console.log('[weapons] yüklendi. Debug:');
  weapons.debugLog.forEach(l => console.log(l));
  // debug panele yaz
  const dp = document.getElementById('debug-panel');
  if (dp) dp.textContent = weapons.debugLog.join('\n');
});

// ---------- HUD ----------
const hud = new HUD();
window.__fpsUI = hud;

// Başlangıç silah durumu
window.__bagItems = [];
window.__currentWeapon = null;

// Envanter: her iki silah da mevcut
function refreshBagItems() {
  const items = [];
  for (const id of Object.keys(WEAPON_CONFIG)) {
    const inst = weapons.weapons[id];
    items.push({
      id,
      name: WEAPON_CONFIG[id].displayName,
      ammo: inst ? inst.ammo : WEAPON_CONFIG[id].magSize,
      maxAmmo: WEAPON_CONFIG[id].magSize
    });
  }
  window.__bagItems = items;
  window.__currentWeapon = weapons.currentId;
  hud.refreshBag();
}

// UI callback'leri
hud.onShoot = () => {
  if (hud.bagOpen || hud.settingsOpen) return;
  const now = performance.now() * 0.001;
  if (weapons.tryShoot(now)) {
    const inst = weapons.getCurrent();
    if (inst) {
      hud.updateAmmo(inst.ammo, inst.maxAmmo);
      // geri tepme
      player.pitch += inst.cfg.recoilPitch;
      player.yaw += (Math.random() - 0.5) * inst.cfg.recoilYaw * 2;
      // skor
      player.score += 1;
      hud.updateScore(player.score);
    }
  }
};

hud.onReload = () => {
  if (hud.bagOpen || hud.settingsOpen) return;
  weapons.reload();
  const inst = weapons.getCurrent();
  if (inst) hud.updateAmmo(inst.ammo, inst.maxAmmo);
};

hud.onJump = () => {
  if (hud.bagOpen || hud.settingsOpen) return;
  if (player.onGround) {
    player.vel.y = player.jumpVel;
    player.onGround = false;
    weapons.setMovementState('jump');
  }
};

hud.onADS = (active) => {
  if (hud.bagOpen || hud.settingsOpen) return;
  weapons.setADS(active);
  const inst = weapons.getCurrent();
  if (inst) {
    camera.fov = active ? inst.cfg.adsFov : inst.cfg.normalFov;
    camera.updateProjectionMatrix();
    if (hud.crosshair) hud.crosshair.style.opacity = active ? '0.3' : '1';
  }
};

hud.onMove = (dx, dy) => {
  // joystick yönü: dx sağ/sol, dy yukarı/aşağı (aşağı +)
  player.joyX = dx;
  player.joyY = dy;
};

hud.onLook = (dx, dy) => {
  if (hud.bagOpen || hud.settingsOpen) return;
  const sens = hud.settings.sensitivity * 0.0025;
  player.yaw -= dx * sens;
  player.pitch -= dy * sens;
  player.pitch = Math.max(-Math.PI / 2 + 0.05, Math.min(Math.PI / 2 - 0.05, player.pitch));
};

hud.onEquip = (id) => {
  weapons.equip(id);
  const inst = weapons.getCurrent();
  if (inst) {
    hud.updateWeaponName(inst.cfg.displayName);
    hud.updateAmmo(inst.ammo, inst.maxAmmo);
    window.__currentWeapon = id;
  }
};

hud.onDrop = () => {
  const inst = weapons.getCurrent();
  if (!inst) return;
  const pos = player.pos.clone();
  // önüne bırak
  const forward = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  pos.addScaledVector(forward, 1.2);
  weapons.dropWeaponAt(inst.id, pos);
  hud.closeBag();
};

hud.onUIBlock = (blocked) => {
  if (blocked) {
    hud.fireHeld = false;
    hud.adsHeld = false;
  }
};

// İlk dokunuşta ses kilidini aç
function unlockAudioOnce() {
  audio.unlock();
  audio.setVolume(hud.settings.volume);
  window.removeEventListener('touchstart', unlockAudioOnce);
  window.removeEventListener('mousedown', unlockAudioOnce);
}
window.addEventListener('touchstart', unlockAudioOnce, { passive: true });
window.addEventListener('mousedown', unlockAudioOnce, { passive: true });

// ---------- HAREKET GÜNCELLEME ----------
let lastTime = performance.now();
let accum = 0;
const FIXED_DT = 1 / 90;
let walkCycle = 0;

function updatePlayer(dt) {
  // Joystick yönü
  const jx = player.joyX || 0;
  const jy = player.joyY || 0;

  // Kamera yönüne göre hareket
  const forward = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  const right = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw));

  let moveDir = new THREE.Vector3();
  moveDir.addScaledVector(forward, -jy);
  moveDir.addScaledVector(right, jx);
  if (moveDir.lengthSq() > 1) moveDir.normalize();

  const isMoving = moveDir.lengthSq() > 0.001;
  const isRunning = Math.abs(jy) > 0.7 || Math.abs(jx) > 0.7;
  const speed = isRunning ? player.speedRun : player.speedWalk;

  // Yatay hız
  const targetVX = moveDir.x * speed;
  const targetVZ = moveDir.z * speed;

  // Yumuşak ivme
  const accel = 12;
  player.vel.x += (targetVX - player.vel.x) * Math.min(1, accel * dt);
  player.vel.z += (targetVZ - player.vel.z) * Math.min(1, accel * dt);

  // Dikey
  player.vel.y += player.gravity * dt;

  // Delta
  const delta = new THREE.Vector3(
    player.vel.x * dt,
    player.vel.y * dt,
    player.vel.z * dt
  );

  const newPos = collision.moveWithSlide(player.pos, delta, mapMeshes);

  // Zemin kontrolü
  const groundY = collision.sampleGround(newPos, mapMeshes);
  if (groundY !== null && newPos.y <= groundY + 0.01) {
    newPos.y = groundY;
    player.vel.y = 0;
    player.onGround = true;
  } else {
    player.onGround = false;
  }

  player.pos.copy(newPos);

  // Düşme koruması
  if (collision.checkFall(player.pos)) {
    player.pos.copy(player.spawn);
    player.vel.set(0, 0, 0);
    player.hp = 100;
    hud.updateHP(player.hp);
  }

  // Kamera pozisyonu
  camera.position.set(player.pos.x, player.pos.y + player.eyeHeight, player.pos.z);
  camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ');

  // Hareket animasyonu
  if (isMoving && player.onGround) {
    walkCycle += dt * (isRunning ? 12 : 8);
    weapons.setMovementState(isRunning ? 'run' : 'walk');
  } else if (!player.onGround) {
    weapons.setMovementState('jump');
  } else {
    weapons.setMovementState('idle');
  }

  // Silah sallanması (bob)
  if (isMoving && player.onGround) {
    const bob = Math.sin(walkCycle) * 0.012;
    const bob2 = Math.cos(walkCycle * 2) * 0.008;
    weapons.rigRoot.position.set(0.26 + bob2, -0.26 + Math.abs(bob), -0.55);
  } else {
    weapons.rigRoot.position.lerp(new THREE.Vector3(0.26, -0.26, -0.55), 0.12);
  }
}

// ---------- ANA DÖNGÜ ----------
function animate() {
  requestAnimationFrame(animate);
  const now = performance.now();
  let dt = (now - lastTime) / 1000;
  lastTime = now;
  if (dt > 0.1) dt = 0.1;

  accum += dt;
  while (accum >= FIXED_DT) {
    if (mapLoaded) {
      updatePlayer(FIXED_DT);
    }
    accum -= FIXED_DT;
  }

  // Silah animasyonları
  weapons.update(dt);

  // Pickup'lar
  if (mapLoaded) {
    weapons.updatePickups(dt, player.pos, (id) => {
      // Yerden alınca envantere ekle (zaten var, sadece kuşan)
      weapons.equip(id);
      const inst = weapons.getCurrent();
      if (inst) {
        hud.updateWeaponName(inst.cfg.displayName);
        hud.updateAmmo(inst.ammo, inst.maxAmmo);
        window.__currentWeapon = id;
      }
    });
  }

  // Otomatik ateş (fireHeld)
  if (hud.fireHeld && !hud.bagOpen && !hud.settingsOpen) {
    const t = performance.now() * 0.001;
    if (weapons.tryShoot(t)) {
      const inst = weapons.getCurrent();
      if (inst) {
        hud.updateAmmo(inst.ammo, inst.maxAmmo);
        player.pitch += inst.cfg.recoilPitch;
        player.score += 1;
        hud.updateScore(player.score);
      }
    }
  }

  // ADS held
  if (hud.adsHeld && !weapons.isADS) {
    hud.onADS(true);
  } else if (!hud.adsHeld && weapons.isADS) {
    hud.onADS(false);
  }

  renderer.render(scene, camera);
}

// ---------- YENİDEN BOYUTLANDIRMA ----------
function onResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}
window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => setTimeout(onResize, 100));

// ---------- BAŞLAT ----------
animate();
setTimeout(() => {
  refreshBagItems();
  hud.updateHP(player.hp);
  hud.updateScore(player.score);
}, 500);

// periyodik envanter yenile
setInterval(refreshBagItems, 2000);

console.log('[main] FPS oyunu başlatıldı.');
