// weapons.js — FPS silah sistemi (yön kilidi, garantili reload, fallback zinciri, tam sürüm)

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const ANIM_ALIASES = {
  glock: {
    idle:   ['idle', 'glock_idle', 'gun_idle', 'arm_idle', 'rest', 'pose', 'stand', 'breathe'],
    shoot:  ['shoot', 'fire', 'glock_shoot', 'glock_fire', 'attack', 'shot', 'trigger', 'recoil'],
    reload: ['reload', 'glock_reload', 'reload_01', 'mag', 'magazine', 'ammo_in'],
    grip:   ['grip', 'ads', 'aim', 'glock_aim', 'ironsight', 'scope'],
    walk:   ['walk', 'glock_walk', 'walk_01', 'move'],
    run:    ['run', 'glock_run', 'sprint', 'run_01'],
    jump:   ['jump', 'glock_jump', 'air', 'leap', 'fall']
  },
  akm: {
    idle:   ['idle', 'akm_idle', 'ak_idle', 'ak47_idle', 'rifle_idle', 'rest', 'pose', 'stand'],
    shoot:  ['shoot', 'fire', 'akm_shoot', 'ak_fire', 'ak47_shoot', 'rifle_shoot', 'attack'],
    reload: ['reload', 'akm_reload', 'ak_reload', 'ak47_reload', 'rifle_reload', 'mag'],
    grip:   ['grip', 'ads', 'aim', 'akm_aim', 'ak47_aim', 'ironsight'],
    walk:   ['walk', 'akm_walk', 'ak_walk', 'walk_01', 'move'],
    run:    ['run', 'akm_run', 'ak_run', 'sprint', 'run_01'],
    jump:   ['jump', 'akm_jump', 'ak_jump', 'air', 'leap']
  }
};

export const SLOT_NAMES = ['idle', 'shoot', 'reload', 'grip', 'walk', 'run', 'jump'];

export const EXTRA_PARTS = {
  akm: [],
  glock: []
};

const STORAGE_YAW_KEY = 'fps_weapon_yaw_v1';

function loadSavedYawMap() {
  try {
    const raw = localStorage.getItem(STORAGE_YAW_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (e) {
    return {};
  }
}

function saveYawMap(map) {
  try {
    localStorage.setItem(STORAGE_YAW_KEY, JSON.stringify(map));
  } catch (e) {}
}

export const WEAPON_CONFIG = {
  glock: {
    id: 'glock',
    enabled: true,
    displayName: 'Glock 19',
    modelFile: './glock_rig.glb',
    fallbackFiles: [
      './Game/glock_rig.glb',
      './glock.glb',
      './Rigged Glock 19 by PuKkBuMXDD - gDhOo5jkNX.glb'
    ],
    magSize: 12,
    fireRate: 0.16,
    damage: 25,
    reloadTime: 1.5,
    adsFov: 55,
    normalFov: 75,
    recoilPitch: 0.048,
    recoilYaw: 0.015,
    sound: 'glock',

    // İki kollu FPS tutuşu için sağ-alt merkez
    position: [0.18, -0.22, -0.46],
    // Sağa bakma sorununu kırmak için varsayılan -PI/2; gerekirse otomatik hizalama override eder
    rotation: [0, -Math.PI / 2, 0],
    autoOrientForward: true,
    scale: 1.0,
    zPush: 0.0
  },
  akm: {
    id: 'akm',
    enabled: true,
    displayName: 'AKM',
    modelFile: './akm_rig.glb',
    fallbackFiles: [
      './Game/akm_rig.glb',
      './akm.glb',
      './ak47_rig.glb'
    ],
    magSize: 30,
    fireRate: 0.11,
    damage: 32,
    reloadTime: 2.05,
    adsFov: 50,
    normalFov: 75,
    recoilPitch: 0.068,
    recoilYaw: 0.024,
    sound: 'akm',

    position: [0.20, -0.24, -0.52],
    rotation: [0, -Math.PI / 2, 0],
    autoOrientForward: true,
    scale: 1.0,
    zPush: 0.0
  }
};

const TARGET_LENGTH = 0.56;
const YAW_CANDIDATES = [0, Math.PI / 2, Math.PI, -Math.PI / 2];

function buildProceduralWeapon(id) {
  const group = new THREE.Group();
  const isAK = id === 'akm';

  const metalMat = new THREE.MeshStandardMaterial({
    color: isAK ? 0x26292d : 0x23262b,
    metalness: 0.75,
    roughness: 0.30
  });
  const slideMat = new THREE.MeshStandardMaterial({
    color: isAK ? 0x393e45 : 0x454a52,
    metalness: 0.62,
    roughness: 0.36
  });
  const gripMat = new THREE.MeshStandardMaterial({
    color: isAK ? 0x7c4520 : 0x2b2e33,
    metalness: 0.15,
    roughness: 0.82
  });

  const slide = new THREE.Mesh(
    new THREE.BoxGeometry(isAK ? 0.072 : 0.056, isAK ? 0.085 : 0.068, isAK ? 0.54 : 0.27),
    slideMat
  );
  slide.position.set(0, 0.035, isAK ? -0.10 : -0.04);
  group.add(slide);

  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.013, 0.015, isAK ? 0.18 : 0.065, 12),
    metalMat
  );
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.04, isAK ? -0.43 : -0.19);
  group.add(barrel);

  const grip = new THREE.Mesh(
    new THREE.BoxGeometry(0.052, 0.155, 0.07),
    gripMat
  );
  grip.position.set(0, -0.065, 0.05);
  grip.rotation.x = 0.24;
  group.add(grip);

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

