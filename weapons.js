import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const WEAPON_CONFIG = {
  glock: {
    id: 'glock', displayName: 'Glock 19',
    modelFile: './glock_rig.glb',
    fallbackFiles: ['./Game/glock_rig.glb', './glock.glb'],
    magSize: 12, fireRate: 0.16, reloadTime: 1.5,
    adsFov: 60, normalFov: 75, recoilPitch: 0.05, recoilKick: 0.08,
    position: [0.25, -0.22, -0.60],   // ✅ Kameranın önü, sağ alt
    scale: 0.25,                       // ✅ Küçük ve ekranı kapatmaz
    modelRot: { x: 0, y: 0, z: 0 }     // ✅ Doğal yön
  },
  akm: {
    id: 'akm', displayName: 'AKM',
    modelFile: './akm_rig.glb',
    fallbackFiles: ['./Game/akm_rig.glb', './akm.glb'],
    magSize: 30, fireRate: 0.11, reloadTime: 2.05,
    adsFov: 55, normalFov: 75, recoilPitch: 0.07, recoilKick: 0.10,
    position: [0.28, -0.24, -0.65],
    scale: 0.30,
    modelRot: { x: 0, y: 0, z: 0 }
  }
};

export class WeaponSystem {
  constructor(scene, camera) {
    this.scene = scene; this.camera = camera;
    this.loader = new GLTFLoader();
    this.weapons = {}; this.currentId = null;

    this.rigRoot = new THREE.Group();
    this.camera.add(this.rigRoot);

    this.basePos = new THREE.Vector3(0.25, -0.22, -0.60);
    this.recoilOffset = 0; this.recoilPitch = 0;
    this.isReloading = false; this.isADS = false; this.lastShot = 0;
  }

  async loadAll() {
    for (const id of Object.keys(WEAPON_CONFIG)) await this._loadWeapon(id);
  }

  async _loadWeapon(id) {
    const cfg = WEAPON_CONFIG[id];
    const inst = {
      id, cfg, ammo: cfg.magSize, maxAmmo: cfg.magSize,
      root: new THREE.Group(), model: null
    };
    this.weapons[id] = inst;

    for (const f of [cfg.modelFile, ...(cfg.fallbackFiles || [])]) {
      try {
        const gltf = await this.loader.loadAsync(encodeURI(f));
        if (gltf && gltf.scene) {
          const model = gltf.scene;
          model.traverse(o => { if (o.isMesh || o.isSkinnedMesh) o.frustumCulled = false; });
          model.updateMatrixWorld(true);
          const box = new THREE.Box3().setFromObject(model);
          const size = box.getSize(new THREE.Vector3());
          const maxDim = Math.max(size.x, size.y, size.z);
          let scale = (maxDim > 0.0001 ? 1.0 / maxDim : 0.01) * cfg.scale;
          model.scale.setScalar(scale);
          model.rotation.set(cfg.modelRot.x, cfg.modelRot.y, cfg.modelRot.z);
          inst.root.add(model);
          inst.model = model;
          break;
        }
      } catch (e) {}
    }
    this.rigRoot.add(inst.root);
    inst.root.visible = false;
  }

  equip(id) {
    if (!this.weapons[id]) return;
    for (const k of Object.keys(this.weapons)) this.weapons[k].root.visible = false;
    this.currentId = id;
    const inst = this.weapons[id];
    inst.root.visible = true;
    const p = inst.cfg.position;
    this.basePos.set(p[0], p[1], p[2]);
    this.rigRoot.position.copy(this.basePos);
  }

  getCurrent() { return this.currentId ? this.weapons[this.currentId] : null; }

  tryShoot(now) {
    const inst = this.getCurrent();
    if (!inst || this.isReloading || now - this.lastShot < inst.cfg.fireRate) return;
    if (inst.ammo <= 0) { this.reload(); return; }
    this.lastShot = now; inst.ammo--;
    this.recoilOffset = inst.cfg.recoilKick;
    this.recoilPitch = inst.cfg.recoilPitch * 2.5;
  }

  reload() {
    const inst = this.getCurrent();
    if (!inst || this.isReloading || inst.ammo >= inst.maxAmmo) return;
    this.isReloading = true;
    setTimeout(() => { inst.ammo = inst.maxAmmo; this.isReloading = false; }, inst.cfg.reloadTime * 1000);
  }

  setADS(active) { this.isADS = active; }

  update(dt) {
    const inst = this.getCurrent();
    if (!inst) return;
    const safeDt = Math.min(dt || 0, 0.05);
    this.recoilOffset = THREE.MathUtils.lerp(this.recoilOffset, 0, safeDt * 14);
    this.recoilPitch = THREE.MathUtils.lerp(this.recoilPitch, 0, safeDt * 14);

    const targetPos = this.basePos.clone();
    targetPos.z += this.recoilOffset;
    this.rigRoot.position.lerp(targetPos, Math.min(1, safeDt * 16));
    
    if (inst.root) inst.root.visible = true;
    if (inst.model) inst.model.visible = true;
  }
}
