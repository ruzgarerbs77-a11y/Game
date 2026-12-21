// weapons.js — Tam düzenlenmiş sürüm (Ses hatası yok, silah havaya bakmaz, telefon gömülü)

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

const DEG_STEPS = [0, 90, 180, 270];
const STORAGE_KEY = 'fps_yaw_deg_v12';

function loadSavedYaw() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch (e) { return {}; }
}
function saveYaw(map) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(map)); } catch (e) {}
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
    normalFov: 75,
    recoilPitch: 0.075,
    recoilYaw: 0.02,
    recoilKick: 0.15,
    sound: 'glock',
    position: [0.22, -0.20, -0.48],
    yawDeg: 0,
    rigFix: { x: 0, y: 0, z: 0 }, // ✅ Model rotasyonu main.js'de sabitleniyor
    modelRot: { x: -Math.PI / 2, y: 0, z: 0 }, // ✅ Silahı yatay hale getirir
    scale: 0.60,
    zPush: 0.0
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
    recoilYaw: 0.028,
    recoilKick: 0.19,
    sound: 'akm',
    position: [0.24, -0.21, -0.50],
    yawDeg: 0,
    rigFix: { x: 0, y: 0, z: 0 },
    modelRot: { x: -Math.PI / 2, y: 0, z: 0 },
    scale: 0.68,
    zPush: 0.0
  }
};

const TARGET_LENGTH = 0.54;
function degToRad(deg) { return (deg * Math.PI) / 180; }

// ============================================================
// GÜVENLİ SES ÜRETİCİ (Web Audio API)
// ============================================================
class SafeAudio {
  constructor() {
    this.ctx = null;
    this.ready = false;
  }
  _ensure() {
    if (this.ready) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        this.ctx = new AC();
        this.ready = true;
      }
    } catch (e) {}
  }
  _playBurst(freq, dur, gainVal = 0.15) {
    this._ensure();
    if (!this.ctx) return;
    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.3, t + dur);
      gain.gain.setValueAtTime(gainVal, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + dur);
    } catch (e) {}
  }
  playGlock() { this._playBurst(420, 0.08, 0.12); }
  playAKM()   { this._playBurst(260, 0.14, 0.18); }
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

