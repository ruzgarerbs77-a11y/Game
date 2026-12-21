// ui-hud.js — HUD, joystick, kamera alanı, aksiyon butonları, ayarlar, çanta (düzeltilmiş)

export class HUD {
  constructor() {
    // DOM referansları
    this.hpVal = document.getElementById('hp-val');
    this.scoreVal = document.getElementById('score-val');
    this.weaponName = document.getElementById('weapon-name');
    this.ammoCur = document.getElementById('ammo-cur');
    this.ammoMax = document.getElementById('ammo-max');
    this.crosshair = document.getElementById('crosshair');

    this.joystickZone = document.getElementById('joystick-zone');
    this.joystickBase = document.getElementById('joystick-base');
    this.joystickKnob = document.getElementById('joystick-knob');
    this.cameraZone = document.getElementById('camera-zone');

    this.bagPanel = document.getElementById('bag-panel');
    this.bagItems = document.getElementById('bag-items');
    this.bagClose = document.getElementById('bag-close');
    this.bagDrop = document.getElementById('bag-drop');

    this.settingsPanel = document.getElementById('settings-panel');
    this.settingsClose = document.getElementById('settings-close');

    this.btnFire = document.getElementById('btn-fire');
    this.btnADS = document.getElementById('btn-ads');
    this.btnReload = document.getElementById('btn-reload');
    this.btnJump = document.getElementById('btn-jump');
    this.btnRun = document.getElementById('btn-run'); // Opsiyonel koşma butonu
    this.btnBag = document.getElementById('btn-bag');
    this.btnSettings = document.getElementById('btn-settings');

    // Durum
    this.joystick = { active: false, id: null, dx: 0, dy: 0, maxR: 52 };
    this.cameraLook = { active: false, id: null, lastX: 0, lastY: 0 };
    this.fireHeld = false;
    this.adsHeld = false;
    this.sprintHeld = false;

    // Callback'ler
    this.onShoot = null;
    this.onReload = null;
    this.onJump = null;
    this.onSprint = null;
    this.onADS = null;
    this.onMove = null;
    this.onLook = null;
    this.onEquip = null;
    this.onDrop = null;
    this.onUIBlock = null; // true => kamera/nişan kilitli

    this.bagOpen = false;
    this.settingsOpen = false;

    // Ayarlar
    this.settings = {
      opacity: 0.85,
      sensitivity: 1,
      volume: 0.8
    };
    this._loadSettings();

    // Buton konumları
    this.buttonPositions = {};
    this._loadButtonPositions();

    this._bindJoystick();
    this._bindCamera();
    this._bindButtons();
    this._bindBag();
    this._bindSettings();

    this._applySettings();
  }

  _getAllButtons() {
    return [
      this.btnFire,
      this.btnADS,
      this.btnReload,
      this.btnJump,
      this.btnRun,
      this.btnBag,
      this.btnSettings
    ].filter(Boolean);
  }

  // -------- AYARLAR --------
  _loadSettings() {
    try {
      const raw = localStorage.getItem('fps_settings');
      if (raw) {
        const s = JSON.parse(raw);
        if (typeof s.opacity === 'number') this.settings.opacity = s.opacity;
        if (typeof s.sensitivity === 'number') this.settings.sensitivity = s.sensitivity;
        if (typeof s.volume === 'number') this.settings.volume = s.volume;
      }
    } catch (e) {}
  }

  _saveSettings() {
    try {
      localStorage.setItem('fps_settings', JSON.stringify(this.settings));
    } catch (e) {}
  }

  _loadButtonPositions() {
    try {
      const raw = localStorage.getItem('fps_button_positions');
      if (raw) {
        const p = JSON.parse(raw);
        this.buttonPositions = p || {};
      }
    } catch (e) { this.buttonPositions = {}; }
  }

  _saveButtonPositions() {
    try {
      localStorage.setItem('fps_button_positions', JSON.stringify(this.buttonPositions));
    } catch (e) {}
  }

  _applySettings() {
    const o = this.settings.opacity;
    document.querySelectorAll('.act-btn').forEach(btn => {
      btn.style.opacity = o;
    });
    const setOp = document.getElementById('set-opacity');
    if (setOp) setOp.value = o;
    const setSens = document.getElementById('set-sens');
    if (setSens) setSens.value = this.settings.sensitivity;
    const setVol = document.getElementById('set-volume');
    if (setVol) setVol.value = this.settings.volume;

    // Kaydedilmiş buton konumları (sadece varsa uygula)
    this._getAllButtons().forEach(btn => {
      const key = btn.dataset.btn;
      if (!key) return;
      const pos = this.buttonPositions[key];
      if (pos && pos.left && pos.top) {
        btn.style.left = pos.left;
        btn.style.top = pos.top;
        btn.style.right = 'auto';
        btn.style.bottom = 'auto';
      }
    });
  }

