// weapons.js — FPS silah sistemi (yarınki sunum için kırılmayan tam sürüm)

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const ANIM_ALIASES = {
  glock: {
    idle:   ['idle', 'glock_idle', 'gun_idle', 'arm_idle', 'rest', 'pose', 'stand'],
    shoot:  ['shoot', 'fire', 'glock_shoot', 'glock_fire', 'attack', 'shot', 'trigger'],
    reload: ['reload', 'glock_reload', 'mag'],
    grip:   ['grip', 'ads', 'aim', 'ironsight'],
    walk:   ['walk', 'walk_01'],
    run:    ['run', 'sprint', 'run_01'],
    jump:   ['jump', 'air', 'leap']
  },
  akm: {
    idle:   ['idle', 'akm_idle', 'ak_idle', 'rifle_idle', 'rest', 'pose', 'stand'],
    shoot:  ['shoot', 'fire', 'akm_shoot', 'ak_fire', 'rifle_shoot', 'attack'],
    reload: ['reload', 'akm_reload', 'rifle_reload'],
    grip:   ['grip', 'ads', 'aim'],
    walk:   ['walk', 'walk_01'],
    run:    ['run', 'sprint', 'run_01'],
    jump:   ['jump', 'air', 'leap']
  }
};

export const SLOT_NAMES = ['idle', 'shoot', 'reload', 'grip', 'walk', 'run', 'jump'];

export const EXTRA_PARTS = {
  akm: [],
  glock: []
};

export const WEAPON_CONFIG = {
  glock: {
    id: 'glock',
    enabled: true,
    displayName: 'Glock 19',
    modelFile: './glock_rig.glb',
    magSize: 12,
    fireRate: 0.16,
    damage: 25,
    reloadTime: 1.3,
    adsFov: 55,
    normalFov: 75,
    recoilPitch: 0.035,
    recoilYaw: 0.012,
    sound: 'glock',

    // Sağ-alt FPS konumu (namlu -Z yani karşıya bakar)
    position: [0.24, -0.20, -0.48],
    rotation: [0, 0, 0],
    scale: 1.0,
    zPush: 0.0
  },
  akm: {
    id: 'akm',
    enabled: true,
    displayName: 'AKM',
    modelFile: './akm_rig.glb',
    magSize: 30,
    fireRate: 0.11,
    damage: 32,
    reloadTime: 1.9,
    adsFov: 50,
    normalFov: 75,
    recoilPitch: 0.055,
    recoilYaw: 0.02,
    sound: 'akm',

    position: [0.27, -0.22, -0.54],
    rotation: [0, 0, 0],
    scale: 1.0,
    zPush: 0.0
  }
};

const TARGET_LENGTH = 0.48;

function buildProceduralWeapon(id) {
  const group = new THREE.Group();
  const isAK = id === 'akm';

  const bodyMat = new THREE.MeshStandardMaterial({
    color: isAK ? 0x2b2d30 : 0x25282c,
    metalness: 0.65,
    roughness: 0.35
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: isAK ? 0x7c4722 : 0x3b3f45,
    metalness: 0.25,
    roughness: 0.7
  });

  // Gövde / sürgü
  const slide = new THREE.Mesh(
    new THREE.BoxGeometry(isAK ? 0.075 : 0.06, isAK ? 0.09 : 0.075, isAK ? 0.56 : 0.28),
    bodyMat
  );
  slide.position.set(0, 0.03, isAK ? -0.10 : -0.04);
  group.add(slide);

  // Namlu ucu
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.014, 0.014, isAK ? 0.18 : 0.06, 10),
    bodyMat
  );
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.035, isAK ? -0.44 : -0.20);
  group.add(barrel);

  // Kabza
  const grip = new THREE.Mesh(
    new THREE.BoxGeometry(0.055, 0.16, 0.075),
    accentMat
  );
  grip.position.set(0, -0.07, 0.05);
  grip.rotation.x = 0.24;
  group.add(grip);

  // Şarjör
  const mag = new THREE.Mesh(
    new THREE.BoxGeometry(0.045, isAK ? 0.22 : 0.13, isAK ? 0.07 : 0.055),
    bodyMat
  );
  mag.position.set(0, isAK ? -0.10 : -0.06, isAK ? -0.16 : -0.03);
  mag.rotation.x = isAK ? 0.42 : 0.12;
  group.add(mag);

  if (isAK) {
    // Kundak / dipçik
    const stock = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.11, 0.26),
      accentMat
    );
    stock.position.set(0, -0.01, 0.26);
    group.add(stock);
  }

  // Namlu ateş flaşı
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffb732,
    transparent: true,
    opacity: 0
  });
  const flash = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 8), flashMat);
  flash.rotation.x = -Math.PI / 2;
  flash.position.set(0, 0.035, isAK ? -0.58 : -0.28);
  group.add(flash);
  group.userData.flash = flash;

  return group;
}

