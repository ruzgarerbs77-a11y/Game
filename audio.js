// audio.js — iOS Safari uyumlu güçlendirilmiş ses yöneticisi.
// - İlk dokunuşta kilidi açar (touchstart + touchend + click).
// - glockses.mp3'ü önce fetch + decodeAudioData, başarısızsa HTMLAudioElement ile yükler.
// - Web Audio buffer hazır olana kadar bile HTMLAudio fallback çalar.
// - Üst üste atışta kesilmez: her atışta ayrı BufferSource + Gain.

export class AudioManager {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.volume = 0.8;
    this.unlocked = false;
    this.glockBuffer = null;
    this.glockAudioEl = null;      // HTMLAudio fallback
    this.glockUrl = './glockses.mp3';
    this.loading = false;
    this.pending = [];
    this.debug = [];
  }

  /** İlk kullanıcı dokunuşunda çağır. */
  unlock() {
    if (this.unlocked) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) {
      this.debug.push('AudioContext yok');
      return;
    }
    if (!this.ctx) {
      try {
        this.ctx = new AC();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.volume;
        this.masterGain.connect(this.ctx.destination);
      } catch (e) {
        this.debug.push('ctx hata: ' + e.message);
        return;
      }
    }

    const finish = () => {
      this.unlocked = true;
      this.debug.push('audio unlocked, state=' + this.ctx.state);
      this._preloadGlock();
      this._flush();
    };

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().then(finish).catch(e => {
        this.debug.push('resume hata: ' + e.message);
        // yine de dene
        this.unlocked = true;
      });
    } else {
      finish();
    }

    // iOS için "sessiz" bir buffer çal (kilidi kesin açar)
    try {
      const buf = this.ctx.createBuffer(1, 1, 22050);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.connect(this.ctx.destination);
      src.start(0);
    } catch (e) {}
  }

  _flush() {
    const list = this.pending;
    this.pending = [];
    list.forEach(fn => { try { fn(); } catch (e) {} });
  }

  async _preloadGlock() {
    if (this.glockBuffer || this.loading) return;
    this.loading = true;

    // 1) fetch + decode
    try {
      const res = await fetch(this.glockUrl, { cache: 'force-cache' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const arr = await res.arrayBuffer();
      // iOS bazen decodeAudioData callback/promise karışık çalışır; her ikisini destekle
      const buf = await new Promise((resolve, reject) => {
        const p = this.ctx.decodeAudioData(arr, resolve, reject);
        if (p && typeof p.then === 'function') p.then(resolve).catch(reject);
      });
      this.glockBuffer = buf;
      this.debug.push('glock buffer hazır (' + buf.duration.toFixed(2) + 's)');
      this.loading = false;
      return;
    } catch (e) {
      this.debug.push('fetch+decode hata: ' + e.message);
    }

    // 2) HTMLAudioElement fallback (CORS/decoding sorunları için)
    try {
      const el = new Audio(this.glockUrl);
      el.preload = 'auto';
      el.crossOrigin = 'anonymous';
      await new Promise((resolve) => {
        let done = false;
        const ok = () => { if (!done) { done = true; resolve(); } };
        el.addEventListener('canplaythrough', ok, { once: true });
        el.addEventListener('loadeddata', ok, { once: true });
        el.addEventListener('error', ok, { once: true });
        setTimeout(ok, 1500);
        el.load();
      });
      this.glockAudioEl = el;
      this.debug.push('glock HTMLAudio fallback hazır');
    } catch (e) {
      this.debug.push('HTMLAudio hata: ' + e.message);
    }
    this.loading = false;
  }

  playGlock() {
    if (!this.ctx || !this.unlocked) {
      // kilit açılınca çal
      this.pending.push(() => this.playGlock());
      // ayrıca unlock'ı da tetikle
      this.unlock();
      return;
    }
    // Web Audio buffer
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
        this.debug.push('glock play hata: ' + e.message);
      }
    }
    // HTMLAudio fallback — her atışta klonla (üst üste çalsın)
    if (this.glockAudioEl) {
      try {
        const c = this.glockAudioEl.cloneNode(true);
        c.volume = Math.max(0, Math.min(1, this.volume));
        c.currentTime = 0;
        const p = c.play();
        if (p && p.catch) p.catch(() => {});
        return;
      } catch (e) {}
    }
    // son çare sentetik
    this._playSynthetic(0.28, 180);
  }

  playAKM() {
    if (!this.ctx || !this.unlocked) {
      this.pending.push(() => this.playAKM());
      this.unlock();
      return;
    }
    // Glock buffer'ını pitch düşürüp kalın ses olarak kullan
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
    this._playSynthetic(0.45, 95);
  }

  _playSynthetic(duration, freq) {
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();

      // gürültü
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

      osc.connect(g);
      noise.connect(g);
      g.connect(this.masterGain);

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