  _bindSettings() {
    if (this.settingsClose) {
      this.settingsClose.addEventListener('click', () => this.closeSettings());
    }
    const setOp = document.getElementById('set-opacity');
    if (setOp) {
      setOp.addEventListener('input', (e) => {
        this.settings.opacity = parseFloat(e.target.value);
        this._applySettings();
        this._saveSettings();
      });
    }
    const setSens = document.getElementById('set-sens');
    if (setSens) {
      setSens.addEventListener('input', (e) => {
        this.settings.sensitivity = parseFloat(e.target.value);
        this._saveSettings();
      });
    }
    const setVol = document.getElementById('set-volume');
    if (setVol) {
      setVol.addEventListener('input', (e) => {
        this.settings.volume = parseFloat(e.target.value);
        this._saveSettings();
        if (window.__fpsAudio) window.__fpsAudio.setVolume(this.settings.volume);
      });
    }
    const setReset = document.getElementById('set-reset-buttons');
    if (setReset) {
      setReset.addEventListener('click', () => {
        this.buttonPositions = {};
        this._saveButtonPositions();
        this._getAllButtons().forEach(btn => {
          btn.style.left = '';
          btn.style.top = '';
          btn.style.right = '';
          btn.style.bottom = '';
        });
      });
    }
    const setDebug = document.getElementById('set-toggle-debug');
    if (setDebug) {
      setDebug.addEventListener('click', () => {
        const dp = document.getElementById('debug-panel');
        if (dp) dp.classList.toggle('hidden');
      });
    }
  }

  openSettings() {
    this.settingsOpen = true;
    this.fireHeld = false;
    this.adsHeld = false;
    this.sprintHeld = false;
    if (this.onSprint) this.onSprint(false);
    if (this.settingsPanel) this.settingsPanel.classList.remove('hidden');
    if (this.onUIBlock) this.onUIBlock(true);
  }
  closeSettings() {
    this.settingsOpen = false;
    if (this.settingsPanel) this.settingsPanel.classList.add('hidden');
    if (!this.bagOpen && this.onUIBlock) this.onUIBlock(false);
  }