export class WeaponSystem {
  constructor(scene, camera, audio, collision) {
    this.scene = scene;
    this.camera = camera;
    this.audio = audio;
    this.collision = collision;
    this.loader = new GLTFLoader();

    this.weapons = {};
    this.currentId = null;

    this.rigRoot = new THREE.Group();
    this.rigRoot.name = 'WeaponRigRoot';
    if (this.camera && !this.camera.children.includes(this.rigRoot)) {
      this.camera.add(this.rigRoot);
    }

    this.basePos = new THREE.Vector3(0.24, -0.20, -0.48);
    this.recoilOffset = 0;
    this.recoilPitch = 0;
    this.flashTimer = 0;
    this.reloadSpin = 0;

    this.isReloading = false;
    this.reloadTimer = null;
    this.isADS = false;
    this.lastShot = 0;
    this.debugLog = [];

    this.pickups = [];
    this.pickupGroup = new THREE.Group();
    this.scene.add(this.pickupGroup);
  }

  async loadAll() {
    for (const id of Object.keys(WEAPON_CONFIG)) {
      if (WEAPON_CONFIG[id].enabled === false) {
        this.debugLog.push(`[${id}] devre dışı`);
        continue;
      }
      await this._loadWeapon(id);
    }
  }

  async _loadWeapon(id) {
    const cfg = WEAPON_CONFIG[id];
    const inst = {
      id,
      cfg,
      gltf: null,
      mixer: null,
      actions: {},
      activeAction: null,
      currentSlot: 'idle',
      ammo: cfg.magSize,
      maxAmmo: cfg.magSize,
      root: new THREE.Group(),
      pivot: new THREE.Group(),
      model: null,
      extraMixers: [],
      extraObjects: []
    };
    this.weapons[id] = inst;

    let loadedExternal = false;

    try {
      const gltf = await this.loader.loadAsync(encodeURI(cfg.modelFile));
      inst.gltf = gltf;
      const model = gltf.scene;

      const seenMeshNames = new Set();
      model.traverse(o => {
        if (o.isMesh || o.isSkinnedMesh) {
          o.frustumCulled = false;
          o.castShadow = false;
          o.receiveShadow = false;
          o.visible = true;
          if (o.name && seenMeshNames.has(o.name)) {
            o.visible = false;
          } else if (o.name) {
            seenMeshNames.add(o.name);
          }
          if (o.material) {
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            mats.forEach(m => {
              if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
              m.depthTest = true;
              m.depthWrite = true;
            });
          }
        }
      });

      model.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z);
      let scale = maxDim > 0.0001 ? TARGET_LENGTH / maxDim : 0.01;
      if (!isFinite(scale) || scale <= 0) scale = 0.01;
      scale = Math.max(0.0005, Math.min(scale, 500)) * (cfg.scale || 1.0);

      model.scale.setScalar(scale);
      model.position.set(0, 0, 0);
      model.rotation.set(0, 0, 0);

      inst.pivot.add(model);
      const rot = cfg.rotation || [0, 0, 0];
      inst.pivot.rotation.set(rot[0], rot[1], rot[2]);
      inst.pivot.position.set(0, 0, cfg.zPush || 0);
      inst.root.add(inst.pivot);
      inst.model = model;

      inst.mixer = new THREE.AnimationMixer(model);
      this._mapAnimations(inst, gltf.animations, cfg.id);
      this.debugLog.push(`[${id}] GLB yüklendi (${gltf.animations.length} clip)`);
      loadedExternal = true;
    } catch (e) {
      this.debugLog.push(`[${id}] GLB yok/atlandı -> temiz FPS modeli`);
    }