// ============================================================
// GÖMÜLÜ TELEFON UI
// ============================================================
function createPhoneUI(npcSystem) {
  const phone = document.createElement('div');
  phone.id = 'phone-ui';
  phone.style.cssText = `
    position: fixed; inset: 0; display: none; align-items: center; justify-content: center;
    background: rgba(0,0,0,0.6); z-index: 99999;
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  `;
  phone.innerHTML = `
    <div style="width:300px;height:560px;background:#111;border-radius:36px;border:3px solid #333;padding:14px;box-sizing:border-box;display:flex;flex-direction:column;box-shadow:0 20px 60px rgba(0,0,0,0.9);">
      <div style="background:#000;border-radius:24px 24px 8px 8px;flex:1;display:flex;flex-direction:column;overflow:hidden;border:1px solid #222;">
        <div style="height:32px;display:flex;align-items:center;justify-content:space-between;padding:0 12px;color:#fff;font-size:12px;background:#1a1a1a;flex-shrink:0;">
          <span>${new Date().getHours().toString().padStart(2,'0')}:${new Date().getMinutes().toString().padStart(2,'0')}</span>
          <span style="opacity:0.6;">📶 🔋</span>
        </div>
        <div style="background:#0a0a0a;padding:14px 16px 8px;color:#fff;flex-shrink:0;">
          <div style="font-size:11px;color:#ff4444;font-weight:600;letter-spacing:1px;">FPS ARENA</div>
          <div style="font-size:20px;font-weight:700;margin-top:2px;">NPC Çağır</div>
        </div>
        <div style="flex:1;overflow-y:auto;padding:12px 16px;background:#0a0a0a;color:#fff;">
          <div style="font-size:12px;color:#888;margin-bottom:10px;">Kaç NPC gelsin? (Maks. 20)</div>
          <div style="display:flex;align-items:center;justify-content:center;gap:18px;margin:12px 0 18px;">
            <button id="phone-minus" style="width:42px;height:42px;border-radius:50%;background:#222;color:#fff;border:none;font-size:22px;cursor:pointer;">−</button>
            <div id="phone-count-value" style="font-size:36px;font-weight:700;min-width:60px;text-align:center;color:#4caf50;">1</div>
            <button id="phone-plus" style="width:42px;height:42px;border-radius:50%;background:#222;color:#fff;border:none;font-size:22px;cursor:pointer;">+</button>
          </div>
          <button id="phone-spawn" style="width:100%;padding:14px;background:#ff4444;color:#fff;border:none;border-radius:14px;font-size:15px;font-weight:700;cursor:pointer;margin-bottom:10px;">🚨 NPC ÇAĞIR</button>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
            <button id="phone-clear" style="padding:10px;background:#222;color:#aaa;border:none;border-radius:10px;font-size:12px;cursor:pointer;">🧹 Temizle</button>
            <button id="phone-auto" style="padding:10px;background:#222;color:#aaa;border:none;border-radius:10px;font-size:12px;cursor:pointer;">⏸ Oto: Açık</button>
          </div>
          <div id="phone-alive" style="margin-top:16px;padding:10px;background:#1a1a1a;border-radius:10px;font-size:12px;color:#aaa;text-align:center;">Yaşayan NPC: 0</div>
        </div>
        <div style="height:36px;background:#1a1a1a;display:flex;align-items:center;justify-content:center;flex-shrink:0;">
          <button id="phone-close" style="background:none;border:none;color:#ff4444;font-size:13px;font-weight:600;cursor:pointer;padding:6px 20px;">✕ KAPAT</button>
        </div>
      </div>
    </div>
  `;
  document.body.appendChild(phone);

  let count = 1;
  const countEl = phone.querySelector('#phone-count-value');
  const aliveEl = phone.querySelector('#phone-alive');
  const updateCount = (n) => { count = Math.max(1, Math.min(20, n)); countEl.textContent = count; };
  const updateAlive = () => {
    if (!npcSystem) return;
    const alive = npcSystem.npcs.filter(n => !n.dead).length;
    aliveEl.textContent = `Yaşayan NPC: ${alive}`;
  };

  phone.querySelector('#phone-minus').onclick = () => updateCount(count - 1);
  phone.querySelector('#phone-plus').onclick = () => updateCount(count + 1);
  phone.querySelector('#phone-spawn').onclick = () => {
    if (npcSystem && window.__playerPos) {
      if (npcSystem.spawnCount) npcSystem.spawnCount(count, window.__playerPos);
      else if (npcSystem.spawnWave) npcSystem.spawnWave(window.__playerPos, count);
      updateAlive();
    }
  };
  phone.querySelector('#phone-clear').onclick = () => {
    if (npcSystem) {
      for (const npc of [...npcSystem.npcs]) npcSystem.scene.remove(npc.object);
      npcSystem.npcs.length = 0;
      updateAlive();
    }
  };
  phone.querySelector('#phone-auto').onclick = (e) => {
    if (!npcSystem) return;
    npcSystem.autoSpawn = !npcSystem.autoSpawn;
    e.target.textContent = `⏸ Oto: ${npcSystem.autoSpawn ? 'Açık' : 'Kapalı'}`;
  };
  phone.querySelector('#phone-close').onclick = () => { phone.style.display = 'none'; };
  phone.addEventListener('click', (e) => { if (e.target === phone) phone.style.display = 'none'; });

  return {
    open: () => { phone.style.display = 'flex'; updateAlive(); },
    close: () => { phone.style.display = 'none'; },
    toggle: () => {
      if (phone.style.display === 'flex') phone.style.display = 'none';
      else { phone.style.display = 'flex'; updateAlive(); }
    },
    isOpen: () => phone.style.display === 'flex'
  };
}