  // -------- JOYSTICK --------
  _bindJoystick() {
    const zone = this.joystickZone;
    const knob = this.joystickKnob;
    if (!zone || !knob || !this.joystickBase) return;

    const onStart = (e) => {
      if (this.joystick.active) return;
      const t = e.changedTouches ? e.changedTouches[0] : e;
      this.joystick.active = true;
      this.joystick.id = t.identifier !== undefined ? t.identifier : 'mouse';
      this._updateJoystick(t);
    };
    const onMove = (e) => {
      if (!this.joystick.active) return;
      const touches = e.changedTouches ? e.changedTouches : [e];
      for (const t of touches) {
        const id = t.identifier !== undefined ? t.identifier : 'mouse';
        if (id === this.joystick.id) {
          this._updateJoystick(t);
          break;
        }
      }
      e.preventDefault();
    };
    const onEnd = (e) => {
      if (!this.joystick.active) return;
      const touches = e.changedTouches ? e.changedTouches : [e];
      for (const t of touches) {
        const id = t.identifier !== undefined ? t.identifier : 'mouse';
        if (id === this.joystick.id) {
          this.joystick.active = false;
          this.joystick.id = null;
          this.joystick.dx = 0;
          this.joystick.dy = 0;
          knob.style.transform = 'translate(0px, 0px)';
          if (this.onMove) this.onMove(0, 0);
          break;
        }
      }
    };

    zone.addEventListener('touchstart', onStart, { passive: false });
    zone.addEventListener('touchmove', onMove, { passive: false });
    zone.addEventListener('touchend', onEnd, { passive: false });
    zone.addEventListener('touchcancel', onEnd, { passive: false });
    zone.addEventListener('mousedown', onStart);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onEnd);
  }

  _updateJoystick(t) {
    const rect = this.joystickBase.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = t.clientX - cx;
    let dy = t.clientY - cy;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist > this.joystick.maxR) {
      dx = (dx / dist) * this.joystick.maxR;
      dy = (dy / dist) * this.joystick.maxR;
    }
    this.joystickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
    this.joystick.dx = dx / this.joystick.maxR;
    this.joystick.dy = dy / this.joystick.maxR;
    if (this.onMove) this.onMove(this.joystick.dx, this.joystick.dy);
  }

  // -------- KAMERA ALANI --------
  _bindCamera() {
    const zone = this.cameraZone;
    if (!zone) return;

    const onStart = (e) => {
      if (this.bagOpen || this.settingsOpen) return;
      if (this.cameraLook.active) return;
      const t = e.changedTouches ? e.changedTouches[0] : e;
      this.cameraLook.active = true;
      this.cameraLook.id = t.identifier !== undefined ? t.identifier : 'mouse';
      this.cameraLook.lastX = t.clientX;
      this.cameraLook.lastY = t.clientY;
    };
    const onMove = (e) => {
      if (!this.cameraLook.active) return;
      if (this.bagOpen || this.settingsOpen) return;
      const touches = e.changedTouches ? e.changedTouches : [e];
      for (const t of touches) {
        const id = t.identifier !== undefined ? t.identifier : 'mouse';
        if (id === this.cameraLook.id) {
          const dx = t.clientX - this.cameraLook.lastX;
          const dy = t.clientY - this.cameraLook.lastY;
          this.cameraLook.lastX = t.clientX;
          this.cameraLook.lastY = t.clientY;
          if (this.onLook) this.onLook(dx, dy);
          break;
        }
      }
      e.preventDefault();
    };
    const onEnd = (e) => {
      if (!this.cameraLook.active) return;
      const touches = e.changedTouches ? e.changedTouches : [e];
      for (const t of touches) {
        const id = t.identifier !== undefined ? t.identifier : 'mouse';
        if (id === this.cameraLook.id) {
          this.cameraLook.active = false;
          this.cameraLook.id = null;
          break;
        }
      }
    };

    zone.addEventListener('touchstart', onStart, { passive: false });
    zone.addEventListener('touchmove', onMove, { passive: false });
    zone.addEventListener('touchend', onEnd, { passive: false });
    zone.addEventListener('touchcancel', onEnd, { passive: false });
    zone.addEventListener('mousedown', onStart);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onEnd);
  }

  // -------- BUTONLAR --------
  _bindButtons() {
    const editable = this._getAllButtons();

    // Sürükle-bırak YALNIZCA Ayarlar açıkken aktif
    this._bindDragButtons(editable);

    const addTap = (btn, cb) => {
      if (!btn) return;
      btn.addEventListener('touchstart', (e) => {
        if (this.settingsOpen) return;
        if (btn.dataset.btn === 'fire') this.fireHeld = true;
        if (btn.dataset.btn === 'ads') this.adsHeld = true;
        if (btn.dataset.btn === 'run') {
          this.sprintHeld = true;
          if (this.onSprint) this.onSprint(true);
        }
        if (cb) cb();
        e.preventDefault();
      }, { passive: false });

      const release = () => {
        if (btn.dataset.btn === 'fire') this.fireHeld = false;
        if (btn.dataset.btn === 'ads') {
          this.adsHeld = false;
          if (this.onADS) this.onADS(false);
        }
        if (btn.dataset.btn === 'run') {
          this.sprintHeld = false;
          if (this.onSprint) this.onSprint(false);
        }
      };

      btn.addEventListener('touchend', release, { passive: false });
      btn.addEventListener('touchcancel', release, { passive: false });
    };

    addTap(this.btnFire, () => { if (this.onShoot) this.onShoot(); });
    addTap(this.btnADS, () => { if (this.onADS) this.onADS(true); });
    addTap(this.btnReload, () => { if (this.onReload) this.onReload(); });
    addTap(this.btnJump, () => { if (this.onJump) this.onJump(); });
    addTap(this.btnRun, null);
    addTap(this.btnBag, () => this.toggleBag());
    addTap(this.btnSettings, () => this.toggleSettings());
  }

  _bindDragButtons(buttons) {
    buttons.forEach(btn => {
      let dragging = false;
      let startX = 0, startY = 0;
      let origLeft = 0, origTop = 0;

      const startDrag = (t) => {
        const rect = btn.getBoundingClientRect();
        origLeft = rect.left;
        origTop = rect.top;
        startX = t.clientX;
        startY = t.clientY;
        dragging = true;
        btn.style.left = origLeft + 'px';
        btn.style.top = origTop + 'px';
        btn.style.right = 'auto';
        btn.style.bottom = 'auto';
      };

      const moveDrag = (t) => {
        if (!dragging) return;
        let nx = origLeft + (t.clientX - startX);
        let ny = origTop + (t.clientY - startY);
        const grid = 20;
        nx = Math.round(nx / grid) * grid;
        ny = Math.round(ny / grid) * grid;
        const w = window.innerWidth, h = window.innerHeight;
        nx = Math.max(0, Math.min(w - btn.offsetWidth, nx));
        ny = Math.max(0, Math.min(h - btn.offsetHeight, ny));
        btn.style.left = nx + 'px';
        btn.style.top = ny + 'px';
      };

      const endDrag = () => {
        if (!dragging) return;
        dragging = false;
        const key = btn.dataset.btn;
        if (key) {
          this.buttonPositions[key] = { left: btn.style.left, top: btn.style.top };
          this._saveButtonPositions();
        }
      };

      btn.addEventListener('touchstart', (e) => {
        if (!this.settingsOpen) return;
        startDrag(e.touches[0]);
        e.preventDefault();
      }, { passive: false });

      btn.addEventListener('touchmove', (e) => {
        if (!this.settingsOpen || !dragging) return;
        moveDrag(e.touches[0]);
        e.preventDefault();
      }, { passive: false });

      btn.addEventListener('touchend', (e) => {
        if (!this.settingsOpen || !dragging) return;
        endDrag();
        e.preventDefault();
      }, { passive: false });

      btn.addEventListener('touchcancel', () => {
        if (dragging) endDrag();
      });
    });
  }

  // -------- ÇANTA --------
  _bindBag() {
    if (this.bagClose) {
      this.bagClose.addEventListener('click', () => this.closeBag());
    }
    if (this.bagDrop) {
      this.bagDrop.addEventListener('click', () => {
        if (this.onDrop) this.onDrop();
      });
    }
  }

  toggleBag() {
    if (this.bagOpen) this.closeBag();
    else this.openBag();
  }
  openBag() {
    this.bagOpen = true;
    this.fireHeld = false;
    this.adsHeld = false;
    if (this.bagPanel) this.bagPanel.classList.remove('hidden');
    if (this.onUIBlock) this.onUIBlock(true);
    this.refreshBag();
  }
  closeBag() {
    this.bagOpen = false;
    if (this.bagPanel) this.bagPanel.classList.add('hidden');
    if (!this.settingsOpen && this.onUIBlock) this.onUIBlock(false);
  }

  toggleSettings() {
    if (this.settingsOpen) this.closeSettings();
    else this.openSettings();
  }

  refreshBag() {
    if (!this.bagItems) return;
    const items = window.__bagItems || [];
    const current = window.__currentWeapon || null;
    this.bagItems.innerHTML = '';
    items.forEach(item => {
      const div = document.createElement('div');
      div.className = 'bag-item' + (item.id === current ? ' equipped' : '');
      div.innerHTML = `
        <span>${item.name} ${item.ammo !== undefined ? `(${item.ammo}/${item.maxAmmo})` : ''}</span>
        <button data-equip="${item.id}">KUŞAN</button>
      `;
      div.querySelector('button').addEventListener('click', () => {
        if (this.onEquip) this.onEquip(item.id);
        this.closeBag();
      });
      this.bagItems.appendChild(div);
    });
    if (items.length === 0) {
      this.bagItems.innerHTML = '<div class="bag-item">Boş</div>';
    }
  }

  // -------- HUD güncellemeleri --------
  updateHP(hp) { if (this.hpVal) this.hpVal.textContent = hp; }
  updateScore(score) { if (this.scoreVal) this.scoreVal.textContent = score; }
  updateWeaponName(name) { if (this.weaponName) this.weaponName.textContent = name; }
  updateAmmo(cur, max) {
    if (this.ammoCur) this.ammoCur.textContent = cur;
    if (this.ammoMax) this.ammoMax.textContent = max;
  }

  // -------- HATA BANNER --------
  static showError(msg) {
    const banner = document.getElementById('error-banner');
    const text = document.getElementById('error-text');
    if (banner && text) {
      text.textContent = msg;
      banner.classList.remove('hidden');
    }
  }
}
