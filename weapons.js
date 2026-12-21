// weapons.js — FPS silah sistemi (düzeltilmiş)
// - weaponGroup doğrudan camera'ya bağlı (sahne ile çakışmaz)
// - Her silah için ayrı offset / rotation / scale ayarı
// - Namlu crosshair'e bakar (rotation.y = 0 veya PI, silaha göre)
// - Kolların kesik kısmı ekran dışında kalacak şekilde geriye itilir

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export const ANIM_ALIASES = {
  glock: {
    idle:   ['idle', 'glock_idle', 'rifle_idle', 'gun_idle', 'arm_idle'],
    shoot:  ['shoot', 'fire', 'glock_shoot', 'glock_fire', 'gun_shoot'],
    reload: ['reload', 'glock_reload', 'gun_reload', 'reload_01'],
    grip:   ['grip', 'ads', 'aim', 'glock_aim'],
    walk:   ['walk', 'glock_walk', 'walk_01'],
    run:    ['run', 'glock_run', 'sprint', 'run_01'],
    jump:   ['jump', 'glock_jump', 'air', 'leap']
  },
  akm: {
    idle:   ['idle', 'akm_idle', 'ak_idle', 'ak47_idle', 'rifle_idle'],
    shoot:  ['shoot', 'fire', 'akm_shoot', 'ak_fire', 'ak47_shoot', 'rifle_shoot'],
    reload: ['reload', 'akm_reload', 'ak_reload', 'ak47_reload', 'rifle_reload'],
    grip:   ['grip', 'ads', 'aim', 'akm_aim', 'ak47_aim'],
    walk:   ['walk', 'akm_walk', 'ak_walk', 'walk_01'],
    run:    ['run', 'akm_run', 'ak_run', 'sprint', 'run_01'],
    jump:   ['jump', 'akm_jump', 'ak_jump', 'air', 'leap']
  }
};

export const SLOT_NAMES = ['idle', 'shoot', 'reload', 'grip', 'walk', 'run', 'jump'];

export const EXTRA_PARTS = {
  akm: [{ file: './ak47_sarjor.glb', attachBone: null, name: 'mag' }],
  glock: []
};

// Her silah için ayrı pozisyon / dönüş / ölçek ayarı
export const WEAPON_CONFIG = {
  glock: {
    id: 'glock',
    displayName: 'Glock',
    modelFile: './glock_rig.glb',
    magSize: 12,
    fireRate: 0.16,
    damage: 18,
    reloadTime: 1.4,
    adsFov: 55,
    normalFov: 75,
    recoilPitch: 0.025,
    recoilYaw: 0.012,
    sound: 'glock',

    // ---- Silah rig ayarları ----
    // Sağ-alt köşe, kameraya yakın ama ekranın dışına taşmayacak şekilde
    position: [0.24, -0.20, -0.42],
    // rotation.y: namlu -Z (ileri) baksın diye 0; model ters geldiyse PI yap
    rotation: [0, 0, 0],
    // Normalize sonrası ek ölçek (1 = otomatik)
    scale: 1.0,
    // Modeli kameradan uzaklaştırmak için (kolların kesik kısmı dışarıda kalsın)
    zPush: -0.05
  },
  akm: {
    id: 'akm',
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

    position: [0.26, -0.22, -0.55],
    rotation: [0, 0, 0],
    scale: 1.0,
    zPush: -0.08
  }
};

// Hedef silah uzunluğu (dünya birimi) — otomatik normalize
const TARGET_LENGTH = 0.55;

export class WeaponSystem {
  constructor(scene, camera, audio, collision) {
    this.scene = scene;
    this.camera = camera;
    this.audio = audio;
    this.collision = collision;
    this.loader = new GLTFLoader();

    this.weapons = {};
    this.currentId = null;

    // Kameraya bağlı ana silah grubu
    this.rigRoot = new THREE.Group();
    this.rigRoot.name = 'WeaponRigRoot';
    this.camera.add(this.rigRoot);

    // Varsayılan rig pozisyonu (bob için referans)
    this.basePos = new THREE.Vector3(0.24, -0.20, -0.42);

    this.isReloading = false;
    this.isADS = false;
    this.lastShot = 0;
    this.debugLog = [];

    this.pickups = [];
    this.pickupGroup = new THREE.Group();
    this.scene.add(this.pickupGroup);
  }

