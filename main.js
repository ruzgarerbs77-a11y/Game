import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { WeaponSystem } from './weapons.js';

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87a7c7);

const camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.05, 500);
camera.rotation.order = 'YXZ';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
document.body.appendChild(renderer.domElement);

scene.add(new THREE.AmbientLight(0xffffff, 0.8));
const sun = new THREE.DirectionalLight(0xffffff, 1.3);
sun.position.set(15, 30, 10);
scene.add(sun);

// Harita (Eski map.glb)
const loader = new GLTFLoader();
loader.load('./map.glb', (gltf) => {
  scene.add(gltf.scene);
}, undefined, () => {
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: 0x3a2a1a }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
});

// Eski doğuş noktası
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

// Silah
const weaponSystem = new WeaponSystem(scene, camera);
weaponSystem.loadAll().then(() => weaponSystem.equip('glock'));

// Giriş (Klavye)
const keys = {};
window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'Digit1') weaponSystem.equip('glock');
  if (e.code === 'Digit2') weaponSystem.equip('akm');
  if (e.code === 'KeyR') weaponSystem.reload();
  if (e.key === 'k' || e.key === 'K') weaponSystem.cycleYaw();
});
window.addEventListener('keyup', (e) => keys[e.code] = false);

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

// Dokunmatik butonlar (ID ile bağlı)
const btnFire = document.getElementById('btn-fire');
if (btnFire) btnFire.addEventListener('touchstart', (e) => { e.preventDefault(); weaponSystem.tryShoot(performance.now() / 1000); });
const btnReload = document.getElementById('btn-reload');
if (btnReload) btnReload.addEventListener('click', () => weaponSystem.reload());
const btnAds = document.getElementById('btn-ads');
if (btnAds) {
  btnAds.addEventListener('touchstart', (e) => { e.preventDefault(); weaponSystem.setADS(true); camera.fov = weaponSystem.getCurrent()?.cfg.adsFov || 60; camera.updateProjectionMatrix(); });
  btnAds.addEventListener('touchend', (e) => { e.preventDefault(); weaponSystem.setADS(false); camera.fov = weaponSystem.getCurrent()?.cfg.normalFov || 75; camera.updateProjectionMatrix(); });
}

// Joystick
const joyZone = document.getElementById('joystick-zone');
const joyKnob = document.getElementById('joystick-knob');
const joystick = { x: 0, y: 0, active: false, id: null, startX: 0, startY: 0 };

if (joyZone && joyKnob) {
  joyZone.addEventListener('touchstart', (e) => {
    const t = e.changedTouches[0];
    joystick.active = true; joystick.id = t.identifier; joystick.startX = t.clientX; joystick.startY = t.clientY;
  });
  window.addEventListener('touchmove', (e) => {
    if (!joystick.active) return;
    for (const t of e.changedTouches) {
      if (t.identifier === joystick.id) {
        const dx = t.clientX - joystick.startX;
        const dy = t.clientY - joystick.startY;
        const max = 50;
        const len = Math.min(Math.sqrt(dx*dx+dy*dy), max);
        const angle = Math.atan2(dy, dx);
        joystick.x = Math.cos(angle) * (len / max);
        joystick.y = Math.sin(angle) * (len / max);
        joyKnob.style.transform = `translate(${Math.cos(angle)*len}px, ${Math.sin(angle)*len}px)`;
      }
    }
  });
  window.addEventListener('touchend', (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === joystick.id) {
        joystick.active = false; joystick.x = 0; joystick.y = 0;
        joyKnob.style.transform = 'translate(0px, 0px)';
      }
    }
  });
}

function updatePlayer(dt) {
  const forward = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
  const right = new THREE.Vector3(Math.cos(player.yaw), 0, -Math.sin(player.yaw));

  let move = new THREE.Vector3();
  if (keys['KeyW'] || keys['ArrowUp']) move.add(forward);
  if (keys['KeyS'] || keys['ArrowDown']) move.sub(forward);
  if (keys['KeyA'] || keys['ArrowLeft']) move.sub(right);
  if (keys['KeyD'] || keys['ArrowRight']) move.add(right);

  if (Math.abs(joystick.x) > 0.1 || Math.abs(joystick.y) > 0.1) {
    move.add(forward.clone().multiplyScalar(-joystick.y));
    move.add(right.clone().multiplyScalar(joystick.x));
  }

  if (move.lengthSq() > 0) {
    move.normalize();
    player.position.addScaledVector(move, player.speed * dt);
  }

  camera.position.copy(player.position);
  camera.rotation.y = player.yaw;
  camera.rotation.x = player.pitch;
}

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

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
