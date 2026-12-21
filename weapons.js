// weapons.js — FPS silah sistemi (temiz elde tutuş, akıcı şarjör değişimi, AKM + Glock)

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
    modelFile: null, // Eski/bozuk GLB ile çakışmayı önlemek için kapalı
    magSize: 12,
    fireRate: 0.16,
    damage: 25,
    reloadTime: 1.35,
    adsFov: 55,
    normalFov: 75,
    recoilPitch: 0.04,
    recoilYaw: 0.012,
    sound: 'glock',

    position: [0.23, -0.19, -0.46],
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
    recoilPitch: 0.06,
    recoilYaw: 0.02,
    sound: 'akm',

    position: [0.26, -0.21, -0.52],
    rotation: [0, 0, 0],
    scale: 1.0,
    zPush: 0.0
  }
};

const TARGET_LENGTH = 0.48;

function buildProceduralWeapon(id) {
  const group = new THREE.Group();
  const isAK = id === 'akm';

  const metalMat = new THREE.MeshStandardMaterial({
    color: isAK ? 0x26292d : 0x22252a,
    metalness: 0.72,
    roughness: 0.32
  });
  const slideMat = new THREE.MeshStandardMaterial({
    color: isAK ? 0x35393f : 0x3d424a,
    metalness: 0.6,
    roughness: 0.38
  });
  const gripMat = new THREE.MeshStandardMaterial({
    color: isAK ? 0x7c4520 : 0x2b2e33,
    metalness: 0.15,
    roughness: 0.82
  });

  // Ana gövde / sürgü
  const slide = new THREE.Mesh(
    new THREE.BoxGeometry(isAK ? 0.072 : 0.056, isAK ? 0.085 : 0.068, isAK ? 0.54 : 0.27),
    slideMat
  );
  slide.position.set(0, 0.035, isAK ? -0.10 : -0.04);
  group.add(slide);

  // Namlu
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.013, 0.015, isAK ? 0.18 : 0.065, 12),
    metalMat
  );
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.04, isAK ? -0.43 : -0.19);
  group.add(barrel);

  // Kabza
  const grip = new THREE.Mesh(
    new THREE.BoxGeometry(0.052, 0.155, 0.07),
    gripMat
  );
  grip.position.set(0, -0.065, 0.05);
  grip.rotation.x = 0.24;
  group.add(grip);

  // Hareketli şarjör (reload animasyonunda çıkarılıp takılır)
  const magPivot = new THREE.Group();
  magPivot.position.set(0, isAK ? -0.02 : -0.01, isAK ? -0.16 : -0.02);
  const magMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.042, isAK ? 0.21 : 0.125, isAK ? 0.068 : 0.052),
    metalMat
  );
  magMesh.position.set(0, isAK ? -0.09 : -0.055, 0);
  magMesh.rotation.x = isAK ? 0.42 : 0.12;
  magPivot.add(magMesh);
  group.add(magPivot);
  group.userData.magPivot = magPivot;

  if (isAK) {
    // El kundağı + dipçik
    const handguard = new THREE.Mesh(
      new THREE.BoxGeometry(0.068, 0.065, 0.22),
      gripMat
    );
    handguard.position.set(0, 0.005, -0.24);
    group.add(handguard);

    const stock = new THREE.Mesh(
      new THREE.BoxGeometry(0.058, 0.105, 0.25),
      gripMat
    );
    stock.position.set(0, -0.01, 0.25);
    group.add(stock);
  }

  // Namlu ateş flaşı
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffbe3b,
    transparent: true,
    opacity: 0
  });
  const flash = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.15, 8), flashMat);
  flash.rotation.x = -Math.PI / 2;
  flash.position.set(0, 0.04, isAK ? -0.57 : -0.27);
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

    this.basePos = new THREE.Vector3(0.23, -0.19, -0.46);
    this.recoilOffset = 0;
    this.recoilPitch = 0;
    this.flashTimer = 0;
    this.reloadProgress = 0;
    this.walkTime = 0;
    this.moveSpeed = 0;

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

    if (cfg.modelFile) {
      try {
        const gltf = await this.loader.loadAsync(encodeURI(cfg.modelFile));
        inst.gltf = gltf;
        const model = gltf.scene;

        model.traverse(o => {
          if (o.isMesh || o.isSkinnedMesh) {
            o.frustumCulled = false;
            o.castShadow = false;
            o.receiveShadow = false;
            o.visible = true;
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
        this.debugLog.push(`[${id}] GLB yüklendi`);
        loadedExternal = true;
      } catch (e) {
        this.debugLog.push(`[${id}] GLB yok -> procedural FPS modeli`);
      }
    }

    if (!loadedExternal) {
      const model = buildProceduralWeapon(id);
      inst.pivot.add(model);
      const rot = cfg.rotation || [0, 0, 0];
      inst.pivot.rotation.set(rot[0], rot[1], rot[2]);
      inst.pivot.position.set(0, 0, cfg.zPush || 0);
      inst.root.add(inst.pivot);
      inst.model = model;
      this.debugLog.push(`[${id}] temiz FPS modeli aktif`);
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
    const p = cfg.position || [0.23, -0.19, -0.46];
    this.basePos.set(p[0], p[1], p[2]);
    this.rigRoot.position.copy(this.basePos);
    this.rigRoot.rotation.set(0, 0, 0);
    this.recoilOffset = 0;
    this.recoilPitch = 0;
    this.reloadProgress = 0;

    if (this.reloadTimer) {
      clearTimeout(this.reloadTimer);
      this.reloadTimer = null;
    }
    this.isReloading = false;

    window.__currentWeapon = id;
    if (window.__fpsUI) {
      window.__fpsUI.updateWeaponName(cfg.displayName);
      window.__fpsUI.updateAmmo(inst.ammo, inst.maxAmmo);
    }
  }

  getCurrent() {
    return this.currentId ? this.weapons[this.currentId] : null;
  }

  setMovementState(state) {
    if (state === 'run') this.moveSpeed = 1.6;
    else if (state === 'walk') this.moveSpeed = 1.0;
    else this.moveSpeed = 0;
  }

  tryShoot(now) {
    const inst = this.getCurrent();
    if (!inst || this.isReloading) return false;
    if (now - this.lastShot < inst.cfg.fireRate) return false;
    if (inst.ammo <= 0) { this.reload(); return false; }
    this.lastShot = now;
    inst.ammo--;

    this.recoilOffset = 0.08;
    this.recoilPitch = inst.cfg.recoilPitch * 2.2;
    this.flashTimer = 0.055;

    const flash = inst.model && inst.model.userData ? inst.model.userData.flash : null;
    if (flash && flash.material) {
      flash.material.opacity = 0.95;
      flash.rotation.z = Math.random() * Math.PI * 2;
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
    this.reloadProgress = 0;

    if (this.reloadTimer) clearTimeout(this.reloadTimer);
    this.reloadTimer = setTimeout(() => {
      inst.ammo = inst.maxAmmo;
      this.reloadTimer = null;
      this.isReloading = false;
      this.reloadProgress = 0;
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

    // Hafif yürüme nefes/sallanması
    let bobX = 0;
    let bobY = 0;
    if (this.moveSpeed > 0 && !this.isADS && !this.isReloading) {
      this.walkTime += dt * 9 * this.moveSpeed;
      bobX = Math.cos(this.walkTime * 0.5) * 0.012;
      bobY = Math.abs(Math.sin(this.walkTime)) * 0.012;
    }

    // ADS (nişan) geçişi
    const targetPos = this.basePos.clone();
    if (this.isADS && !this.isReloading) {
      targetPos.x = 0.0;
      targetPos.y = -0.135;
      targetPos.z = -0.37;
    }
    targetPos.x += bobX;
    targetPos.y -= bobY;
    targetPos.z += this.recoilOffset;

    this.rigRoot.position.lerp(targetPos, Math.min(1, dt * 16));

    // Şarjör değiştirme animasyonu (0 -> 0.5 çıkar, 0.5 -> 1 tak)
    const magPivot = inst.model && inst.model.userData ? inst.model.userData.magPivot : null;
    if (this.isReloading) {
      const dur = inst.cfg.reloadTime || 1.35;
      this.reloadProgress = Math.min(1, this.reloadProgress + dt / dur);
      const p = this.reloadProgress;
      const dropCurve = p < 0.5 ? p * 2 : (1 - p) * 2; // 0 -> 1 -> 0

      inst.pivot.rotation.x = -0.45 * Math.sin(p * Math.PI);
      inst.pivot.rotation.z = 0.35 * Math.sin(p * Math.PI);
      if (magPivot) {
        magPivot.position.y = -0.01 - dropCurve * 0.16;
        magPivot.rotation.x = dropCurve * 0.35;
      }
    } else {
      inst.pivot.rotation.x = THREE.MathUtils.lerp(inst.pivot.rotation.x, this.recoilPitch, Math.min(1, dt * 18));
      inst.pivot.rotation.z = THREE.MathUtils.lerp(inst.pivot.rotation.z, 0, Math.min(1, dt * 18));
      if (magPivot) {
        magPivot.position.y = THREE.MathUtils.lerp(magPivot.position.y, -0.01, Math.min(1, dt * 16));
        magPivot.rotation.x = THREE.MathUtils.lerp(magPivot.rotation.x, 0, Math.min(1, dt * 16));
      }
    }

    // Namlu flaşı sönümü
    const flash = inst.model && inst.model.userData ? inst.model.userData.flash : null;
    if (flash && flash.material) {
      if (this.flashTimer > 0) {
        this.flashTimer = Math.max(0, this.flashTimer - dt);
        flash.material.opacity = (this.flashTimer / 0.055) * 0.95;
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