  async loadAll() {
    for (const id of Object.keys(WEAPON_CONFIG)) {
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
      root: new THREE.Group(),   // silah+kol grubu
      model: null,
      extraMixers: [],
      extraObjects: []
    };
    this.weapons[id] = inst;

    try {
      const gltf = await this.loader.loadAsync(cfg.modelFile);
      inst.gltf = gltf;
      const model = gltf.scene;

      // ---- 1) Otomatik normalize (boyut) ----
      model.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(model);
      const size = box.getSize(new THREE.Vector3());
      const maxDim = Math.max(size.x, size.y, size.z);
      let scale = maxDim > 0.0001 ? TARGET_LENGTH / maxDim : 0.01;
      if (!isFinite(scale) || scale <= 0) scale = 0.01;
      scale = Math.max(0.0005, Math.min(scale, 500));
      scale *= (cfg.scale || 1.0);

      model.scale.setScalar(scale);
      model.updateMatrixWorld(true);

      // ---- 2) Merkezi orijine getir (pivot düzeltme) ----
      const box2 = new THREE.Box3().setFromObject(model);
      const center2 = box2.getCenter(new THREE.Vector3());
      model.position.sub(center2);

      // ---- 3) Kolların arka kısmı ekran dışında kalsın: -Z'ye it ----
      model.position.z += (cfg.zPush || 0);

      // ---- 4) Silah bazlı dönüş (namlu crosshair'e baksın) ----
      // Modelin ileri yönü farklıysa cfg.rotation.y (0 veya PI) ile ayarlanır.
      const rot = cfg.rotation || [0, 0, 0];
      model.rotation.set(rot[0], rot[1], rot[2]);

      // ---- 5) Mesh ayarları ----
      model.traverse(o => {
        if (o.isMesh) {
          o.frustumCulled = false;
          o.castShadow = false;
          o.receiveShadow = false;
          if (o.material) {
            if (Array.isArray(o.material)) {
              o.material.forEach(m => {
                if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
                m.depthTest = true;
                m.depthWrite = true;
              });
            } else {
              if (o.material.map) o.material.map.colorSpace = THREE.SRGBColorSpace;
              o.material.depthTest = true;
              o.material.depthWrite = true;
            }
          }
        }
      });

      inst.root.add(model);
      inst.model = model;

      // ---- 6) Animasyon mixer ----
      inst.mixer = new THREE.AnimationMixer(model);

      const clipNames = gltf.animations.map(c => c.name);
      this.debugLog.push(`[${id}] clips: ${clipNames.join(', ') || '(yok)'}`);
      this.debugLog.push(`[${id}] boyut: ${size.x.toFixed(2)}x${size.y.toFixed(2)}x${size.z.toFixed(2)} → scale=${scale.toFixed(4)}`);

      this._mapAnimations(inst, gltf.animations, cfg.id);
      await this._loadExtraParts(inst);
    } catch (e) {
      console.warn(`[weapons] ${cfg.modelFile} yüklenemedi (${e.message})`);
      const geo = new THREE.BoxGeometry(0.06, 0.12, 0.35);
      const mat = new THREE.MeshStandardMaterial({ color: 0x333333 });
      const mesh = new THREE.Mesh(geo, mat);
      inst.root.add(mesh);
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
    }
  }

  async _loadExtraParts(inst) {
    const parts = EXTRA_PARTS[inst.id] || [];
    for (const part of parts) {
      try {
        const gltf = await this.loader.loadAsync(part.file);
        const obj = gltf.scene;
        if (inst.model) obj.scale.copy(inst.model.scale);
        inst.root.add(obj);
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
    if (!this.weapons[id]) return;
    if (this.currentId === id) return;
    if (this.currentId) this.weapons[this.currentId].root.visible = false;
    this.currentId = id;
    const inst = this.weapons[id];
    inst.root.visible = true;

    // Silah bazlı rig konumu uygula
    const cfg = inst.cfg;
    const p = cfg.position || [0.24, -0.20, -0.42];
    this.basePos.set(p[0], p[1], p[2]);
    this.rigRoot.position.copy(this.basePos);

    this.isReloading = false;
    this._playSlot('idle');
  }

  getCurrent() {
    return this.currentId ? this.weapons[this.currentId] : null;
  }

  _playSlot(slot, fade = 0.12) {
    const inst = this.getCurrent();
    if (!inst) return;
    const act = inst.actions[slot];
    if (!act) return;
    if (inst.activeAction && inst.activeAction !== act) inst.activeAction.fadeOut(fade);
    act.reset(); act.fadeIn(fade); act.play();
    inst.activeAction = act;
    inst.currentSlot = slot;
  }

  _crossFadeTo(slot, fade = 0.08) {
    const inst = this.getCurrent();
    if (!inst) return;
    const act = inst.actions[slot];
    if (!act) return;
    if (inst.currentSlot === slot && slot !== 'shoot' && slot !== 'jump') return;
    if (inst.activeAction && inst.activeAction !== act) inst.activeAction.fadeOut(fade);
    act.reset(); act.fadeIn(fade); act.play();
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
    this._playSlot('shoot', 0.02);
    const act = inst.actions.shoot;
    if (act) {
      act.loop = THREE.LoopOnce;
      act.clampWhenFinished = true;
      const onFinish = () => {
        if (!this.isReloading) this._crossFadeTo('idle', 0.1);
        inst.mixer.removeEventListener('finished', onFinish);
      };
      inst.mixer.addEventListener('finished', onFinish);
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
    setTimeout(() => {
      inst.ammo = inst.maxAmmo;
      this.isReloading = false;
      this._crossFadeTo('idle', 0.1);
      if (window.__fpsUI) window.__fpsUI.updateAmmo(inst.ammo, inst.maxAmmo);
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
