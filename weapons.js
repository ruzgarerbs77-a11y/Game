// weapons.js — Sonsuz reload kapalı + yatay/ileri kilitli + debug'da yaw/pitch/roll döngüsü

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
    run:    ['run', 'akm_run', 'sprint', 'run_01'],
    jump:   ['jump', 'akm_jump', 'air', 'leap', 'fall']
  }
};

export const SLOT_NAMES = ['idle', 'shoot', 'reload', 'grip', 'walk', 'run', 'jump'];
export const EXTRA_PARTS = { akm: [], glock: [] };

const YAW_STEPS = [0, 90, 180, 270];
const PITCH_STEPS = [0, -90, 90];
const ROLL_STEPS = [0, -90, 90];
const STORAGE_KEY = 'fps_orient_v13';

function loadSavedOrient() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (e) {
    return {};
  }
}

function saveOrient(map) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch (e) {}
}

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
    normalFov: 80,
    recoilPitch: 0.06,
    recoilYaw: 0.015,
    recoilKick: 0.10,
    sound: 'glock',
    position: [0.24, -0.21, -0.48],
    yawDeg: 270,
    pitchDeg: 0,
    rollDeg: 0,
    scale: 1.35,
    zPush: 0.0
  },
  akm: {
    id: 'akm',
    enabled: true,
    displayName: 'AKM',
    modelFile: './akm_rig.glb',
    fallbackFiles: ['./Game/akm_rig.glb', './akm.glb'],
    magSize: 30,
    fireRate: 0.12,
    damage: 32,
    reloadTime: 2.05,
    adsFov: 56,
    normalFov: 80,
    recoilPitch: 0.08,
    recoilYaw: 0.022,
    recoilKick: 0.13,
    sound: 'akm',
    position: [0.27, -0.23, -0.54],
    yawDeg: 270,
    pitchDeg: 0,
    rollDeg: 0,
    scale: 1.35,
    zPush: 0.0
  }
};

const TARGET_LENGTH = 0.54;

function degToRad(deg) {
  return (deg * Math.PI) / 180;
}

function buildProceduralWeapon(id) {
  const group = new THREE.Group();
  const isAK = id === 'akm';
  const bodyMat = new THREE.MeshStandardMaterial({ color: isAK ? 0x2c3036 : 0x25282e, metalness: 0.7, roughness: 0.35 });
  const gripMat = new THREE.MeshStandardMaterial({ color: isAK ? 0x7c4520 : 0x3b4048, metalness: 0.2, roughness: 0.8 });

  const slide = new THREE.Mesh(new THREE.BoxGeometry(isAK ? 0.07 : 0.055, isAK ? 0.085 : 0.07, isAK ? 0.52 : 0.26), bodyMat);
  slide.position.set(0, 0.03, isAK ? -0.10 : -0.04);
  group.add(slide);

  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.15, 0.07), gripMat);
  grip.position.set(0, -0.065, 0.05);
  grip.rotation.x = 0.22;
  group.add(grip);

  const flash = new THREE.Mesh(
    new THREE.ConeGeometry(0.05, 0.14, 8),
    new THREE.MeshBasicMaterial({ color: 0xffbe3b, transparent: true, opacity: 0 })
  );
  flash.rotation.x = -Math.PI / 2;
  flash.position.set(0, 0.035, isAK ? -0.52 : -0.24);
  group.add(flash);
  group.userData.flash = flash;

  return group;
}

