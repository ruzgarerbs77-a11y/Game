// audio.js — iOS Safari uyumlu ses yöneticisi (düzeltilmiş)
// - 4 kademeli fallback: WebAudio buffer -> HTMLAudio -> synth -> hiçbiri
// - ctx.state 'running' olmadan kilidi tam açılmış saymaz
// - glockses.mp3 yüklenirken sessiz/kilitli kalmayı önler

export class AudioManager {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.volume = 0.85;
    this.unlocked = false;
    this.glockBuffer = null;
    this.glockAudioEl = null;
    this.glockUrl = './glockses.mp3';
    this.loading = false;
    this.pending = [];
    this.debug = [];
    this._unlockPromise = null;
  }

  unlock() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) {
      this.debug.push('AudioContext yok');
      this._preloadGlock();
      return Promise.resolve(false);
    }

    if (!this.ctx) {
      try {
        this.ctx = new AC();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.volume;
        this.masterGain.connect(this.ctx.destination);
      } catch (e) {
        this.debug.push('ctx hata: ' + e.message);
        return Promise.resolve(false);
      }
    }

    // Sessiz buffer ile kilidi aç (iOS için altın kural)
    try {
      const buf = this.ctx.createBuffer(1, 1, 22050);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.connect(this.ctx.destination);
      src.start(0);
    } catch (e) {}

    // İlk dokunuşta HTMLAudio'yu da ısıt
    this._preloadGlock();

    if (this.ctx.state === 'running') {
      this.unlocked = true;
      this.debug.push('audio unlocked, state=running');
      this._flush();
      return Promise.resolve(true);
    }

    if (this._unlockPromise) return this._unlockPromise;

    this._unlockPromise = this.ctx.resume()
      .then(() => {
        this.unlocked = this.ctx.state === 'running';
        this.debug.push('audio resumed, state=' + this.ctx.state);
        this._flush();
        return this.unlocked;
      })
      .catch((e) => {
        this.debug.push('resume hata: ' + e.message);
        return false;
      })
      .finally(() => {
        this._unlockPromise = null;
      });

    return this._unlockPromise;
  }

  _flush() {
    const list = this.pending.splice(0, this.pending.length);
    for (const fn of list) {
      try { fn(); } catch (e) {}
    }
  }

  async _preloadGlock() {
    if (this.loading) return;
    this.loading = true;

    const safeUrl = encodeURI(this.glockUrl);

    // 1) HTMLAudioElement ile yükle (en güvenilir iOS yolu)
    if (!this.glockAudioEl) {
      try {
        const el = new Audio(safeUrl);
        el.preload = 'auto';
        el.muted = false;
        el.volume = this.volume;
        await new Promise((resolve) => {
          let done = false;
          const ok = () => { if (!done) { done = true; resolve(); } };
          el.addEventListener('canplaythrough', ok, { once: true });
          el.addEventListener('loadeddata', ok, { once: true });
          el.addEventListener('error', ok, { once: true });
          setTimeout(ok, 2000);
          el.load();
        });
        this.glockAudioEl = el;
        this.debug.push('glock HTMLAudio hazır');
      } catch (e) {
        this.debug.push('HTMLAudio hata: ' + e.message);
      }
    }

    // 2) Web Audio buffer da dene (daha düşük gecikme)
    if (!this.glockBuffer && this.ctx) {
      try {
        const res = await fetch(safeUrl, { cache: 'no-cache' });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const arr = await res.arrayBuffer();
        const buf = await new Promise((resolve, reject) => {
          const p = this.ctx.decodeAudioData(arr, resolve, reject);
          if (p && typeof p.then === 'function') p.then(resolve).catch(reject);
        });
        this.glockBuffer = buf;
        this.debug.push('glock buffer hazır (' + buf.duration.toFixed(2) + 's)');
      } catch (e) {
        this.debug.push('decode hata: ' + e.message);
      }
    }

    this.loading = false;
  }

  _ensureReadyForPlay(fallbackFn) {
    if (this.ctx && this.ctx.state === 'running' && this.masterGain) {
      this.unlocked = true;
      return true;
    }
    if (this.pending.length < 6) {
      this.pending.push(fallbackFn);
    }
    this.unlock();
    return false;
  }

  playGlock() {
    if (!this._ensureReadyForPlay(() => this.playGlock())) {
      // AudioContext henüz açılmadıysa HTMLAudio yedeğini dene
      if (this.glockAudioEl) {
        try {
          const c = this.glockAudioEl.cloneNode(true);
          c.muted = false;
          c.volume = Math.max(0, Math.min(1, this.volume));
          c.currentTime = 0;
          const p = c.play();
          if (p && p.catch) p.catch(() => {});
        } catch (e) {}
      }
      return;
    }

    // 1) Web Audio buffer (en iyi)
    if (this.glockBuffer) {
      try {
        const src = this.ctx.createBufferSource();
        src.buffer = this.glockBuffer;
        const g = this.ctx.createGain();
        g.gain.value = 1.0;
        src.connect(g);
        g.connect(this.masterGain);
        src.start(0);
        return;
      } catch (e) {
        this.debug.push('buffer play hata: ' + e.message);
      }
    }

    // 2) HTMLAudio klonu
    if (this.glockAudioEl) {
      try {
        const c = this.glockAudioEl.cloneNode(true);
        c.muted = false;
        c.volume = Math.max(0, Math.min(1, this.volume));
        c.currentTime = 0;
        const p = c.play();
        if (p && p.catch) p.catch(() => {});
        return;
      } catch (e) {}
    }

    // 3) Sentetik son çare
    this._playSynthetic(0.28, 180);
  }

  playAKM() {
    if (!this._ensureReadyForPlay(() => this.playAKM())) {
      if (this.glockAudioEl) {
        try {
          const c = this.glockAudioEl.cloneNode(true);
          c.muted = false;
          c.volume = Math.max(0, Math.min(1, this.volume));
          c.playbackRate = 0.75;
          c.currentTime = 0;
          const p = c.play();
          if (p && p.catch) p.catch(() => {});
        } catch (e) {}
      }
      return;
    }

    if (this.glockBuffer) {
      try {
        const src = this.ctx.createBufferSource();
        src.buffer = this.glockBuffer;
        src.playbackRate.value = 0.72;
        const g = this.ctx.createGain();
        g.gain.value = 1.0;
        const f = this.ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = 1400;
        src.connect(f); f.connect(g); g.connect(this.masterGain);
        src.start(0);
        return;
      } catch (e) {}
    }
    if (this.glockAudioEl) {
      try {
        const c = this.glockAudioEl.cloneNode(true);
        c.muted = false;
        c.volume = Math.max(0, Math.min(1, this.volume));
        c.playbackRate = 0.75;
        c.currentTime = 0;
        const p = c.play();
        if (p && p.catch) p.catch(() => {});
        return;
      } catch (e) {}
    }
    this._playSynthetic(0.45, 95);
  }

  _playSynthetic(duration, freq) {
    if (!this.ctx || !this.masterGain) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      const sr = this.ctx.sampleRate;
      const len = Math.floor(sr * duration);
      const nbuf = this.ctx.createBuffer(1, len, sr);
      const nd = nbuf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        nd[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = nbuf;
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(40, now + duration);
      g.gain.setValueAtTime(0.7, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(g); noise.connect(g); g.connect(this.masterGain);
      osc.start(now); osc.stop(now + duration);
      noise.start(now); noise.stop(now + duration);
    } catch (e) {}
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain) this.masterGain.gain.value = this.volume;
    if (this.glockAudioEl) this.glockAudioEl.volume = this.volume;
  }
}