// ============================================================
// WEAPON SYSTEM
// ============================================================
export class WeaponSystem {
  constructor(scene, camera, audio, collision) {
    this.scene = scene;
    this.camera = camera;
    // ✅ AudioSystem hatasını çözen kısım
    this.audio = (audio && typeof audio.playGlock === 'function') ? audio : new SafeAudio();
    this.collision = collision;
    this.loader = new GLTFLoader();

    this.weapons = {};
    this.currentId = null;
    this.savedYaw = loadSavedYaw();

    this.rigRoot = new THREE.Group();
    this.rigRoot.name = 'WeaponRigRoot';
    this._ensureCameraAttachment();

    this.basePos = new THREE.Vector3(0.22, -0.20, -0.48);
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

    this.phoneUI = null;

    window.__fpsWeaponSystem = this;
    window.__fixYaw = () => this.cycleYaw();
    window.__yaw = (deg) => this.setYawDeg(deg);

    this._bindKeyK();
    this._bindDebugTap();

    setTimeout(() => this._bindBagButton(), 800);
    setTimeout(() => this._bindBagButton(), 2000);
  }

  setNPCSystem(npcSystem) {
    this.npcSystem = npcSystem;
    this.phoneUI = createPhoneUI(npcSystem);
    window.__phoneUI = this.phoneUI;
    this._bindBagButton();
  }

  _bindKeyK() {
    if (this._keyKBound) return;
    this._keyKBound = true;
    window.addEventListener('keydown', (e) => {
      if (e.key === 'k' || e.key === 'K') this.cycleYaw();
    });
  }

  _bindDebugTap() {
    const dp = document.getElementById('debug-panel');
    if (!dp || dp.dataset.yawTapBound) return;
    dp.dataset.yawTapBound = '1';
    dp.style.pointerEvents = 'auto';
    dp.addEventListener('click', () => this.cycleYaw());
  }

