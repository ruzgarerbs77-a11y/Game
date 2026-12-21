// weapons.js — FPS silah sistemi (idle/shoot ayrımı, karşıya bakış, AKM aktif)

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const ANIM_ALIASES = {
  glock: {
    idle:   ['idle', 'glock_idle', 'rifle_idle', 'gun_idle', 'arm_idle', 'rest', 'pose', 'stand'],
    shoot:  ['shoot', 'fire', 'glock_shoot', 'glock_fire', 'gun_shoot', 'attack', 'shot', 'trigger'],
    reload: ['reload', 'glock_reload', 'gun_reload', 'reload_01', 'mag'],
    grip:   ['grip', 'ads', 'aim', 'glock_aim', 'ironsight'],
    walk:   ['walk', 'glock_walk', 'walk_01'],
    run:    ['run', 'glock_run', 'sprint', 'run_01'],
    jump:   ['jump', 'glock_jump', 'air', 'leap']
  },
  akm: {
    idle:   ['idle', 'akm_idle', 'ak_idle', 'ak47_idle', 'rifle_idle', 'rest', 'pose', 'stand'],
    shoot:  ['shoot', 'fire', 'akm_shoot', 'ak_fire', 'ak47_shoot', 'rifle_shoot', 'attack'],
    reload: ['reload', 'akm_reload', 'ak_reload', 'ak47_reload', 'rifle_reload'],
    grip:   ['grip', 'ads', 'aim', 'akm_aim', 'ak47_aim'],
    walk:   ['walk', 'akm_walk', 'ak_walk', 'walk_01'],
    run:    ['run', 'akm_run', 'ak_run', 'sprint', 'run_01'],
    jump:   ['jump', 'akm_jump', 'ak_jump', 'air', 'leap']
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
    modelFile: './Rigged Glock 19 by PuKkBuMXDD - gDhOo5jkNX.glb',
    magSize: 12,
    fireRate: 0.16,
    damage: 25,
    reloadTime: 1.4,
    adsFov: 55,
    normalFov: 75,
    recoilPitch: 0.025,
    recoilYaw: 0.012,
    sound: 'glock',

    position: [0.34, -0.25, -0.58],
    rotation: [0, Math.PI, 0],
    scale: 0.78,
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
    reloadTime: 2.1,
    adsFov: 50,
    normalFov: 75,
    recoilPitch: 0.045,
    recoilYaw: 0.02,
    sound: 'akm',

    position: [0.36, -0.27, -0.60],
    rotation: [0, Math.PI, 0],
    scale: 0.85,
    zPush: 0.0
  }
};

