// WILDERNESS — commandes : tactile (joystick flottant gauche, regard à droite, boutons) et clavier/souris
export class Input {
  constructor(el, ui) {
    this.el = el;
    this.moveX = 0; this.moveZ = 0; this.lookX = 0; this.lookY = 0;
    this.jump = false; this.sprint = false; this.sprintLock = false; this.crouch = false;
    this.action = false; this.actionDown = false; this.actionUp = false; this.use = false;
    this.keys = new Set(); this.sens = 1; this.touch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    this.stick = null; this.lookT = null; this.enabled = false; this.locked = false;
    this.bindTouch(); this.bindKeys();
  }
  bindTouch() {
    const el = this.el;
    const joy = document.getElementById('joy'), knob = document.getElementById('knob');
    el.addEventListener('touchstart', (e) => {
      if (!this.enabled) return;
      for (const t of e.changedTouches) {
        if (t.target.closest && t.target.closest('.btn,.panel,#bag,.hud-btn')) continue;
        if (t.clientX < window.innerWidth * 0.42 && !this.stick) {
          this.stick = { id: t.identifier, x0: t.clientX, y0: t.clientY, x: t.clientX, y: t.clientY };
          joy.style.left = t.clientX + 'px'; joy.style.top = t.clientY + 'px'; joy.classList.add('on');
        } else if (!this.lookT) {
          this.lookT = { id: t.identifier, x: t.clientX, y: t.clientY, vx: 0, vy: 0 };
        }
      }
      e.preventDefault();
    }, { passive: false });
    el.addEventListener('touchmove', (e) => {
      if (!this.enabled) return;
      for (const t of e.changedTouches) {
        if (this.stick && t.identifier === this.stick.id) {
          this.stick.x = t.clientX; this.stick.y = t.clientY;
          let dx = t.clientX - this.stick.x0, dy = t.clientY - this.stick.y0;
          const R = 58, l = Math.hypot(dx, dy);
          // pousser au-delà du bord = courir
          this.sprint = l > R * 1.25 || this.sprintLock;
          if (l > R) { this.stick.x0 += dx * (1 - R / l) * 0.5; this.stick.y0 += dy * (1 - R / l) * 0.5; dx *= R / l; dy *= R / l; }
          this.moveX = dx / R; this.moveZ = dy / R;
          knob.style.transform = `translate(${dx}px, ${dy}px)`;
          joy.style.left = this.stick.x0 + 'px'; joy.style.top = this.stick.y0 + 'px';
          joy.classList.toggle('run', this.sprint);
        } else if (this.lookT && t.identifier === this.lookT.id) {
          const dx = t.clientX - this.lookT.x, dy = t.clientY - this.lookT.y;
          this.lookT.x = t.clientX; this.lookT.y = t.clientY;
          // accélération douce : petits gestes précis, grands gestes rapides
          const k = 0.0042 * this.sens * (1 + Math.min(Math.hypot(dx, dy) / 40, 1) * 0.6);
          this.lookX += dx * k; this.lookY += dy * k;
        }
      }
      e.preventDefault();
    }, { passive: false });
    const end = (e) => {
      for (const t of e.changedTouches) {
        if (this.stick && t.identifier === this.stick.id) { this.stick = null; this.moveX = this.moveZ = 0; this.sprint = this.sprintLock; knob.style.transform = ''; joy.classList.remove('on', 'run'); }
        if (this.lookT && t.identifier === this.lookT.id) this.lookT = null;
      }
    };
    el.addEventListener('touchend', end); el.addEventListener('touchcancel', end);
    // boutons
    const hold = (id, on, off) => {
      const b = document.getElementById(id); if (!b) return;
      b.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); b.classList.add('down'); on(); }, { passive: false });
      b.addEventListener('touchend', (e) => { e.preventDefault(); b.classList.remove('down'); off && off(); }, { passive: false });
      b.addEventListener('mousedown', (e) => { e.preventDefault(); e.stopPropagation(); b.classList.add('down'); on(); });
      b.addEventListener('mouseup', (e) => { b.classList.remove('down'); off && off(); });
    };
    hold('b-act', () => { this.action = true; this.actionDown = true; }, () => { this.action = false; this.actionUp = true; });
    hold('b-use', () => { this.use = true; }, null);
    hold('b-jump', () => { this.jump = true; }, () => { this.jump = false; });
    hold('b-run', () => { this.sprintLock = !this.sprintLock; this.sprint = this.sprintLock; document.getElementById('b-run').classList.toggle('lock', this.sprintLock); }, null);
    hold('b-crouch', () => { this.crouch = !this.crouch; document.getElementById('b-crouch').classList.toggle('lock', this.crouch); }, null);
  }
  bindKeys() {
    window.addEventListener('keydown', (e) => {
      if (e.target && e.target.tagName === 'INPUT') return;
      this.keys.add(e.code);
      if (!this.enabled) return;
      if (e.code === 'KeyE' || e.code === 'KeyF') this.use = true;
      if (e.code === 'KeyC') { this.crouch = !this.crouch; }
      if (e.code === 'Space') e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    // Souris : capture du pointeur si le navigateur l'accorde ; sinon (cadre qui la refuse) on regarde en glissant bouton enfoncé.
    this.noLock = false; this.drag = null;
    const refuse = () => { if (!this.noLock) { this.noLock = true; this.onNoLock && this.onNoLock(); } };
    document.addEventListener('pointerlockerror', refuse);
    this.el.addEventListener('mousedown', (e) => {
      if (!this.enabled || this.touch) return;
      if (!this.locked && !this.noLock) {
        try { const r = this.el.requestPointerLock && this.el.requestPointerLock(); if (r && r.catch) r.catch(refuse); } catch (err) { refuse(); }
        return;
      }
      if (this.noLock) this.drag = { x: e.clientX, y: e.clientY };
      if (e.button === 0) { this.action = true; this.actionDown = true; }
      if (e.button === 2) this.use = true;
    });
    window.addEventListener('mouseup', (e) => { this.drag = null; if (e.button === 0 && this.action) { this.action = false; this.actionUp = true; } });
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === this.el; });
    window.addEventListener('mousemove', (e) => {
      if (!this.enabled) return;
      if (this.locked) { this.lookX += e.movementX * 0.0022 * this.sens; this.lookY += e.movementY * 0.0022 * this.sens; return; }
      if (this.drag) {
        this.lookX += (e.clientX - this.drag.x) * 0.0042 * this.sens; this.lookY += (e.clientY - this.drag.y) * 0.0042 * this.sens;
        this.drag.x = e.clientX; this.drag.y = e.clientY;
      }
    });
  }
  poll() {
    const k = this.keys;
    if (!this.touch || k.size) {
      if (!this.stick) {
        this.moveX = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('KeyQ') || k.has('ArrowLeft') ? 1 : 0);
        this.moveZ = (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) - (k.has('KeyW') || k.has('KeyZ') || k.has('ArrowUp') ? 1 : 0);
        if (k.size) this.sprint = k.has('ShiftLeft') || k.has('ShiftRight') || this.sprintLock;
      }
      if (k.has('Space')) this.jump = true; else if (!this.touch) this.jump = false;
    }
  }
  consume() {
    const o = { moveX: this.moveX, moveZ: this.moveZ, lookX: this.lookX, lookY: this.lookY, jump: this.jump, sprint: this.sprint, crouch: this.crouch, action: this.action, actionDown: this.actionDown, actionUp: this.actionUp, use: this.use };
    this.lookX = this.lookY = 0; this.actionDown = false; this.actionUp = false; this.use = false;
    if (this.touch && !this.keys.size) this.jump = false;
    return o;
  }
}