    if (!loadedExternal) {
      const model = buildProceduralWeapon(id);
      inst.pivot.add(model);
      const rot = cfg.rotation || [0, 0, 0];
      inst.pivot.rotation.set(rot[0], rot[1], rot[2]);
      inst.pivot.position.set(0, 0, cfg.zPush || 0);
      inst.root.add(inst.pivot);
      inst.model = model;
    }

    this.rigRoot.add(inst.root);
    inst.root.visible = false;
  }

  _mapAnimations(inst, animations, weaponId) {
    const aliases = ANIM_ALIASES[weaponId] || ANIM_ALIASES.glock;
    const lower = animations.map(c => ({ orig: c, low: c.name.toLowerCase() }));

    for (const slot of SLOT_NAMES) {
      const candidates = aliases[slot] || [slot];
      let found = null;
      for (const cand of candidates) {
        const cl = cand.toLowerCase();
        const match = lower.find(x => x.low === cl || x.low.includes(cl));
        if (match) { found = match.orig; break; }
      }
      if (found) {
        const action = inst.mixer.clipAction(found);
        action.enabled = true;
        action.clampWhenFinished = false;
        action.loop = (slot === 'shoot' || slot === 'jump') ? THREE.LoopOnce : THREE.LoopRepeat;
        inst.actions[slot] = action;
      }
    }

    if (inst.actions.idle) {
      inst.actions.idle.play();
      inst.activeAction = inst.actions.idle;
      inst.currentSlot = 'idle';
    }
  }

  equip(id) {
    if (!this.weapons[id] && WEAPON_CONFIG[id]) {
      this._loadWeapon(id);
    }
    if (!this.weapons[id]) return;

    for (const key of Object.keys(this.weapons)) {
      this.weapons[key].root.visible = false;
    }
    this.currentId = id;
    const inst = this.weapons[id];
    inst.root.visible = true;

    const cfg = inst.cfg;
    const p = cfg.position || [0.24, -0.20, -0.48];
    this.basePos.set(p[0], p[1], p[2]);
    this.rigRoot.position.copy(this.basePos);
    this.rigRoot.rotation.set(0, 0, 0);
    this.recoilOffset = 0;
    this.recoilPitch = 0;
    this.reloadSpin = 0;

    if (this.reloadTimer) {
      clearTimeout(this.reloadTimer);
      this.reloadTimer = null;
    }
    this.isReloading = false;
    if (inst.mixer) inst.mixer.stopAllAction();
    inst.activeAction = null;
    inst.currentSlot = 'idle';
    if (inst.actions.idle) {
      inst.actions.idle.reset().play();
      inst.activeAction = inst.actions.idle;
    }

    window.__currentWeapon = id;
    if (window.__fpsUI) {
      window.__fpsUI.updateWeaponName(cfg.displayName);
      window.__fpsUI.updateAmmo(inst.ammo, inst.maxAmmo);
    }
  }

  getCurrent() {
    return this.currentId ? this.weapons[this.currentId] : null;
  }

  setMovementState(_state) {}

  tryShoot(now) {
    const inst = this.getCurrent();
    if (!inst || this.isReloading) return false;
    if (now - this.lastShot < inst.cfg.fireRate) return false;
    if (inst.ammo <= 0) { this.reload(); return false; }
    this.lastShot = now;
    inst.ammo--;

    // Geri tepme + namlu flaşı
    this.recoilOffset = 0.085;
    this.recoilPitch = inst.cfg.recoilPitch * 2.4;
    this.flashTimer = 0.055;

    const flash = inst.model && inst.model.userData ? inst.model.userData.flash : null;
    if (flash && flash.material) {
      flash.material.opacity = 0.92;
      flash.rotation.z = Math.random() * Math.PI * 2;
    }

    const shootAct = inst.actions.shoot;
    if (shootAct && inst.mixer) {
      shootAct.loop = THREE.LoopOnce;
      shootAct.clampWhenFinished = false;
      shootAct.reset().play();
    }

    if (this.audio) {
      if (inst.cfg.sound === 'glock' && this.audio.playGlock) this.audio.playGlock();
      else if (this.audio.playAKM) this.audio.playAKM();
    }
    return true;
  }

  reload() {
    const inst = this.getCurrent();
    if (!inst || this.isReloading || inst.ammo >= inst.maxAmmo) return;
    this.isReloading = true;
    this.reloadSpin = 1;
    if (this.reloadTimer) clearTimeout(this.reloadTimer);
    this.reloadTimer = setTimeout(() => {
      inst.ammo = inst.maxAmmo;
      this.reloadTimer = null;
      this.isReloading = false;
      this.reloadSpin = 0;
      if (window.__fpsUI) window.__fpsUI.updateAmmo(inst.ammo, inst.maxAmmo);
    }, inst.cfg.reloadTime * 1000);
    if (window.__fpsUI) window.__fpsUI.updateAmmo(inst.ammo, inst.maxAmmo);
  }

  setADS(active) {
    this.isADS = active;
  }

  update(dt) {
    const inst = this.getCurrent();
    if (!inst) return;

    if (inst.mixer) inst.mixer.update(dt);

    // Geri tepme yumuşak dönüşü
    this.recoilOffset = THREE.MathUtils.lerp(this.recoilOffset, 0, Math.min(1, dt * 18));
    this.recoilPitch = THREE.MathUtils.lerp(this.recoilPitch, 0, Math.min(1, dt * 16));

    // ADS (nişan) geçişi
    const targetPos = this.basePos.clone();
    if (this.isADS) {
      targetPos.x = 0.0;
      targetPos.y = -0.13;
      targetPos.z = -0.38;
    }
    targetPos.z += this.recoilOffset;

    this.rigRoot.position.lerp(targetPos, Math.min(1, dt * 16));

    // Şarjör değiştirme eğimi
    if (this.isReloading) {
      this.reloadSpin = THREE.MathUtils.lerp(this.reloadSpin, 1, Math.min(1, dt * 8));
    } else {
      this.reloadSpin = THREE.MathUtils.lerp(this.reloadSpin, 0, Math.min(1, dt * 10));
    }

    inst.pivot.rotation.x = this.recoilPitch - this.reloadSpin * 0.55;
    inst.pivot.rotation.z = this.reloadSpin * 0.35;

    // Namlu flaşı sönümü
    const flash = inst.model && inst.model.userData ? inst.model.userData.flash : null;
    if (flash && flash.material) {
      if (this.flashTimer > 0) {
        this.flashTimer = Math.max(0, this.flashTimer - dt);
        flash.material.opacity = (this.flashTimer / 0.055) * 0.92;
      } else {
        flash.material.opacity = 0;
      }
    }
  }

  dropWeaponAt(id, position) {
    const group = new THREE.Group();
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.25, 0.14, 0.55),
      new THREE.MeshStandardMaterial({ color: id === 'akm' ? 0x5c3a1a : 0x2b2b2b, metalness: 0.6, roughness: 0.4 })
    );
    group.add(box);
    group.position.copy(position);
    group.position.y = position.y + 0.4;
    this.pickupGroup.add(group);
    const pickup = { id, object: group, baseY: group.position.y, taken: false };
    this.pickups.push(pickup);
    return pickup;
  }

  updatePickups(dt, playerPos, onPickup) {
    const t = performance.now() * 0.001;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      if (p.taken) continue;
      p.object.rotation.y += dt * 1.2;
      p.object.position.y = p.baseY + Math.sin(t * 2 + i) * 0.08;
      const dx = p.object.position.x - playerPos.x;
      const dz = p.object.position.z - playerPos.z;
      if (Math.sqrt(dx * dx + dz * dz) < 1.2) {
        p.taken = true;
        this.pickupGroup.remove(p.object);
        this.pickups.splice(i, 1);
        onPickup(p.id);
      }
    }
  }
}