const TARGET_LENGTH = 0.44;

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

    this.basePos = new THREE.Vector3(0.34, -0.25, -0.58);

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
        this.debugLog.push(`[${id}] devre dışı (enabled: false)`);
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
          if (o.name && seenMeshNames.has(o.name)) {
            o.visible = false;
            this.debugLog.push(`[${id}] duplicate gizlendi: ${o.name}`);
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
      scale = Math.max(0.0005, Math.min(scale, 500));
      scale *= (cfg.scale || 1.0);

      model.scale.setScalar(scale);
      model.position.set(0, 0, 0);
      model.rotation.set(0, 0, 0);

      inst.pivot.add(model);
      const rot = cfg.rotation || [0, Math.PI, 0];
      inst.pivot.rotation.set(rot[0], rot[1], rot[2]);
      inst.pivot.position.set(0, 0, cfg.zPush || 0);

      inst.root.add(inst.pivot);
      inst.model = model;

      inst.mixer = new THREE.AnimationMixer(model);

      const clipNames = gltf.animations.map(c => c.name);
      this.debugLog.push(`[${id}] clips: ${clipNames.join(', ') || '(yok)'}`);
      this.debugLog.push(`[${id}] boyut: ${size.x.toFixed(2)}x${size.y.toFixed(2)}x${size.z.toFixed(2)} -> scale=${scale.toFixed(4)}`);

      this._mapAnimations(inst, gltf.animations, cfg.id);
      await this._loadExtraParts(inst);
    } catch (e) {
      console.warn(`[weapons] ${cfg.modelFile} yüklenemedi (${e.message})`);
      const geo = new THREE.BoxGeometry(0.06, 0.12, 0.35);
      const mat = new THREE.MeshStandardMaterial({ color: id === 'akm' ? 0x5c3a1a : 0x333333 });
      const mesh = new THREE.Mesh(geo, mat);
      inst.pivot.add(mesh);
      inst.root.add(inst.pivot);
      inst.model = mesh;
      this.debugLog.push(`[${id}] FALLBACK geometri`);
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
        action.clampWhenFinished = true;
        action.loop = (slot === 'shoot' || slot === 'jump') ? THREE.LoopOnce : THREE.LoopRepeat;
        inst.actions[slot] = action;
      } else {
        this.debugLog.push(`[${weaponId}] '${slot}' clip yok`);
      }
    }

    if (inst.actions.idle) {
      inst.actions.idle.play();
      inst.activeAction = inst.actions.idle;
      inst.currentSlot = 'idle';
    } else if (inst.actions.shoot) {
      // Shoot klibini bekleme pozu olarak ilk karede kilitle (sürekli ateş animasyonunu önler)
      const poseAction = inst.mixer.clipAction(inst.actions.shoot.getClip());
      poseAction.enabled = true;
      poseAction.loop = THREE.LoopOnce;
      poseAction.clampWhenFinished = true;
      poseAction.paused = true;
      poseAction.time = 0.001;
      poseAction.play();
      inst.actions.idle = poseAction;
      inst.activeAction = poseAction;
      inst.currentSlot = 'idle';
      inst.mixer.update(0.001);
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
      } catch (e) {
        this.debugLog.push(`[${inst.id}] ekstra parça yok: ${part.file}`);
      }
    }
  }

  equip(id) {
    if (!this.weapons[id] && WEAPON_CONFIG[id]) {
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
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.12, 0.45),
        new THREE.MeshStandardMaterial({ color: id === 'akm' ? 0x5c3a1a : 0x333333 })
      );
      inst.pivot.add(mesh);
      inst.root.add(inst.pivot);
      inst.model = mesh;
      this.rigRoot.add(inst.root);
      this.weapons[id] = inst;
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
    const p = cfg.position || [0.34, -0.25, -0.58];
    this.basePos.set(p[0], p[1], p[2]);
    this.rigRoot.position.copy(this.basePos);
    this.rigRoot.rotation.set(0, 0, 0);

    if (this.reloadTimer) {
      clearTimeout(this.reloadTimer);
      this.reloadTimer = null;
    }
    this.isReloading = false;
    this._playSlot('idle');

    window.__currentWeapon = id;
    if (window.__fpsUI) {
      window.__fpsUI.updateWeaponName(cfg.displayName);
      window.__fpsUI.updateAmmo(inst.ammo, inst.maxAmmo);
    }
  }

  getCurrent() {
    return this.currentId ? this.weapons[this.currentId] : null;
  }

  _playSlot(slot, fade = 0.12) {
    const inst = this.getCurrent();
    if (!inst) return;
    const act = inst.actions[slot] || inst.actions.idle;
    if (!act) return;
    if (inst.activeAction && inst.activeAction !== act) inst.activeAction.fadeOut(fade);
    act.paused = false;
    act.reset();
    act.fadeIn(fade);
    act.play();
    inst.activeAction = act;
    inst.currentSlot = slot;
  }

  _crossFadeTo(slot, fade = 0.08) {
    const inst = this.getCurrent();
    if (!inst) return;
    const act = inst.actions[slot] || inst.actions.idle;
    if (!act) return;
    if (inst.currentSlot === slot && slot !== 'shoot' && slot !== 'jump') return;
    if (inst.activeAction && inst.activeAction !== act) inst.activeAction.fadeOut(fade);
    act.paused = false;
    act.reset();
    act.fadeIn(fade);
    act.play();
    inst.activeAction = act;
    inst.currentSlot = slot;
  }

  setMovementState(state) {
    const inst = this.getCurrent();
    if (!inst || this.isReloading) return;
    if (state === 'jump') { this._crossFadeTo('jump', 0.05); return; }
    if (inst.actions[state]) this._crossFadeTo(state, 0.15);
    else if (state === 'run' && inst.actions.walk) this._crossFadeTo('walk', 0.15);
    else this._crossFadeTo('idle', 0.2);
  }

  tryShoot(now) {
    const inst = this.getCurrent();
    if (!inst || this.isReloading) return false;
    if (now - this.lastShot < inst.cfg.fireRate) return false;
    if (inst.ammo <= 0) { this.reload(); return false; }
    this.lastShot = now;
    inst.ammo--;

    const shootAct = inst.actions.shoot;
    if (shootAct) {
      shootAct.loop = THREE.LoopOnce;
      shootAct.clampWhenFinished = true;
      shootAct.paused = false;
      this._playSlot('shoot', 0.02);
      const onFinish = (e) => {
        if (e.action === shootAct) {
          inst.mixer.removeEventListener('finished', onFinish);
          if (!this.isReloading && this.getCurrent() === inst) {
            this._crossFadeTo('idle', 0.12);
          }
        }
      };
      inst.mixer.addEventListener('finished', onFinish);
    } else {
      this._playSlot('idle', 0.05);
    }

    if (inst.cfg.sound === 'glock') this.audio.playGlock();
    else this.audio.playAKM();
    return true;
  }

  reload() {
    const inst = this.getCurrent();
    if (!inst || this.isReloading || inst.ammo >= inst.maxAmmo) return;
    this.isReloading = true;
    this._playSlot('reload', 0.1);
    if (this.reloadTimer) clearTimeout(this.reloadTimer);
    this.reloadTimer = setTimeout(() => {
      inst.ammo = inst.maxAmmo;
      this.reloadTimer = null;
      if (this.getCurrent() === inst) {
        this.isReloading = false;
        this._crossFadeTo('idle', 0.1);
        if (window.__fpsUI) window.__fpsUI.updateAmmo(inst.ammo, inst.maxAmmo);
      }
    }, inst.cfg.reloadTime * 1000);
    if (window.__fpsUI) window.__fpsUI.updateAmmo(inst.ammo, inst.maxAmmo);
  }

  setADS(active) {
    this.isADS = active;
    const inst = this.getCurrent();
    if (!inst) return;
    if (active && inst.actions.grip) this._crossFadeTo('grip', 0.12);
    else if (!active && !this.isReloading) this._crossFadeTo('idle', 0.12);
  }

  update(dt) {
    for (const id of Object.keys(this.weapons)) {
      const inst = this.weapons[id];
      if (inst.mixer) inst.mixer.update(dt);
      for (const em of inst.extraMixers) em.update(dt);
    }
  }

  dropWeaponAt(id, position) {
    const group = new THREE.Group();
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.25, 0.14, 0.55),
      new THREE.MeshStandardMaterial({ color: id === 'akm' ? 0x5c3a1a : 0x2b2b2b, metalness: 0.6, roughness: 0.4 })
    );
    group.add(box);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.35, 0.45, 24),
      new THREE.MeshBasicMaterial({ color: 0xffcc00, side: THREE.DoubleSide, transparent: true, opacity: 0.6 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.25;
    group.add(ring);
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
