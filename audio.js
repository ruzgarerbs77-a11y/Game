// audio.js — iOS Safari uyumlu Web Audio yöneticisi
// İlk dokunuşta kilidi açar, glockses.mp3'ü havuz ile çalar, AKM için sentetik yedek üretir.

export class AudioManager {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.volume = 0.8;
    this.unlocked = false;
    this.glockBuffer = null;
    this.glockPool = [];
    this.glockPoolSize = 6;
    this.poolIndex = 0;
    this.pendingUnlock = [];
    this.loadingGlock = false;
    this.glockUrl = './glockses.mp3';
  }

  unlock() {
    if (this.unlocked) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.volume;
      this.masterGain.connect(this.ctx.destination);
    } catch (e) {
      console.warn('[audio] AudioContext oluşturulamadı:', e);
      return;
    }

    const resume = () => {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().then(() => {
          this.unlocked = true;
          this._loadGlock();
          this._flushPending();
        }).catch(() => {});
      } else {
        this.unlocked = true;
        this._loadGlock();
        this._flushPending();
      }
    };
    resume();
  }

  _flushPending() {
    const list = this.pendingUnlock;
    this.pendingUnlock = [];
    list.forEach(fn => { try { fn(); } catch (e) {} });
  }

  async _loadGlock() {
    if (this.glockBuffer || this.loadingGlock) return;
    this.loadingGlock = true;
    try {
      const res = await fetch(this.glockUrl, { cache: 'force-cache' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const arr = await res.arrayBuffer();
      const buf = await this.ctx.decodeAudioData(arr);
      this.glockBuffer = buf;
      this._buildPool();
    } catch (e) {
      console.warn('[audio] glockses.mp3 yüklenemedi, sentetik ses kullanılacak:', e.message);
      this.glockBuffer = null;
    } finally {
      this.loadingGlock = false;
    }
  }

  _buildPool() {
    this.glockPool = [];
    for (let i = 0; i < this.glockPoolSize; i++) {
      // havuz için ayrı gain node tutmuyoruz — her atışta createBufferSource
      this.glockPool.push(true);
    }
  }

  playGlock() {
    if (!this.ctx || !this.unlocked) {
      // kilit açılınca çal
      this.pendingUnlock.push(() => this.playGlock());
      return;
    }
    if (this.glockBuffer) {
      try {
        const src = this.ctx.createBufferSource();
        src.buffer = this.glockBuffer;
        const g = this.ctx.createGain();
        g.gain.value = 0.9;
        src.connect(g);
        g.connect(this.masterGain);
        src.start(0);
        this.poolIndex = (this.poolIndex + 1) % this.glockPoolSize;
        return;
      } catch (e) {
        console.warn('[audio] glock play hatası:', e);
      }
    }
    // yedek sentetik
    this._playSynthetic(0.35, 140);
  }

  playAKM() {
    if (!this.ctx || !this.unlocked) {
      this.pendingUnlock.push(() => this.playAKM());
      return;
    }
    // AKM için sentetik slot (glock buffer'ı daha kalın bir versiyon ile pitch düşürüp çalabilir)
    if (this.glockBuffer) {
      try {
        const src = this.ctx.createBufferSource();
        src.buffer = this.glockBuffer;
        src.playbackRate.value = 0.72;
        const g = this.ctx.createGain();
        g.gain.value = 1.0;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 1400;
        src.connect(filter);
        filter.connect(g);
        g.connect(this.masterGain);
        src.start(0);
        return;
      } catch (e) {}
    }
    this._playSynthetic(0.5, 90);
  }

  _playSynthetic(duration, freq) {
    if (!this.ctx) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const noise = this.ctx.createBufferSource();
      const g = this.ctx.createGain();

      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(40, now + duration);

      // basit gürültü
      const sr = this.ctx.sampleRate;
      const len = Math.floor(sr * duration);
      const nbuf = this.ctx.createBuffer(1, len, sr);
      const nd = nbuf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        nd[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
      }
      noise.buffer = nbuf;

      g.gain.setValueAtTime(0.6, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + duration);

      osc.connect(g);
      noise.connect(g);
      g.connect(this.masterGain);

      osc.start(now);
      osc.stop(now + duration);
      noise.start(now);
      noise.stop(now + duration);
    } catch (e) {
      console.warn('[audio] sentetik ses hatası:', e);
    }
  }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain) {
      this.masterGain.gain.value = this.volume;
    }
  }
}
