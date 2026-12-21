// phone-ui.js — Envanter telefonu ile NPC çağırma

export class PhoneUI {
  constructor(npcSystem) {
    this.npcSystem = npcSystem;
    this.isOpen = false;
    this.playerPos = { x: 0, z: 0 };
    this.createDOM();
  }

  setPlayerPos(x, z) {
    this.playerPos.x = x;
    this.playerPos.z = z;
  }

  createDOM() {
    // Telefon kapsayıcısı
    const phone = document.createElement('div');
    phone.id = 'phone-ui';
    phone.style.cssText = `
      position: fixed;
      inset: 0;
      display: none;
      align-items: center;
      justify-content: center;
      background: rgba(0,0,0,0.55);
      z-index: 9999;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
    `;

    phone.innerHTML = `
      <div id="phone-shell" style="
        width: 300px;
        height: 560px;
        background: #111;
        border-radius: 36px;
        border: 3px solid #333;
        padding: 14px;
        box-sizing: border-box;
        display: flex;
        flex-direction: column;
        box-shadow: 0 20px 60px rgba(0,0,0,0.8);
        animation: phonePop 0.2s ease-out;
      ">
        <div style="
          background: #000;
          border-radius: 24px 24px 8px 8px;
          flex: 1;
          display: flex;
          flex-direction: column;
          overflow: hidden;
          border: 1px solid #222;
        ">
          <!-- Üst bar -->
          <div style="
            height: 32px;
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 0 12px;
            color: #fff;
            font-size: 12px;
            background: #1a1a1a;
            flex-shrink: 0;
          ">
            <span>${new Date().getHours().toString().padStart(2,'0')}:${new Date().getMinutes().toString().padStart(2,'0')}</span>
            <span style="opacity:0.6;">📶 🔋</span>
          </div>

          <!-- Uygulama başlığı -->
          <div style="
            background: #0a0a0a;
            padding: 14px 16px 8px;
            color: #fff;
            flex-shrink: 0;
          ">
            <div style="font-size: 11px; color: #ff4444; font-weight: 600; letter-spacing: 1px;">FPS ARENA</div>
            <div style="font-size: 20px; font-weight: 700; margin-top: 2px;">NPC Çağır</div>
          </div>

          <!-- İçerik -->
          <div style="
            flex: 1;
            overflow-y: auto;
            padding: 12px 16px;
            background: #0a0a0a;
            color: #fff;
          ">
            <div style="font-size: 12px; color: #888; margin-bottom: 10px;">
              Kaç NPC gelsin? (Maks. 20)
            </div>
            <div id="phone-count" style="
              display: flex;
              align-items: center;
              justify-content: center;
              gap: 18px;
              margin: 12px 0 18px;
            ">
              <button id="phone-minus" style="
                width: 42px; height: 42px; border-radius: 50%;
                background: #222; color: #fff; border: none;
                font-size: 22px; cursor: pointer;
              ">−</button>
              <div id="phone-count-value" style="
                font-size: 36px; font-weight: 700;
                min-width: 60px; text-align: center;
                color: #4caf50;
              ">1</div>
              <button id="phone-plus" style="
                width: 42px; height: 42px; border-radius: 50%;
                background: #222; color: #fff; border: none;
                font-size: 22px; cursor: pointer;
              ">+</button>
            </div>

            <button id="phone-spawn" style="
              width: 100%;
              padding: 14px;
              background: #ff4444;
              color: #fff;
              border: none;
              border-radius: 14px;
              font-size: 15px;
              font-weight: 700;
              cursor: pointer;
              margin-bottom: 10px;
            ">🚨 NPC ÇAĞIR</button>

            <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
              <button id="phone-clear" style="
                padding: 10px;
                background: #222;
                color: #aaa;
                border: none;
                border-radius: 10px;
                font-size: 12px;
                cursor: pointer;
              ">🧹 Temizle</button>
              <button id="phone-auto" style="
                padding: 10px;
                background: #222;
                color: #aaa;
                border: none;
                border-radius: 10px;
                font-size: 12px;
                cursor: pointer;
              ">⏸ Oto: Açık</button>
            </div>

            <div id="phone-alive" style="
              margin-top: 16px;
              padding: 10px;
              background: #1a1a1a;
              border-radius: 10px;
              font-size: 12px;
              color: #aaa;
              text-align: center;
            ">Yaşayan NPC: 0</div>
          </div>

          <!-- Alt bar -->
          <div style="
            height: 36px;
            background: #1a1a1a;
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
          ">
            <button id="phone-close" style="
              background: none;
              border: none;
              color: #ff4444;
              font-size: 13px;
              font-weight: 600;
              cursor: pointer;
              padding: 6px 20px;
            ">✕ KAPAT</button>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(phone);
    this.phone = phone;
    this.countEl = phone.querySelector('#phone-count-value');
    this.aliveEl = phone.querySelector('#phone-alive');

    let count = 1;
    const updateCount = (n) => {
      count = Math.max(1, Math.min(20, n));
      this.countEl.textContent = count;
    };

    phone.querySelector('#phone-minus').onclick = () => updateCount(count - 1);
    phone.querySelector('#phone-plus').onclick = () => updateCount(count + 1);

    phone.querySelector('#phone-spawn').onclick = () => {
      if (this.npcSystem) {
        this.npcSystem.spawnCount(count, this.playerPos);
        this.updateAlive();
      }
    };

    phone.querySelector('#phone-clear').onclick = () => {
      if (this.npcSystem) {
        for (const npc of [...this.npcSystem.npcs]) {
          this.npcSystem.scene.remove(npc.object);
        }
        this.npcSystem.npcs.length = 0;
        this.updateAlive();
      }
    };

    phone.querySelector('#phone-auto').onclick = (e) => {
      if (!this.npcSystem) return;
      this.npcSystem.autoSpawn = !this.npcSystem.autoSpawn;
      e.target.textContent = `⏸ Oto: ${this.npcSystem.autoSpawn ? 'Açık' : 'Kapalı'}`;
    };

    phone.querySelector('#phone-close').onclick = () => this.close();

    // Arka plana tıklayınca kapat
    phone.addEventListener('click', (e) => {
      if (e.target === phone) this.close();
    });
  }

  updateAlive() {
    if (!this.aliveEl || !this.npcSystem) return;
    const alive = this.npcSystem.npcs.filter(n => !n.dead).length;
    this.aliveEl.textContent = `Yaşayan NPC: ${alive}`;
  }

  open() {
    this.isOpen = true;
    this.phone.style.display = 'flex';
    this.updateAlive();
  }

  close() {
    this.isOpen = false;
    this.phone.style.display = 'none';
  }

  toggle() {
    if (this.isOpen) this.close();
    else this.open();
  }
}