function buildMagProxy() {
  const g = new THREE.Group();
  const m = new THREE.Mesh(
    new THREE.BoxGeometry(0.038, 0.11, 0.05),
    new THREE.MeshStandardMaterial({ color: 0x1b1e23, metalness: 0.7, roughness: 0.35 })
  );
  m.position.set(0, -0.055, 0);
  g.add(m);
  g.visible = false;
  return g;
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
    this.savedOrient = loadSavedOrient();

    this.rigRoot = new THREE.Group();
    this.rigRoot.name = 'WeaponRigRoot';
    this._ensureCameraAttachment();

    this.basePos = new THREE.Vector3(0.24, -0.21, -0.48);
    this.recoilOffset = 0;
    this.recoilPitch = 0;
    this.flashTimer = 0;
    this.reloadProgress = 0;
    this.walkTime = 0;
    this.moveSpeed = 0;

    this.isReloading = false;
    this.reloadTimer = null;
    this.reloadLockUntil = 0;
    this.isADS = false;
    this.lastShot = 0;
    this.debugLog = [];

    this.pickups = [];
    this.pickupGroup = new THREE.Group();
    this.scene.add(this.pickupGroup);

    window.__fpsWeaponSystem = this;
    window.__fixYaw = () => this.cycleOrient();
    window.__yaw = (deg) => this.setYawDeg(deg);
    this._bindKeyK();
    this._bindDebugTap();
  }

  _bindKeyK() {
    if (this._keyKBound) return;
    this._keyKBound = true;
    window.addEventListener('keydown', (e) => {
      if (e.key === 'k' || e.key === 'K') this.cycleOrient();
    });
  }

  _bindDebugTap() {
    const dp = document.getElementById('debug-panel');
    if (!dp || dp.dataset.yawTapBound) return;
    dp.dataset.yawTapBound = '1';
    dp.style.pointerEvents = 'auto';
    dp.addEventListener('click', () => this.cycleOrient());
  }

  _getOrient(id = this.currentId) {
    const cfg = WEAPON_CONFIG[id] || {};
    const saved = this.savedOrient[id] || {};
    return {
      yaw: typeof saved.yaw === 'number' ? saved.yaw : (cfg.yawDeg ?? 270),
      pitch: typeof saved.pitch === 'number' ? saved.pitch : (cfg.pitchDeg ?? 0),
      roll: typeof saved.roll === 'number' ? saved.roll : (cfg.rollDeg ?? 0)
    };
  }

  _syncDebugPanel() {
    const dp = document.getElementById('debug-panel');
    if (!dp) return;
    dp.classList.remove('hidden');
    const curId = this.currentId || 'glock';
    const o = this._getOrient(curId);
    const lines = this.debugLog.slice(-2);
    lines.push(`[DOKUN] ${curId} y=${o.yaw} p=${o.pitch} r=${o.roll}`);
    dp.textContent = lines.join('\n');
  }

  _ensureCameraAttachment() {
    if (this.camera && !this.camera.children.includes(this.rigRoot)) {
      this.camera.add(this.rigRoot);
    }
  }

  getYawDeg(id = this.currentId) {
    return this._getOrient(id).yaw;
  }

  _applyOrientToInstance(inst, id = inst?.id) {
    if (!inst) return;
    const o = this._getOrient(id);
    inst.orientGroup.rotation.set(degToRad(o.pitch), degToRad(o.yaw), degToRad(o.roll), 'YXZ');
  }

  setYawDeg(deg, id = this.currentId) {
    if (!id || !this.weapons[id]) return 270;
    const norm = ((deg % 360) + 360) % 360;
    const cur = this._getOrient(id);
    this.savedOrient[id] = { yaw: norm, pitch: cur.pitch, roll: cur.roll };
    saveOrient(this.savedOrient);
    this._applyOrientToInstance(this.weapons[id], id);
    this._syncDebugPanel();
    return norm;
  }

  cycleOrient(id = this.currentId) {
    if (!id || !this.weapons[id]) return 270;
    const cur = this._getOrient(id);
    const yIdx = YAW_STEPS.indexOf(cur.yaw);
    let nextYaw = YAW_STEPS[(yIdx + 1) % YAW_STEPS.length];
    let nextPitch = cur.pitch;
    let nextRoll = cur.roll;

    if (yIdx === YAW_STEPS.length - 1) {
      nextYaw = YAW_STEPS[0];
      const pIdx = PITCH_STEPS.indexOf(cur.pitch);
      if (pIdx === PITCH_STEPS.length - 1) {
        nextPitch = PITCH_STEPS[0];
        const rIdx = ROLL_STEPS.indexOf(cur.roll);
        nextRoll = ROLL_STEPS[(rIdx + 1) % ROLL_STEPS.length];
      } else {
        nextPitch = PITCH_STEPS[pIdx + 1];
      }
    }

    this.savedOrient[id] = { yaw: nextYaw, pitch: nextPitch, roll: nextRoll };
    saveOrient(this.savedOrient);
    this._applyOrientToInstance(this.weapons[id], id);
    this.debugLog.push(`[${id}] y=${nextYaw} p=${nextPitch} r=${nextRoll}`);
    this._syncDebugPanel();
    return nextYaw;
  }

  async loadAll() {
    this._ensureCameraAttachment();
    for (const id of Object.keys(WEAPON_CONFIG)) {
      if (WEAPON_CONFIG[id].enabled === false) continue;
      await this._loadWeapon(id);
    }
    this._bindDebugTap();
    this._syncDebugPanel();
  }

  async _tryLoadGLTF(files) {
    for (const f of files) {
      if (!f) continue;
      try {
        const gltf = await this.loader.loadAsync(encodeURI(f));
        if (gltf && gltf.scene) return { gltf, file: f };
      } catch (e) {}
    }
    return null;
  }

  async _loadWeapon(id) {
    const cfg = WEAPON_CONFIG[id];
    const inst = this.weapons[id] || {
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
      orientGroup: new THREE.Group(),
      pivot: new THREE.Group(),
      model: null,
      magProxy: null
    };

    inst.root.clear();
    inst.orientGroup.clear();
    inst.pivot.clear();

    inst.orientGroup.add(inst.pivot);
    inst.root.add(inst.orientGroup);
    this.weapons[id] = inst;

    const loaded = await this._tryLoadGLTF([cfg.modelFile, ...(cfg.fallbackFiles || [])]);
    this._applyOrientToInstance(inst, id);

    if (loaded) {
      const { gltf, file } = loaded;
      inst.gltf = gltf;
      const model = gltf.scene;

      model.traverse(o => {
        if (o.isMesh || o.isSkinnedMesh) {
          o.frustumCulled = false;
          o.castShadow = false;
          o.receiveShadow = false;
          o.visible = true;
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
      model.position.set(-center.x * scale * 0.2, -center.y * scale * 0.15, -center.z * scale * 0.2);

      inst.pivot.add(model);
      inst.model = model;
      inst.mixer = new THREE.AnimationMixer(model);
      this._mapAnimations(inst, gltf.animations, id);
      const o = this._getOrient(id);
      this.debugLog.push(`[${id}] ${file} | y=${o.yaw} p=${o.pitch} r=${o.roll}`);
    } else {
      const model = buildProceduralWeapon(id);
      inst.pivot.add(model);
      inst.model = model;
      const o = this._getOrient(id);
      this.debugLog.push(`[${id}] proc | y=${o.yaw} p=${o.pitch} r=${o.roll}`);
    }

    const magProxy = buildMagProxy();
    magProxy.position.set(0, -0.04, -0.04);
    inst.pivot.add(magProxy);
    inst.magProxy = magProxy;

    if (!this.rigRoot.children.includes(inst.root)) {
      this.rigRoot.add(inst.root);
    }
    inst.root.visible = this.currentId === id;
  }

  _mapAnimations(inst, animations, weaponId) {
    const aliases = ANIM_ALIASES[weaponId] || ANIM_ALIASES.glock;
    const lower = animations.map(c => ({ orig: c, low: c.name.toLowerCase() }));

    for (const slot of SLOT_NAMES) {
      const cands = aliases[slot] || [slot];
      let found = null;
      for (const c of cands) {
        const m = lower.find(x => x.low === c || x.low.includes(c));
        if (m) { found = m.orig; break; }
      }
      if (found) {
        const action = inst.mixer.clipAction(found);
        action.enabled = true;
        action.clampWhenFinished = false;
        action.loop = (slot === 'shoot' || slot === 'jump' || slot === 'reload') ? THREE.LoopOnce : THREE.LoopRepeat;
        inst.actions[slot] = action;
      }
    }
    if (inst.actions.idle) inst.actions.idle.play();
  }

  equip(id) {
    this._ensureCameraAttachment();
    if (!this.weapons[id] && WEAPON_CONFIG[id]) this._loadWeapon(id);
    if (!this.weapons[id]) return;

    for (const k of Object.keys(this.weapons)) this.weapons[k].root.visible = false;
    this.currentId = id;
    const inst = this.weapons[id];
    inst.root.visible = true;

    const cfg = inst.cfg;
    const p = cfg.position || [0.24, -0.21, -0.48];
    this.basePos.set(p[0], p[1], p[2]);
    this.rigRoot.position.copy(this.basePos);
    this.rigRoot.rotation.set(0, 0, 0);
    this._applyOrientToInstance(inst, id);
    inst.pivot.rotation.set(0, 0, 0);

    this.isReloading = false;
    this.reloadProgress = 0;
    this.reloadLockUntil = 0;
    if (this.reloadTimer) { clearTimeout(this.reloadTimer); this.reloadTimer = null; }

    if (this.camera && cfg.normalFov) {
      this.camera.fov = this.isADS ? (cfg.adsFov || 60) : cfg.normalFov;
      this.camera.updateProjectionMatrix();
    }

    window.__currentWeapon = id;
    if (window.__fpsUI) {
      window.__fpsUI.updateWeaponName(cfg.displayName);
      window.__fpsUI.updateAmmo(inst.ammo, inst.maxAmmo);
    }
    this._syncDebugPanel();
  }

  getCurrent() {
    return this.currentId ? this.weapons[this.currentId] : null;
  }

  setMovementState(state) {
    if (state === 'run') this.moveSpeed = 1.65;
    else if (state === 'walk') this.moveSpeed = 1.0;
    else this.moveSpeed = 0;
  }

  tryShoot(now) {
    const inst = this.getCurrent();
    if (!inst) return false;
    if (this.isReloading || now < this.reloadLockUntil) return false;
    if (now - this.lastShot < inst.cfg.fireRate) return false;
    if (inst.ammo <= 0) return false;

    this.lastShot = now;
    inst.ammo--;

    this.recoilOffset = inst.cfg.recoilKick || 0.10;
    this.recoilPitch = inst.cfg.recoilPitch * 2.0;
    this.flashTimer = 0.06;

    if (inst.magProxy) inst.magProxy.visible = false;

    const flash = inst.model && inst.model.userData ? inst.model.userData.flash : null;
    if (flash && flash.material) {
      flash.material.opacity = 0.95;
      flash.rotation.z = Math.random() * Math.PI * 2;
    }

    if (inst.actions.shoot && inst.mixer) {
      inst.actions.shoot.reset();
      inst.actions.shoot.setEffectiveWeight(1.0);
      inst.actions.shoot.play();
    }

    if (this.audio) {
      if (inst.cfg.sound === 'glock' && this.audio.playGlock) this.audio.playGlock();
      else if (this.audio.playAKM) this.audio.playAKM();
    }
    return true;
  }

  reload() {
    const inst = this.getCurrent();
    const now = performance.now() * 0.001;
    if (!inst || this.isReloading || now < this.reloadLockUntil) return;

    this.isReloading = true;
    this.reloadProgress = 0;
    const dur = inst.cfg.reloadTime || 1.5;
    this.reloadLockUntil = now + dur + 1.2;

    if (inst.magProxy) inst.magProxy.visible = true;
    if (inst.actions.reload && inst.mixer) {
      inst.actions.reload.reset();
      inst.actions.reload.play();
    }

    if (this.reloadTimer) clearTimeout(this.reloadTimer);
    this.reloadTimer = setTimeout(() => {
      inst.ammo = inst.maxAmmo;
      this.reloadTimer = null;
      this.isReloading = false;
      this.reloadProgress = 0;
      if (inst.magProxy) inst.magProxy.visible = false;
      if (window.__fpsUI) window.__fpsUI.updateAmmo(inst.ammo, inst.maxAmmo);
    }, dur * 1000);

    if (window.__fpsUI) window.__fpsUI.updateAmmo(inst.ammo, inst.maxAmmo);
  }

  setADS(active) {
    this.isADS = active;
  }

  update(dt) {
    this._ensureCameraAttachment();
    const inst = this.getCurrent();
    if (!inst) return;

    const safeDt = Math.min(Math.max(dt || 0, 0), 0.05);
    if (inst.mixer) inst.mixer.update(safeDt);

    this.recoilOffset = THREE.MathUtils.lerp(this.recoilOffset, 0, Math.min(1, safeDt * 14));
    this.recoilPitch = THREE.MathUtils.lerp(this.recoilPitch, 0, Math.min(1, safeDt * 14));

    let bobX = 0, bobY = 0;
    if (this.moveSpeed > 0 && !this.isADS && !this.isReloading) {
      this.walkTime += safeDt * 9 * this.moveSpeed;
      bobX = Math.cos(this.walkTime * 0.5) * 0.012;
      bobY = Math.abs(Math.sin(this.walkTime)) * 0.012;
    }

    const targetPos = this.basePos.clone();
    if (this.isADS && !this.isReloading) targetPos.set(0.0, -0.14, -0.38);
    if (this.isReloading) targetPos.y -= 0.04;
    targetPos.x += bobX;
    targetPos.y -= bobY;
    targetPos.z += this.recoilOffset;
    this.rigRoot.position.lerp(targetPos, Math.min(1, safeDt * 16));

    if (this.isReloading) {
      const dur = inst.cfg.reloadTime || 1.5;
      this.reloadProgress = Math.min(1, this.reloadProgress + safeDt / dur);
      const p = this.reloadProgress;
      const arch = Math.sin(p * Math.PI);
      const drop = p < 0.5 ? p * 2 : (1 - p) * 2;
      inst.pivot.rotation.x = -0.45 * arch;
      inst.pivot.rotation.z = 0.35 * arch;
      if (inst.magProxy) {
        inst.magProxy.visible = true;
        inst.magProxy.position.y = -0.04 - drop * 0.16;
      }
    } else {
      inst.pivot.rotation.x = THREE.MathUtils.lerp(inst.pivot.rotation.x, this.recoilPitch, Math.min(1, safeDt * 18));
      inst.pivot.rotation.z = THREE.MathUtils.lerp(inst.pivot.rotation.z, 0, Math.min(1, safeDt * 18));
      if (inst.magProxy) inst.magProxy.visible = false;
    }

    this._applyOrientToInstance(inst, inst.id);

    const flash = inst.model && inst.model.userData ? inst.model.userData.flash : null;
    if (flash && flash.material) {
      if (this.flashTimer > 0) {
        this.flashTimer = Math.max(0, this.flashTimer - safeDt);
        flash.material.opacity = (this.flashTimer / 0.06) * 0.95;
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