function buildFallbackMagProxy() {
  const proxy = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: 0x1e2126,
    metalness: 0.7,
    roughness: 0.35
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.11, 0.048), mat);
  mesh.position.set(0, -0.055, 0);
  proxy.add(mesh);
  proxy.visible = false;
  return proxy;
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
    this._ensureCameraAttachment();

    this.savedYawMap = loadSavedYawMap();

    this.basePos = new THREE.Vector3(0.18, -0.22, -0.46);
    this.baseRot = new THREE.Euler(0, -Math.PI / 2, 0);

    this.recoilOffset = 0;
    this.recoilPitch = 0;
    this.flashTimer = 0;
    this.reloadProgress = 0;
    this.reloadPhase = 'idle'; // 'idle' | 'out' | 'in'
    this.walkTime = 0;
    this.moveSpeed = 0;
    this.movementState = 'idle';

    this.isReloading = false;
    this.reloadTimer = null;
    this.isADS = false;
    this.lastShot = 0;
    this.debugLog = [];

    this.pickups = [];
    this.pickupGroup = new THREE.Group();
    this.scene.add(this.pickupGroup);

    window.__fpsWeaponSystem = this;
  }

  _ensureCameraAttachment() {
    if (this.camera && !this.camera.children.includes(this.rigRoot)) {
      this.camera.add(this.rigRoot);
    }
  }

  _computeAutoYaw(size, cfgYaw) {
    // Modelin X ve Z boyutları birbirine çok yakınsa kullanıcı/config yaw'ını koru.
    // X belirgin uzunsa model +X/-X ekseninde yatıyor olabilir; Z belirgin uzunsa 0 veya PI.
    const dx = size.x;
    const dz = size.z;
    if (Math.abs(dx - dz) < Math.max(dx, dz) * 0.25) {
      return cfgYaw;
    }
    if (dx > dz * 1.35) {
      // Genelde Blender/GLB silahları +X'e bakar -> -PI/2 ile -Z'ye çevir
      return -Math.PI / 2;
    }
    return 0;
  }

  async loadAll() {
    this._ensureCameraAttachment();
    for (const id of Object.keys(WEAPON_CONFIG)) {
      if (WEAPON_CONFIG[id].enabled === false) {
        this.debugLog.push(`[${id}] devre dışı`);
        continue;
      }
      await this._loadWeapon(id);
    }
  }

  async _tryLoadGLTF(candidates) {
    for (const file of candidates) {
      if (!file) continue;
      try {
        const gltf = await this.loader.loadAsync(encodeURI(file));
        if (gltf && gltf.scene) return { gltf, file };
      } catch (e) {}
    }
    return null;
  }

  async _loadWeapon(id) {
    const cfg = WEAPON_CONFIG[id];
    const existing = this.weapons[id];
    const inst = existing || {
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
      magCandidate: null,
      magProxy: null,
      autoYaw: (cfg.rotation && cfg.rotation[1]) || 0,
      extraMixers: [],
      extraObjects: []
    };

    // Yeniden yüklemede eski çocukları temizle
    inst.pivot.clear();
    if (!inst.root.children.includes(inst.pivot)) {
      inst.root.add(inst.pivot);
    }
    this.weapons[id] = inst;

    const candidates = [cfg.modelFile, ...(cfg.fallbackFiles || [])];
    const loaded = await this._tryLoadGLTF(candidates);

    const cfgRot = cfg.rotation || [0, -Math.PI / 2, 0];

    if (loaded) {
      const { gltf, file } = loaded;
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
          if (!inst.magCandidate && o.name && /mag|clip|ammo|loader/i.test(o.name)) {
            inst.magCandidate = o;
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
      const center = box.getCenter(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z);
      let scale = maxDim > 0.0001 ? TARGET_LENGTH / maxDim : 0.01;
      if (!isFinite(scale) || scale <= 0) scale = 0.01;
      scale = Math.max(0.0005, Math.min(scale, 500)) * (cfg.scale || 1.0);

      model.scale.setScalar(scale);
      model.position.set(
        -center.x * scale * 0.35,
        -center.y * scale * 0.25,
        -center.z * scale * 0.35
      );
      model.rotation.set(0, 0, 0);

      inst.autoYaw = cfg.autoOrientForward ? this._computeAutoYaw(size, cfgRot[1]) : cfgRot[1];

      // Şarjör mesh'i yoksa görünür reload proxy'si bağla
      const magProxy = buildFallbackMagProxy();
      magProxy.position.set(0, -0.04, -0.05);
      inst.pivot.add(magProxy);
      inst.magProxy = magProxy;

      inst.pivot.add(model);
      const savedYaw = typeof this.savedYawMap[id] === 'number' ? this.savedYawMap[id] : inst.autoYaw;
      inst.pivot.rotation.set(cfgRot[0], savedYaw, cfgRot[2]);
      inst.pivot.position.set(0, 0, cfg.zPush || 0);
      inst.model = model;

      inst.mixer = new THREE.AnimationMixer(model);
      this._mapAnimations(inst, gltf.animations, cfg.id);

      const clipNames = gltf.animations.map(c => c.name);
      this.debugLog.push(`[${id}] ${file} | yaw=${savedYaw.toFixed(2)} | clips: ${clipNames.join(', ') || '(yok)'}`);
      await this._loadExtraParts(inst);
    } else {
      const model = buildProceduralWeapon(id);
      inst.autoYaw = 0;
      inst.pivot.add(model);
      const savedYaw = typeof this.savedYawMap[id] === 'number' ? this.savedYawMap[id] : 0;
      inst.pivot.rotation.set(cfgRot[0], savedYaw, cfgRot[2]);
      inst.pivot.position.set(0, 0, cfg.zPush || 0);
      inst.model = model;
      this.debugLog.push(`[${id}] GLB bulunamadı -> procedural FPS modeli`);
    }

    if (!this.rigRoot.children.includes(inst.root)) {
      this.rigRoot.add(inst.root);
    }
    inst.root.visible = this.currentId === id;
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

  async _loadExtraParts(inst) {
    const parts = EXTRA_PARTS[inst.id] || [];
    for (const part of parts) {
      try {
        const gltf = await this.loader.loadAsync(encodeURI(part.file));
        const obj = gltf.scene;
        if (inst.model) {
          obj.scale.copy(inst.model.scale);
          obj.rotation.copy(inst.model.rotation);
          obj.position.copy(inst.model.position);
        }
        inst.pivot.add(obj);
        inst.extraObjects.push(obj);
        if (gltf.animations && gltf.animations.length > 0) {
          const em = new THREE.AnimationMixer(obj);
          gltf.animations.forEach(c => em.clipAction(c).play());
          inst.extraMixers.push(em);
        }
      } catch (e) {}
    }
  }

  setYaw(yaw, weaponId = null) {
    const id = weaponId || this.currentId;
    if (!id || !this.weapons[id]) return;
    const inst = this.weapons[id];
    const cfgRot = inst.cfg.rotation || [0, 0, 0];
    this.savedYawMap[id] = yaw;
    saveYawMap(this.savedYawMap);
    this.baseRot.set(cfgRot[0], yaw, cfgRot[2]);
    inst.pivot.rotation.copy(this.baseRot);
    this.debugLog.push(`[${id}] yaw güncellendi: ${yaw.toFixed(2)}`);
  }

  cycleYaw(weaponId = null) {
    const id = weaponId || this.currentId;
    if (!id || !this.weapons[id]) return 0;
    const current = typeof this.savedYawMap[id] === 'number'
      ? this.savedYawMap[id]
      : this.weapons[id].pivot.rotation.y;

    let bestIdx = 0;
    let bestDiff = Infinity;
    YAW_CANDIDATES.forEach((cand, idx) => {
      const diff = Math.abs(Math.atan2(Math.sin(cand - current), Math.cos(cand - current)));
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIdx = idx;
      }
    });
    const nextYaw = YAW_CANDIDATES[(bestIdx + 1) % YAW_CANDIDATES.length];
    this.setYaw(nextYaw, id);
    return nextYaw;
  }

  getStatus() {
    const inst = this.getCurrent();
    return {
      currentId: this.currentId,
      yaw: inst ? inst.pivot.rotation.y : 0,
      savedYawMap: { ...this.savedYawMap },
      isReloading: this.isReloading,
      reloadPhase: this.reloadPhase,
      ammo: inst ? inst.ammo : 0,
      debugLog: this.debugLog.slice(-10)
    };
  }

  equip(id) {
    this._ensureCameraAttachment();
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
    const p = cfg.position || [0.18, -0.22, -0.46];
    const r = cfg.rotation || [0, -Math.PI / 2, 0];
    const yaw = typeof this.savedYawMap[id] === 'number' ? this.savedYawMap[id] : (inst.autoYaw ?? r[1]);

    this.basePos.set(p[0], p[1], p[2]);
    this.baseRot.set(r[0], yaw, r[2]);

    this.rigRoot.position.copy(this.basePos);
    this.rigRoot.rotation.set(0, 0, 0);
    inst.pivot.rotation.copy(this.baseRot);

    this.recoilOffset = 0;
    this.recoilPitch = 0;
    this.reloadProgress = 0;
    this.reloadPhase = 'idle';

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

  _playMixerSlot(inst, slot, once = false) {
    if (!inst || !inst.mixer || !inst.actions[slot]) return false;
    const act = inst.actions[slot];
    if (inst.activeAction && inst.activeAction !== act) {
      inst.activeAction.stop();
    }
    act.loop = once ? THREE.LoopOnce : THREE.LoopRepeat;
    act.clampWhenFinished = false;
    act.reset().play();
    inst.activeAction = act;
    inst.currentSlot = slot;
    return true;
  }

  setMovementState(state) {
    this.movementState = state;
    if (state === 'run') this.moveSpeed = 1.65;
    else if (state === 'walk') this.moveSpeed = 1.0;
    else this.moveSpeed = 0;

    const inst = this.getCurrent();
    if (!inst || this.isReloading) return;
    if (state === 'jump' && inst.actions.jump) this._playMixerSlot(inst, 'jump', true);
    else if (inst.actions[state]) this._playMixerSlot(inst, state, false);
    else if (state === 'run' && inst.actions.walk) this._playMixerSlot(inst, 'walk', false);
    else if (inst.actions.idle && inst.currentSlot !== 'idle') this._playMixerSlot(inst, 'idle', false);
  }

  tryShoot(now) {
    const inst = this.getCurrent();
    if (!inst || this.isReloading) return false;
    if (now - this.lastShot < inst.cfg.fireRate) return false;
    if (inst.ammo <= 0) { this.reload(); return false; }
    this.lastShot = now;
    inst.ammo--;

    this.recoilOffset = 0.085;
    this.recoilPitch = inst.cfg.recoilPitch * 2.2;
    this.flashTimer = 0.055;

    const flash = inst.model && inst.model.userData ? inst.model.userData.flash : null;
    if (flash && flash.material) {
      flash.material.opacity = 0.95;
      flash.rotation.z = Math.random() * Math.PI * 2;
    }

    if (inst.actions.shoot && inst.mixer) {
      const shootAct = inst.actions.shoot;
      this._playMixerSlot(inst, 'shoot', true);
      const onFinish = (e) => {
        if (e.action === shootAct) {
          inst.mixer.removeEventListener('finished', onFinish);
          shootAct.stop();
          inst.activeAction = null;
          inst.currentSlot = 'idle';
          if (!this.isReloading && this.getCurrent() === inst && inst.actions.idle) {
            this._playMixerSlot(inst, 'idle', false);
          }
        }
      };
      inst.mixer.addEventListener('finished', onFinish);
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
    this.reloadPhase = 'out';

    if (inst.magProxy) inst.magProxy.visible = true;

    if (inst.actions.reload && inst.mixer) {
      this._playMixerSlot(inst, 'reload', true);
    }

    const dur = inst.cfg.reloadTime || 1.5;
    if (this.reloadTimer) clearTimeout(this.reloadTimer);
    this.reloadTimer = setTimeout(() => {
      inst.ammo = inst.maxAmmo;
      this.reloadTimer = null;
      this.isReloading = false;
      this.reloadProgress = 0;
      this.reloadPhase = 'idle';
      if (inst.magProxy) inst.magProxy.visible = false;
      if (inst.mixer && inst.actions.reload) inst.actions.reload.stop();
      if (inst.actions.idle && inst.mixer) this._playMixerSlot(inst, 'idle', false);
      if (window.__fpsUI) window.__fpsUI.updateAmmo(inst.ammo, inst.maxAmmo);
    }, dur * 1000);

    if (window.__fpsUI) window.__fpsUI.updateAmmo(inst.ammo, inst.maxAmmo);
  }

  setADS(active) {
    this.isADS = active;
    const inst = this.getCurrent();
    if (!inst || this.isReloading) return;
    if (active && inst.actions.grip) this._playMixerSlot(inst, 'grip', false);
    else if (!active && inst.actions.idle) this._playMixerSlot(inst, 'idle', false);
  }

  update(dt) {
    this._ensureCameraAttachment();
    const inst = this.getCurrent();
    if (!inst) return;

    const safeDt = Math.min(Math.max(dt || 0, 0), 0.05);
    if (inst.mixer) inst.mixer.update(safeDt);
    for (const em of inst.extraMixers) em.update(safeDt);

    this.recoilOffset = THREE.MathUtils.lerp(this.recoilOffset, 0, Math.min(1, safeDt * 18));
    this.recoilPitch = THREE.MathUtils.lerp(this.recoilPitch, 0, Math.min(1, safeDt * 16));

    let bobX = 0;
    let bobY = 0;
    if (this.moveSpeed > 0 && !this.isADS && !this.isReloading) {
      this.walkTime += safeDt * 9 * this.moveSpeed;
      bobX = Math.cos(this.walkTime * 0.5) * 0.012;
      bobY = Math.abs(Math.sin(this.walkTime)) * 0.012;
    }

    const targetPos = this.basePos.clone();
    if (this.isADS && !this.isReloading) {
      targetPos.x = 0.0;
      targetPos.y = -0.145;
      targetPos.z = -0.37;
    }
    if (this.isReloading) {
      targetPos.y -= 0.045;
    }
    targetPos.x += bobX;
    targetPos.y -= bobY;
    targetPos.z += this.recoilOffset;

    this.rigRoot.position.lerp(targetPos, Math.min(1, safeDt * 16));

    const magPivot = inst.model && inst.model.userData ? inst.model.userData.magPivot : null;
    const hasReloadClip = Boolean(inst.actions && inst.actions.reload);

    if (this.isReloading) {
      const dur = inst.cfg.reloadTime || 1.5;
      this.reloadProgress = Math.min(1, this.reloadProgress + safeDt / dur);
      const p = this.reloadProgress;
      this.reloadPhase = p < 0.5 ? 'out' : 'in';
      const dropCurve = p < 0.5 ? p * 2 : (1 - p) * 2;
      const arch = Math.sin(p * Math.PI);

      // GLB'de reload klibi yoksa veya kilitliyse her durumda görünür şarjör/eğim animasyonu çalıştır
      if (!hasReloadClip) {
        inst.pivot.rotation.x = this.baseRot.x - 0.52 * arch;
        inst.pivot.rotation.z = this.baseRot.z + 0.42 * arch;
      }
      inst.pivot.rotation.y = THREE.MathUtils.lerp(inst.pivot.rotation.y, this.baseRot.y, Math.min(1, safeDt * 18));

      if (magPivot) {
        magPivot.position.y = -0.01 - dropCurve * 0.18;
        magPivot.rotation.x = dropCurve * 0.4;
      }
      if (inst.magCandidate) {
        inst.magCandidate.position.y = -dropCurve * 0.14;
      }
      if (inst.magProxy) {
        inst.magProxy.visible = true;
        inst.magProxy.position.y = -0.04 - dropCurve * 0.16;
        inst.magProxy.position.z = -0.05 + arch * 0.03;
      }
    } else {
      const targetX = this.baseRot.x + this.recoilPitch;
      const targetY = this.baseRot.y;
      const targetZ = this.baseRot.z;
      inst.pivot.rotation.x = THREE.MathUtils.lerp(inst.pivot.rotation.x, targetX, Math.min(1, safeDt * 18));
      inst.pivot.rotation.y = THREE.MathUtils.lerp(inst.pivot.rotation.y, targetY, Math.min(1, safeDt * 18));
      inst.pivot.rotation.z = THREE.MathUtils.lerp(inst.pivot.rotation.z, targetZ, Math.min(1, safeDt * 18));

      if (magPivot) {
        magPivot.position.y = THREE.MathUtils.lerp(magPivot.position.y, -0.01, Math.min(1, safeDt * 16));
        magPivot.rotation.x = THREE.MathUtils.lerp(magPivot.rotation.x, 0, Math.min(1, safeDt * 16));
      }
      if (inst.magCandidate) {
        inst.magCandidate.position.y = THREE.MathUtils.lerp(inst.magCandidate.position.y, 0, Math.min(1, safeDt * 16));
      }
      if (inst.magProxy) {
        inst.magProxy.visible = false;
      }
    }

    const flash = inst.model && inst.model.userData ? inst.model.userData.flash : null;
    if (flash && flash.material) {
      if (this.flashTimer > 0) {
        this.flashTimer = Math.max(0, this.flashTimer - safeDt);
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
