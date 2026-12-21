// weapons.js — Sade silah sistemi (telefon yok, NPC yok)

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const WEAPON_CONFIG = {
  glock: {
    id: 'glock',
    enabled: true,
    displayName: 'Glock 19',
    modelFile: './glock_rig.glb',
    fallbackFiles: ['./Game/glock_rig.glb', './glock.glb'],
    magSize: 12,
    fireRate: 0.16,
    damage: 25,
    reloadTime: 1.5,
    adsFov: 60,
    normalFov: 75,
    recoilPitch: 0.075,
    recoilKick: 0.15,
    position: [0.22, -0.20, -0.48],
    yawDeg: 0,
    rigFix: { x: 0, y: 0, z: 0 },
    modelRot: { x: -Math.PI / 2, y: 0, z: 0 },
    scale: 0.60
  },
  akm: {
    id: 'akm',
    enabled: true,
    displayName: 'AKM',
    modelFile: './akm_rig.glb',
    fallbackFiles: ['./Game/akm_rig.glb', './akm.glb'],
    magSize: 30,
    fireRate: 0.11,
    damage: 32,
    reloadTime: 2.05,
    adsFov: 55,
    normalFov: 75,
    recoilPitch: 0.10,
    recoilKick: 0.19,
    position: [0.24, -0.21, -0.50],
    yawDeg: 0,
    rigFix: { x: 0, y: 0, z: 0 },
    modelRot: { x: -Math.PI / 2, y: 0, z: 0 },
    scale: 0.68
  }
};

const DEG_STEPS = [0, 90, 180, 270];
const STORAGE_KEY = 'fps_yaw_deg_clean_v1';

function loadSavedYaw() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (e) { return {}; }
}
function saveYaw(map) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(map)); } catch (e) {}
}

export class WeaponSystem {
  constructor(scene, camera, audio, collision) {
    this.scene = scene;
    this.camera = camera;
    this.loader = new GLTFLoader();

    this.weapons = {};
    this.currentId = null;
    this.savedYaw = loadSavedYaw();

    this.rigRoot = new THREE.Group();
    this.rigRoot.name = 'WeaponRigRoot';
    if (this.camera && !this.camera.children.includes(this.rigRoot)) {
      this.camera.add(this.rigRoot);
    }

    this.basePos = new THREE.Vector3(0.22, -0.20, -0.48);
    this.recoilOffset = 0;
    this.recoilPitch = 0;
    this.isReloading = false;
    this.reloadTimer = null;
    this.isADS = false;
    this.lastShot = 0;

    window.__fpsWeaponSystem = this;
    window.__yaw = (deg) => this.setYawDeg(deg);
    window.__fixYaw = () => this.cycleYaw();

    window.addEventListener('keydown', (e) => {
      if (e.key === 'k' || e.key === 'K') this.cycleYaw();
      if (e.code === 'KeyR') this.reload();
      if (e.code === 'Digit1') this.equip('glock');
      if (e.code === 'Digit2') this.equip('akm');
    });
  }

  getYawDeg(id = this.currentId) {
    if (!id) return 0;
    if (typeof this.savedYaw[id] === 'number') return this.savedYaw[id];
    return WEAPON_CONFIG[id]?.yawDeg ?? 0;
  }

  setYawDeg(deg, id = this.currentId) {
    if (!id || !this.weapons[id]) return 0;
    const norm = ((deg % 360) + 360) % 360;
    this.savedYaw[id] = norm;
    saveYaw(this.savedYaw);
    const inst = this.weapons[id];
    this._forceYaw(inst, norm);
    return norm;
  }

  cycleYaw(id = this.currentId) {
    const cur = this.getYawDeg(id);
    const idx = DEG_STEPS.indexOf(cur);
    const next = DEG_STEPS[(idx + 1) % DEG_STEPS.length];
    return this.setYawDeg(next, id);
  }

  _forceYaw(inst, deg) {
    if (!inst || !inst.orientGroup) return;
    const rad = (deg * Math.PI) / 180;
    inst.orientGroup.rotation.set(0, rad, 0);
    inst.orientGroup.quaternion.setFromEuler(new THREE.Euler(0, rad, 0, 'YXZ'));
  }

  async loadAll() {
    for (const id of Object.keys(WEAPON_CONFIG)) {
      await this._loadWeapon(id);
    }
  }

  async _tryLoadGLTF(files) {
    for (const f of files) {
      if (!f) continue;
      try {
        const gltf = await this.loader.loadAsync(encodeURI(f));
        if (gltf && gltf.scene) return gltf;
      } catch (e) {}
    }
    return null;
  }