  _bindBagButton() {
    if (!this.phoneUI) return;
    document.querySelectorAll('button, div, span').forEach(el => {
      if (el.dataset && el.dataset.bagBound) return;
      const txt = (el.textContent || '').trim().toUpperCase();
      if (txt === 'ÇANTA' || txt === 'CANTA' || txt === 'ENVANTER') {
        el.dataset.bagBound = '1';
        el.style.pointerEvents = 'auto';
        el.style.cursor = 'pointer';
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          this.phoneUI.toggle();
        });
        el.addEventListener('touchstart', (e) => {
          e.stopPropagation();
          e.preventDefault();
          this.phoneUI.toggle();
        }, { passive: false });
      }
    });
  }

  _syncDebugPanel() {
    const dp = document.getElementById('debug-panel');
    if (!dp) return;
    dp.classList.remove('hidden');
    const curId = this.currentId || 'glock';
    const curYaw = this.getYawDeg(curId);
    const lines = this.debugLog.slice(-2);
    lines.push(`[K] ${curId} yaw=${curYaw}`);
    dp.textContent = lines.join('\n');
  }

  _ensureCameraAttachment() {
    if (this.camera && !this.camera.children.includes(this.rigRoot)) {
      this.camera.add(this.rigRoot);
    }
  }

  getYawDeg(id = this.currentId) {
    if (!id) return 0;
    if (typeof this.savedYaw[id] === 'number') return this.savedYaw[id];
    return WEAPON_CONFIG[id]?.yawDeg ?? 0;
  }

  _forceYawOnInstance(inst, deg) {
    if (!inst) return;
    const cfg = inst.cfg || WEAPON_CONFIG[inst.id] || {};
    const fix = cfg.rigFix || { x: 0, y: 0, z: 0 };
    const euler = new THREE.Euler(
      degToRad(fix.x),
      degToRad(deg + fix.y),
      degToRad(fix.z),
      'XYZ'
    );
    inst.orientGroup.rotation.copy(euler);
    inst.orientGroup.quaternion.setFromEuler(euler);

    // ✅ Model rotasyonunu her seferinde sabitle (yukarı bakmayı engeller)
    if (inst.model && cfg.modelRot) {
      inst.model.rotation.set(cfg.modelRot.x, cfg.modelRot.y, cfg.modelRot.z);
    }
  }

  setYawDeg(deg, id = this.currentId) {
    if (!id || !this.weapons[id]) return 0;
    const norm = ((deg % 360) + 360) % 360;
    this.savedYaw[id] = norm;
    saveYaw(this.savedYaw);
    const inst = this.weapons[id];
    this._forceYawOnInstance(inst, norm);
    this.debugLog.push(`[${id}] yaw=${norm}`);
    this._syncDebugPanel();
    return norm;
  }

  cycleYaw(id = this.currentId) {
    const cur = this.getYawDeg(id);
    const idx = DEG_STEPS.indexOf(cur);
    const next = DEG_STEPS[(idx + 1) % DEG_STEPS.length];
    return this.setYawDeg(next, id);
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
      id, cfg, gltf: null, mixer: null, actions: {}, activeAction: null,
      currentSlot: 'idle', ammo: cfg.magSize, maxAmmo: cfg.magSize,
      root: new THREE.Group(), orientGroup: new THREE.Group(),
      pivot: new THREE.Group(), model: null, magProxy: null
    };

    inst.root.clear();
    inst.orientGroup.clear();
    inst.pivot.clear();
    inst.orientGroup.add(inst.pivot);
    inst.root.add(inst.orientGroup);
    this.weapons[id] = inst;

    const loaded = await this._tryLoadGLTF([cfg.modelFile, ...(cfg.fallbackFiles || [])]);
    this._forceYawOnInstance(inst, this.getYawDeg(id));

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

      // ✅ Modelin kendi rotasyonunu hemen uygula
      if (cfg.modelRot) {
        model.rotation.set(cfg.modelRot.x, cfg.modelRot.y, cfg.modelRot.z);
      }

      inst.pivot.add(model);
      inst.model = model;
      inst.mixer = new THREE.AnimationMixer(model);
      this._mapAnimations(inst, gltf.animations, id);
      this.debugLog.push(`[${id}] ${file} | yaw=${this.getYawDeg(id)}`);
    } else {
      const model = buildProceduralWeapon(id);
      inst.pivot.add(model);
      inst.model = model;
      this.debugLog.push(`[${id}] procedural | yaw=${this.getYawDeg(id)}`);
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
        action.loop = (slot === 'shoot' || slot === 'jump') ? THREE.LoopOnce : THREE.LoopRepeat;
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
    const p = cfg.position || [0.22, -0.20, -0.48];
    this.basePos.set(p[0], p[1], p[2]);
    this.rigRoot.position.copy(this.basePos);
    this.rigRoot.rotation.set(0, 0, 0);
    this._forceYawOnInstance(inst, this.getYawDeg(id));
    inst.pivot.rotation.set(0, 0, 0);

    this.isReloading = false;
    this.reloadProgress = 0;
    if (this.reloadTimer) { clearTimeout(this.reloadTimer); this.reloadTimer = null; }

    window.__currentWeapon = id;
    if (window.__fpsUI) {
      window.__fpsUI.updateWeaponName(cfg.displayName);
      window.__fpsUI.updateAmmo(inst.ammo, inst.maxAmmo);
    }
    this._syncDebugPanel();
  }

  getCurrent() { return this.currentId ? this.weapons[this.currentId] : null; }

  setMovementState(state) {
    if (state === 'run') this.moveSpeed = 1.65;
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

    this.recoilOffset = inst.cfg.recoilKick || 0.15;
    this.recoilPitch = inst.cfg.recoilPitch * 2.5;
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

    // ✅ Ses güvenli çağrı
    try {
      if (inst.cfg.sound === 'glock' && this.audio.playGlock) this.audio.playGlock();
      else if (inst.cfg.sound === 'akm' && this.audio.playAKM) this.audio.playAKM();
    } catch (e) {}

    return true;
  }

  reload() {
    const inst = this.getCurrent();
    if (!inst || this.isReloading || inst.ammo >= inst.maxAmmo) return;
    this.isReloading = true;
    this.reloadProgress = 0;
    if (inst.magProxy) inst.magProxy.visible = true;
    if (inst.actions.reload && inst.mixer) inst.actions.reload.reset().play();

    const dur = inst.cfg.reloadTime || 1.5;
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

  setADS(active) { this.isADS = active; }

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
    if (this.isADS && !this.isReloading) targetPos.set(0.0, -0.14, -0.36);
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

    this._forceYawOnInstance(inst, this.getYawDeg(inst.id));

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