  async _loadWeapon(id) {
    const cfg = WEAPON_CONFIG[id];
    const inst = {
      id, cfg,
      ammo: cfg.magSize, maxAmmo: cfg.magSize,
      root: new THREE.Group(),
      orientGroup: new THREE.Group(),
      pivot: new THREE.Group(),
      model: null
    };

    inst.orientGroup.add(inst.pivot);
    inst.root.add(inst.orientGroup);
    this.weapons[id] = inst;

    const gltf = await this._tryLoadGLTF([cfg.modelFile, ...(cfg.fallbackFiles || [])]);
    if (gltf) {
      const model = gltf.scene;
      model.traverse(o => {
        if (o.isMesh || o.isSkinnedMesh) {
          o.frustumCulled = false;
          o.visible = true;
        }
      });

      model.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z);
      let scale = maxDim > 0.0001 ? 0.54 / maxDim : 0.01;
      scale *= (cfg.scale || 1.0);

      model.scale.setScalar(scale);
      model.position.set(-center.x * scale * 0.2, -center.y * scale * 0.15, -center.z * scale * 0.2);
      model.rotation.set(cfg.modelRot.x, cfg.modelRot.y, cfg.modelRot.z);

      inst.pivot.add(model);
      inst.model = model;
    }

    if (!this.rigRoot.children.includes(inst.root)) {
      this.rigRoot.add(inst.root);
    }
    inst.root.visible = false;
    this._forceYaw(inst, this.getYawDeg(id));
  }

  equip(id) {
    if (!this.weapons[id]) return;
    for (const k of Object.keys(this.weapons)) {
      this.weapons[k].root.visible = false;
    }
    this.currentId = id;
    const inst = this.weapons[id];
    inst.root.visible = true;

    const cfg = inst.cfg;
    const p = cfg.position;
    this.basePos.set(p[0], p[1], p[2]);
    this.rigRoot.position.copy(this.basePos);

    this._forceYaw(inst, this.getYawDeg(id));
    inst.pivot.rotation.set(0, 0, 0);
    this.isReloading = false;
    if (this.reloadTimer) { clearTimeout(this.reloadTimer); this.reloadTimer = null; }
  }

  getCurrent() {
    return this.currentId ? this.weapons[this.currentId] : null;
  }

  tryShoot(now) {
    const inst = this.getCurrent();
    if (!inst || this.isReloading) return false;
    if (now - this.lastShot < inst.cfg.fireRate) return false;
    if (inst.ammo <= 0) { this.reload(); return false; }
    this.lastShot = now;
    inst.ammo--;
    this.recoilOffset = inst.cfg.recoilKick;
    this.recoilPitch = inst.cfg.recoilPitch * 2.5;
    return true;
  }

  reload() {
    const inst = this.getCurrent();
    if (!inst || this.isReloading || inst.ammo >= inst.maxAmmo) return;
    this.isReloading = true;
    const dur = inst.cfg.reloadTime;
    this.reloadTimer = setTimeout(() => {
      inst.ammo = inst.maxAmmo;
      this.isReloading = false;
    }, dur * 1000);
  }

  setADS(active) {
    this.isADS = active;
  }

  setMovementState(state) {
    // Sadece yürüme animasyonu için gerek yok, boş bırakıldı
  }

  update(dt) {
    const inst = this.getCurrent();
    if (!inst) return;

    const safeDt = Math.min(dt || 0, 0.05);

    this.recoilOffset = THREE.MathUtils.lerp(this.recoilOffset, 0, safeDt * 14);
    this.recoilPitch = THREE.MathUtils.lerp(this.recoilPitch, 0, safeDt * 14);

    const targetPos = this.basePos.clone();
    if (this.isADS && !this.isReloading) targetPos.set(0.0, -0.14, -0.36);
    targetPos.z += this.recoilOffset;
    this.rigRoot.position.lerp(targetPos, Math.min(1, safeDt * 16));

    if (!this.isReloading) {
      inst.pivot.rotation.x = THREE.MathUtils.lerp(inst.pivot.rotation.x, this.recoilPitch, Math.min(1, safeDt * 18));
      inst.pivot.rotation.z = THREE.MathUtils.lerp(inst.pivot.rotation.z, 0, Math.min(1, safeDt * 18));
    }

    this._forceYaw(inst, this.getYawDeg(inst.id));

    // Görünürlük garantisi
    if (inst.root) inst.root.visible = true;
    if (inst.model) inst.model.visible = true;
  }
}
