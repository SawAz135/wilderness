// WILDERNESS — interface : boussole, heure, états du corps, cible, actions contextuelles, notifications,
// carnet de terrain (sac, fabrication, construction, carte dessinée, corps, récit, réglages), séquences plein écran.
import { WEAR_SLOTS, SLOT_NAMES, ITEMS, RECIPES, CAPACITY, MAX_LOAD } from './items.js';
import { PIECES } from './build.js';
import { KCAL_MAX } from './survival.js';
import { riverX, tribZ, LAKES, PLACES, BOUNDS, MAP } from './world.js';
import { EXP_N } from './game.js';
import { SPECIES, PICK } from './vegetation.js';
import { clamp } from './noise.js';

const $ = (id) => document.getElementById(id);
const MAPZ = [{ span: 2000, tile: 500, ci: 20, bar: 500 }, { span: 5000, tile: 1250, ci: 50, bar: 1000 }, { span: 20000, tile: 5000, ci: 100, bar: 5000 }];
const TILE_RES = 160;
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ICON = {
  faim: '<path d="M7 3v8a3 3 0 0 0 6 0V3M10 3v18M17 3c-2 2-2 6 0 8v10"/>',
  soif: '<path d="M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11z"/>',
  froid: '<path d="M12 2v20M4 7l16 10M20 7 4 17"/>',
  fatigue: '<path d="M20 15A8 8 0 1 1 9 4a6 6 0 0 0 11 11z"/>',
  mouille: '<path d="M4 14c2-1 4-1 6 0s4 1 6 0 4-1 4-1M4 19c2-1 4-1 6 0s4 1 6 0 4-1 4-1M8 4l-2 5M13 4l-2 5M18 4l-2 5"/>',
  malade: '<path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8 15c2-2 6-2 8 0M9 9h.01M15 9h.01"/>',
  sante: '<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/>',
  sang: '<path d="M12 3c3 4.5 5 7.5 5 10a5 5 0 0 1-10 0c0-2.5 2-5.5 5-10zM9.5 14.5a2.5 2.5 0 0 0 2.5 2.5"/>',
};

export class UI {
  constructor(game, app) {
    this.g = game; this.app = app; this.icons = {};
    this.tab = 'sac'; this.sel = null; this.toastsN = 0;
    this.cancelSeq = false; this.placeReq = false;
    this.makeGrain();
    $('bag').addEventListener('click', () => this.open());
    $('bookX').addEventListener('click', () => this.close());
    $('tool').addEventListener('click', () => this.g.cycleTool());
    $('tabs').querySelectorAll('button[data-t]').forEach(b => b.addEventListener('click', () => { this.tab = b.dataset.t; this.sel = null; this.g.audio.page(); this.render(); }));
    $('book').addEventListener('click', (e) => { if (e.target === $('book')) this.close(); });
    $('bRot').addEventListener('click', () => { this.g.build.rot += Math.PI / 4; this.g.audio.click(); });
    $('bPlace').addEventListener('click', () => { this.placeReq = true; });
    $('bCancel').addEventListener('click', () => this.g.exitBuild());
    $('fadeBtn').addEventListener('click', () => { this.cancelSeq = true; });
    $('ctx').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { this.g.queuedCtx = +b.dataset.i; } });
    ['touchstart', 'mousedown'].forEach(ev => $('ctx').addEventListener(ev, (e) => e.stopPropagation(), { passive: true }));
    window.addEventListener('keydown', (e) => {
      if (e.target && e.target.tagName === 'INPUT') return;
      if (!this.g.app.inGame) return;
      if (e.code === 'Tab' || e.code === 'KeyI') { e.preventDefault(); this.bookOpen ? this.close() : this.open(); }
      if (e.code === 'KeyB') { this.tab = 'bat'; this.open(); }
      if (e.code === 'KeyM') { this.tab = 'carte'; this.open(); }
      if (e.code === 'Escape') { if (this.bookOpen) this.close(); else if (this.g.mode === 'build') this.g.exitBuild(); else this.cancelSeq = true; }
      if (e.code === 'KeyR') { if (this.g.mode === 'build') this.g.build.rot += Math.PI / 4; else this.g.queuedCtx = 1; }
      if (e.code === 'KeyT') this.g.queuedCtx = 2;
      if (e.code === 'Digit1' || e.code === 'KeyX') this.g.cycleTool();
    });
    window.addEventListener('wheel', (e) => { if (this.g.app.inGame && !this.bookOpen && Math.abs(e.deltaY) > 20) this.g.cycleTool(); }, { passive: true });
    this.g.inv.onChange = () => { this.invChanged(); };
    this.lastStates = '';
    this.setupCompass();
  }
  makeGrain() {
    const c = document.createElement('canvas'); c.width = c.height = 200; const x = c.getContext('2d'); const d = x.createImageData(200, 200);
    for (let i = 0; i < d.data.length; i += 4) { const v = 200 + Math.random() * 55; d.data[i] = v; d.data[i + 1] = v * 0.96; d.data[i + 2] = v * 0.86; d.data[i + 3] = 255; }
    x.putImageData(d, 0, 0);
    for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(120,90,50,${Math.random() * 0.05})`; x.beginPath(); x.arc(Math.random() * 200, Math.random() * 200, Math.random() * 30, 0, 7); x.fill(); }
    document.documentElement.style.setProperty('--grain', `url(${c.toDataURL()})`);
  }
  img(id, cls = '') { return this.icons[id] ? `<img class="${cls}" src="${this.icons[id]}" alt="">` : ''; }
  // ------------------------------------------------------------------ HUD
  setupCompass() {
    const s = $('cstrip'); let h = '';
    const L = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
    for (let k = -1; k <= 2; k++) for (let i = 0; i < 8; i++) {
      const deg = (k * 8 + i) * 45;
      h += `<span class="${i % 2 ? '' : 'c'}" style="left:${deg * 2}px">${L[i]}</span>`;
      for (let j = 1; j < 3; j++) h += `<span style="left:${(deg + j * 15) * 2}px;opacity:.35">·</span>`;
    }
    s.innerHTML = h;
    this.marks = document.createElement('div'); s.appendChild(this.marks);
  }
  hudUpdate(dt) {
    const g = this.g, P = g.player;
    // boussole : cap en degrés (0 = nord)
    let hd = ((-P.yaw * 180 / Math.PI) % 360 + 360) % 360;
    const w = $('compass').clientWidth;
    $('cstrip').style.transform = `translateX(${w / 2 - (hd + 360) * 2}px)`;
    // repères : partenaire, feux
    let mh = '';
    const mark = (x, z, cls) => {
      let a = Math.atan2(x - P.pos.x, -(z - P.pos.z)) * 180 / Math.PI; a = (a + 360) % 360;
      for (const k of [0, 360, 720]) mh += `<span class="m ${cls}" style="left:${(a + k) * 2}px"></span>`;
    };
    for (const [, Pe] of g.net.peers) if (Pe.pres && Pe.pres.p) mark(Pe.pres.p[0], Pe.pres.p[2], 'p');
    for (const F of g.fires.list.values()) if (F.lit && Math.hypot(F.x - P.pos.x, F.z - P.pos.z) > 15) mark(F.x, F.z, '');
    if (mh !== this._mh) { this.marks.innerHTML = mh; this._mh = mh; }
    const d = g.dateLabel();
    const clock = `${d.text} · ${d.clock}${g.envState ? ' · ' + Math.round(g.envState.S.temp - Math.max(0, P.pos.y - 400) * 0.0065) + ' °C' : ''}`;
    if (clock !== this._clock) { $('clock').textContent = clock; this._clock = clock; }
    // états du corps (seulement quand ils comptent)
    const st = g.body.states();
    const key = st.map(s => s.k + s.lvl).join();
    if (key !== this.lastStates) {
      this.lastStates = key;
      $('states').innerHTML = st.map(s => `<div class="st l${s.lvl}"><i><svg viewBox="0 0 24 24">${ICON[s.k]}</svg></i>${esc(s.label)}</div>`).join('');
    }
    const sta = g.body.stamina / 100;
    $('mSta').style.width = (sta * 100) + '%';
    $('meters').classList.toggle('on', sta < 0.95 || P.sprinting);
    $('frost').style.opacity = clamp((36.4 - g.body.temp) / 1.6, 0, 1);
    $('vign').style.background = g.body.health < 35 ? `radial-gradient(ellipse at center,transparent 45%,rgba(90,10,5,${(35 - g.body.health) / 60}) 100%)` : '';
    const wt = g.inv.weight();
    const wl = wt.toFixed(1) + ' kg';
    if (wl !== this._wl) { $('bagW').textContent = wl; $('bagW').style.color = wt > CAPACITY ? '#ffb39a' : ''; this._wl = wl; }
  }
  setContext(acts, main, target) {
    const key = acts.map(a => a.label + (a.minor ? 'm' : '') + (a.dim ? 'd' : '')).join('|');
    if (key !== this._ctx) {
      this._ctx = key;
      const kb = this.app.input.touch ? ['', '', ''] : ['E', 'R', 'T'];
      $('ctx').innerHTML = acts.map((a, i) => `<button data-i="${i}" class="${a.minor ? 'minor' : ''} ${a.dim ? 'dim' : ''}">${kb[i] ? `<kbd>${kb[i]}</kbd>` : ''}${esc(a.label)}</button>`).join('');
    }
    const ml = main ? main.label : (this.g.held ? '—' : 'Mains');
    if (ml !== this._ml) { $('actL').textContent = ml; this._ml = ml; }
    $('b-act').classList.toggle('dim', !main || !!main.dim);
    let nm = '';
    if (target) {
      if (target.kind === 'tree') nm = SPECIES[target.t.sp].name;
      else if (target.kind === 'pick') nm = PICK[target.p.type].label;
      else if (target.kind === 'log') nm = 'Tronc couché';
      else if (target.kind === 'water') nm = 'Eau';
      else if (target.kind === 'named' || target.kind === 'ground') nm = target.name;
      else if (target.items) nm = 'Objets au sol';
      else if (target.type) nm = PIECES[target.type].name;
    }
    $('cross').classList.toggle('t', !!target);
    if (nm !== this._nm) { $('tname').textContent = nm; $('tname').classList.toggle('on', !!nm); this._nm = nm; }
  }
  heldChanged() {
    const h = this.g.held;
    $('tool').innerHTML = h ? this.img(h) : '<span class="e">mains</span>';
  }
  invChanged() { if (this.bookOpen) this.render(); this.heldChanged(); }
  journalChanged() { if (this.bookOpen && this.tab === 'recit') this.render(); }
  toast(text) {
    const t = document.createElement('div'); t.className = 'toast'; t.textContent = text;
    this.pushToast(t);
  }
  gain(id, n) {
    const t = document.createElement('div'); t.className = 'toast g';
    t.innerHTML = `${this.img(id)}<span>+${n} ${esc(ITEMS[id].name)}</span>`;
    this.pushToast(t);
  }
  pushToast(t) {
    const box = $('toasts');
    box.appendChild(t);
    while (box.children.length > 5) box.firstChild.remove();
    setTimeout(() => t.classList.add('out'), 3200);
    setTimeout(() => t.remove(), 4300);
  }
  place(name) {
    const P = $('place'); $('placeA').textContent = name;
    P.classList.remove('on'); void P.offsetWidth; P.classList.add('on');
    clearTimeout(this._pl); this._pl = setTimeout(() => P.classList.remove('on'), 5000);
  }
  flash() { const f = $('flash'); f.style.transition = 'none'; f.style.opacity = 1; requestAnimationFrame(() => { f.style.transition = 'opacity .9s'; f.style.opacity = 0; }); }
  progress(label, v) {
    const p = $('prog');
    if (label === null) { p.classList.remove('on'); return; }
    p.classList.add('on'); $('progL').textContent = label; $('progB').style.width = clamp(v, 0, 1) * 100 + '%';
  }
  sequence(kind) {
    const f = $('fade');
    this.seqKind = kind;
    if (kind === 'sleep') { f.classList.add('on'); $('fadeA').textContent = 'Tu dors'; $('fadeBtn').textContent = 'Se lever'; $('fadeBtn').classList.remove('hide'); }
    else if (kind === 'dead') { f.classList.add('on'); $('fadeA').textContent = 'Tu t’es effondré'; $('fadeB').textContent = 'Tes affaires sont restées sur place.'; $('fadeBtn').textContent = 'Revenir à la vie'; $('fadeBtn').classList.add('hide'); setTimeout(() => $('fadeBtn').classList.remove('hide'), 5000); }
    else { f.classList.remove('on'); $('fadeB').textContent = ''; }
    if (kind === 'firebow' || kind === 'blow') this.progress(kind === 'firebow' ? 'Friction : maintiens l’action' : 'Souffle sur la braise', 0);
    if (!kind) this.progress(null);
  }
  sleepInfo(d, all) { $('fadeB').textContent = `${d.text} · ${d.clock}${all ? '' : ' — ton partenaire veille encore'}`; }
  buildMode(type, ok) {
    $('buildbar').classList.toggle('hide', !type);
    $('pad').style.opacity = type ? 0.35 : '';
    if (type) $('bName').textContent = PIECES[type].name;
  }
  buildStatus(why, snapped) {
    const w = $('bWhy'); const t = why || (snapped ? 'Aimanté' : 'Prêt');
    if (t !== this._bw) { w.textContent = t; w.classList.toggle('ok', !why); this._bw = t; }
    $('bPlace').disabled = !!why;
  }
  // ------------------------------------------------------------------ carnet
  open(tab) {
    if (tab) this.tab = tab;
    this.bookOpen = true; this.app.input.enabled = false;
    if (document.pointerLockElement) document.exitPointerLock();
    $('book').classList.add('on'); this.g.audio.page();
    this.render();
  }
  close() { this.bookOpen = false; this.chestId = null; if (this.tab === 'coffre') this.tab = 'sac'; this.app.input.enabled = true; $('book').classList.remove('on'); this.g.audio.page(); }
  openChest(id) { this.chestId = id; this.g.audio.creak(0); this.open('coffre'); }
  // coffre partagé : à gauche ce qu'il contient, à droite ton sac ; toucher un objet le fait passer de l'un à l'autre
  pCoffre(el) {
    const g = this.g, C = g.home.chests.get(this.chestId);
    if (!C) { this.tab = 'sac'; return this.pSac(el); }
    const cell = (s, i, side) => `<button class="slot" data-${side}="${i}">${this.img(s.id)}<span class="n">${s.n > 1 ? s.n : ''}</span><span class="nm">${esc(ITEMS[s.id].name)}</span></button>`;
    let h = `<h2>Coffre</h2><div class="sub">Partagé avec ton partenaire. Touche un objet pour le déplacer (un seul ; maintiens Maj ou touche deux fois pour tout).</div>`;
    h += `<div class="chest"><div><h3>Dans le coffre</h3><div class="grid">${C.items.map((s, i) => cell(s, i, 'c')).join('') || '<p class="sub">Vide.</p>'}</div></div>`;
    h += `<div><h3>Ton sac · ${g.inv.weight().toFixed(1)} kg</h3><div class="grid">${g.inv.slots.map((s, i) => cell(s, i, 'b')).join('') || '<p class="sub">Vide.</p>'}</div></div></div>`;
    el.innerHTML = h;
    const all = (e, b) => { const now = performance.now(), dbl = this._lastTap && this._lastTap.el === b.dataset.c + '|' + b.dataset.b && now - this._lastTap.t < 400; this._lastTap = { el: b.dataset.c + '|' + b.dataset.b, t: now }; return e.shiftKey || dbl; };
    el.querySelectorAll('[data-c]').forEach(b => b.addEventListener('click', (e) => { const i = +b.dataset.c, it = C.items[i]; if (!it) return; g.home.take(this.chestId, i, all(e, b) ? it.n : 1); this.render(); }));
    el.querySelectorAll('[data-b]').forEach(b => b.addEventListener('click', (e) => { const sl = g.inv.slots[+b.dataset.b]; if (!sl) return; g.home.put(this.chestId, sl, all(e, b) ? sl.n : 1); this.render(); }));
  }
  render() {
    $('tabs').querySelectorAll('button[data-t]').forEach(b => b.classList.toggle('on', b.dataset.t === this.tab));
    const el = $('pages');
    const fn = { coffre: this.pCoffre, sac: this.pSac, fab: this.pFab, bat: this.pBat, carte: this.pCarte, corps: this.pCorps, recit: this.pRecit, opt: this.pOpt }[this.tab];
    fn.call(this, el);
  }
  pSac(el) {
    const g = this.g, inv = g.inv, w = inv.weight();
    const slots = inv.slots;
    let h = `<h2>Sac</h2><div class="sub">Ce que tu portes. Au-delà de ${CAPACITY} kg, tu ralentis ; ${MAX_LOAD} kg au plus.</div>`;
    h += `<div class="wbar">${w.toFixed(1)} kg<div class="b"><i class="${w > CAPACITY ? 'o' : ''}" style="width:${Math.min(100, w / MAX_LOAD * 100)}%"></i></div></div>`;
    // vêtements portés : une couche par emplacement, isolation et imperméabilité cumulées
    const ins = g.insulation();
    h += `<div class="worn"><div class="wh">Sur toi <small>· isolation +${ins.ins.toFixed(1)} °C · imperméable ${Math.round(ins.wp * 100)} %</small></div><div class="wl">` + WEAR_SLOTS.map(k => {
      const id = g.worn[k];
      return `<button class="wslot ${id ? 'on' : ''}" data-w="${k}" ${id ? '' : 'disabled'}>${id ? this.img(id) : '<span class="e"></span>'}<span class="nm">${esc(id ? ITEMS[id].name : SLOT_NAMES[k])}</span>${id ? '<span class="x">Retirer</span>' : ''}</button>`;
    }).join('') + '</div></div>';
    if (!slots.length) h += `<p class="sub">Vide. Ramasse des branches, des pierres, des orties…</p>`;
    h += '<div class="grid">' + slots.map((s, i) => {
      const it = ITEMS[s.id];
      return `<button class="slot ${this.sel === i ? 'sel' : ''}" data-i="${i}">${this.img(s.id)}<span class="n">${s.n > 1 ? s.n : ''}</span><span class="nm">${esc(it.name)}</span>${it.tool ? `<span class="dur"><i style="width:${s.dur / it.dur * 100}%"></i></span>` : ''}</button>`;
    }).join('') + '</div>';
    const s = slots[this.sel];
    if (s) {
      const it = ITEMS[s.id];
      h += `<div class="detail">${this.img(s.id)}<div class="tx"><b>${esc(it.name)}</b>${esc(it.desc || '')}<br><small>${it.w} kg${it.wear ? ' · ' + SLOT_NAMES[it.wear.slot].toLowerCase() + ', +' + it.wear.ins + ' °C' : ''}${s.t !== undefined && it.spoil ? ' · ' + this.fresh(s, it) : ''}${it.food ? ' · ' + it.food + ' kcal' : ''}${it.fuel ? ' · brûle ' + it.fuel + ' min' : ''}${it.tool ? ' · usure ' + s.dur + '/' + it.dur : ''}</small></div><div>`;
      if (it.tool && !it.passive) h += `<button class="act p" data-a="equip">${g.held === s.id ? 'Ranger' : 'Prendre en main'}</button>`;
      if (it.food) h += `<button class="act p" data-a="eat">Manger</button>`;
      if (it.drink && !it.food) h += `<button class="act p" data-a="eat">Boire</button>`;
      if (it.wear) h += `<button class="act p" data-a="wear">${g.worn[it.wear.slot] ? 'Porter à la place' : 'Porter'}</button>`;
      if (it.heal) h += `<button class="act p" data-a="heal" ${g.body.bleed > 0.01 || g.body.health < 100 ? '' : 'disabled'}>Panser</button>`;
      h += `<button class="act" data-a="drop">Poser au sol</button>`;
      if (s.n > 1) h += `<button class="act" data-a="dropall">Tout poser</button>`;
      h += '</div></div>';
    }
    el.innerHTML = h;
    el.querySelectorAll('.slot').forEach(b => b.addEventListener('click', () => { this.sel = +b.dataset.i; this.g.audio.click(); this.render(); }));
    el.querySelectorAll('.wslot.on').forEach(b => b.addEventListener('click', () => { g.unwear(b.dataset.w); this.sel = null; this.render(); }));
    el.querySelectorAll('.act').forEach(b => b.addEventListener('click', () => {
      const s = g.inv.slots[this.sel]; if (!s) return;
      const a = b.dataset.a, P = g.player.pos;
      if (a === 'equip') g.equip(g.held === s.id ? null : s.id);
      if (a === 'eat') { g.eat(s.id); this.close(); }
      if (a === 'wear') { g.wearItem(s.id); this.sel = null; }
      if (a === 'heal') { g.bandage(); this.close(); }
      if (a === 'drop' || a === 'dropall') {
        const n = a === 'drop' ? 1 : s.n, id = s.id;
        if (ITEMS[id].tool) { g.inv.removeSlot(s); } else g.inv.remove(id, n);
        if (g.held === id && !g.inv.count(id)) g.equip(null);
        const x = P.x - Math.sin(g.player.yaw) * 1.2, z = P.z - Math.cos(g.player.yaw) * 1.2;
        g.dropItems([{ id, n }], x, g.world.height(x, z), z);
        this.sel = null;
      }
      this.render();
    }));
  }
  fresh(s, it) {
    const left = it.spoil - (this.g.time - s.t);
    if (left < 0) return 'gâté';
    const h = left / 3600;
    return h < 1 ? 'se gâte dans l’heure' : h < 48 ? 'se garde ' + Math.round(h) + ' h' : 'se garde ' + Math.round(h / 24) + ' j';
  }
  needHTML(need, tools) {
    const inv = this.g.inv;
    let h = Object.entries(need).map(([k, n]) => `<span class="${inv.count(k) >= n ? '' : 'no'}">${this.img(k)}${n} ${esc(ITEMS[k].name.toLowerCase())} <i>(${inv.count(k)})</i></span>`).join('');
    if (tools) h += tools.map(t => `<span class="${inv.count(t) ? '' : 'no'}">${this.img(t)}avec ${esc(ITEMS[t].name.toLowerCase())}</span>`).join('');
    return h;
  }
  pFab(el) {
    const g = this.g;
    let h = `<h2>Fabriquer</h2><div class="sub">Tout se fait à la main, avec ce que la montagne donne.</div>`;
    for (const r of RECIPES) {
      const fire = r.near === 'fire', fireOk = !fire || !!g.nearFire();
      const reqOk = !r.req || g.industry.reqOk(r.req);
      if (r.req && !reqOk && !g.inv.count('fer') && r.need.fer) continue; // recettes de forge cachées tant qu'on n'a ni forge ni fer
      const ok = g.inv.has(r.need) && (!r.tools || r.tools.every(t => g.inv.count(t))) && fireOk && reqOk;
      const nm = r.upgrade === 'pic' ? 'Pioche de fer' : r.upgrade ? ITEMS[r.out].name.replace(/de (pierre|silex)/, 'à lame de fer') : ITEMS[r.out].name;
      h += `<div class="rec">${this.img(r.out)}<div class="tx"><b>${esc(nm)}${r.n > 1 ? ' ×' + r.n : ''}</b><div class="need">${this.needHTML(r.need, r.tools)}${fire ? `<span class="${fireOk ? '' : 'no'}">🔥 près d’un feu allumé</span>` : ''}${r.req ? `<span class="${reqOk ? '' : 'no'}">⚒ forge du hameau</span>` : ''}</div></div><button class="act p" data-r="${r.id}" ${ok ? '' : 'disabled'}>${r.upgrade ? 'Forger' : 'Fabriquer'} · ${r.time} s</button></div>`;
    }
    el.innerHTML = h;
    el.querySelectorAll('[data-r]').forEach(b => b.addEventListener('click', () => {
      const r = RECIPES.find(x => x.id === b.dataset.r);
      if (g.craftItem(r)) this.close();
    }));
  }
  pBat(el) {
    const g = this.g;
    let h = `<h2>Construire</h2><div class="sub">Pose libre ; les pièces s’aimantent entre elles. Abats et débite des arbres pour les rondins.</div>`;
    for (const [k, p] of Object.entries(PIECES)) {
      const lock = g.industry.unlocked(k), need = g.pieceNeed(k);
      if (lock && p.elec && g.destiny.era < 1) continue; // l'électricité n'apparaît qu'une fois l'époque des pionniers passée
      const ok = !lock && g.inv.has(need);
      h += `<div class="rec"><div class="tx"><b>${p.elec ? '⚡ ' : ''}${esc(p.name)}</b><div style="font-size:13.5px;font-style:italic;opacity:.75">${esc(p.desc)}</div><div class="need">${this.needHTML(need)}${lock ? `<span class="no">🔒 ${esc(lock)}</span>` : ''}</div></div><button class="act ${ok ? 'p' : ''}" data-b="${k}" ${lock ? 'disabled' : ''}>${lock ? 'Verrouillé' : ok ? 'Placer' : 'Voir l’emprise'}</button></div>`;
    }
    el.innerHTML = h;
    el.querySelectorAll('[data-b]').forEach(b => b.addEventListener('click', () => { this.close(); g.enterBuild(b.dataset.b); }));
  }
  // ------------------------------------------------------------------ carte dessinée : tuiles de relief calculées à la demande,
  // brouillard des zones parcourues, trace des pas, zoom 2 / 5 / 20 km, glisser pour déplacer, pincer pour zoomer.
  pCarte(el) {
    const P = this.g.player.pos;
    const m = this.mapV || (this.mapV = { z: 0, cx: P.x, cz: P.z, follow: true });
    if (m.follow) { m.cx = P.x; m.cz = P.z; }
    el.innerHTML = `<h2>Carte</h2><div class="sub">Dessinée au fil de tes pas. Seuls les lieux parcourus y figurent.</div>
      <div id="mapwrap"><canvas id="mapc" width="900" height="900"></canvas>
        <div id="mapz"><button data-z="-1" aria-label="Zoomer">+</button><button data-z="1" aria-label="Dézoomer">−</button><button data-z="0" aria-label="Recentrer">⌖</button></div></div>
      <div class="legend"><span><i class="lg me"></i>toi</span><span><i class="lg tr"></i>tes pas</span><span><i class="lg pa"></i>partenaire</span><span><i class="lg fi"></i>feu</span><span><i class="lg bu"></i>construction</span><span><i class="lg ab"></i>abri sous roche</span></div>`;
    const cv = $('mapc');
    el.querySelectorAll('#mapz button').forEach(bt => bt.addEventListener('click', () => {
      const d = +bt.dataset.z; this.g.audio.click();
      if (d === 0) { m.follow = true; m.cx = P.x; m.cz = P.z; } else m.z = clamp(m.z + d, 0, MAPZ.length - 1);
      this.drawMap(cv);
    }));
    // glisser / pincer / molette
    const pts = new Map(); let pinch0 = 0, zoom0 = 0;
    const span = () => MAPZ[m.z].span;
    cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); if (pts.size === 2) { const [a1, a2] = [...pts.values()]; pinch0 = Math.hypot(a1[0] - a2[0], a1[1] - a2[1]); zoom0 = m.z; } });
    cv.addEventListener('pointermove', (e) => {
      const q = pts.get(e.pointerId); if (!q) return;
      if (pts.size === 1) {
        const k = span() / cv.clientWidth;
        m.cx -= (e.clientX - q[0]) * k; m.cz -= (e.clientY - q[1]) * k; m.follow = false;
        m.cx = clamp(m.cx, BOUNDS.x0, BOUNDS.x1); m.cz = clamp(m.cz, BOUNDS.z0, BOUNDS.z1);
        pts.set(e.pointerId, [e.clientX, e.clientY]); this.drawMap(cv, true);
      } else if (pts.size === 2) {
        pts.set(e.pointerId, [e.clientX, e.clientY]);
        const [a1, a2] = [...pts.values()], d = Math.hypot(a1[0] - a2[0], a1[1] - a2[1]);
        const nz = clamp(zoom0 + (d > pinch0 * 1.6 ? -1 : d < pinch0 / 1.6 ? 1 : 0), 0, MAPZ.length - 1);
        if (nz !== m.z) { m.z = nz; this.drawMap(cv); }
      }
    });
    const up = (e) => { pts.delete(e.pointerId); };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', (e) => { e.preventDefault(); e.stopPropagation(); const nz = clamp(m.z + (e.deltaY > 0 ? 1 : -1), 0, MAPZ.length - 1); if (nz !== m.z) { m.z = nz; this.drawMap(cv); } }, { passive: false });
    cv.addEventListener('dblclick', () => { m.follow = true; m.cx = P.x; m.cz = P.z; this.drawMap(cv); });
    this.drawMap(cv);
  }
  // Une tuile de relief : ombrage, lavis de forêt, éboulis, neige, eau, courbes de niveau (équidistance selon le zoom).
  mapTile(z, ti, tj) {
    const key = z + ':' + ti + ':' + tj;
    const C = this._tiles || (this._tiles = new Map());
    if (C.has(key)) { const t = C.get(key); C.delete(key); C.set(key, t); return t; }
    const L = MAPZ[z], T = L.tile, n = TILE_RES, s = T / n, W = this.g.world;
    const x0 = ti * T, z0 = tj * T, n2 = n + 2;
    const H = new Float32Array(n2 * n2);
    for (let j = 0; j < n2; j++) for (let i = 0; i < n2; i++) {
      const wx = clamp(x0 + (i - 0.5) * s, BOUNDS.x0, BOUNDS.x1), wz = clamp(z0 + (j - 0.5) * s, BOUNDS.z0, BOUNDS.z1);
      H[j * n2 + i] = W.height(wx, wz, false);
    }
    const c = document.createElement('canvas'); c.width = c.height = n;
    const x = c.getContext('2d'), img = x.createImageData(n, n), D = img.data;
    const ci = L.ci;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = (j + 1) * n2 + i + 1, h = H[k];
      const wx = x0 + (i + 0.5) * s, wz = z0 + (j + 0.5) * s;
      const out = wx < BOUNDS.x0 || wx > BOUNDS.x1 || wz < BOUNDS.z0 || wz > BOUNDS.z1;
      const hx = (H[k + 1] - H[k - 1]) / (2 * s), hz = (H[k + n2] - H[k - n2]) / (2 * s);
      const sl = Math.hypot(hx, hz);
      // lumière rasante du nord-ouest, comme les cartes d'état-major
      let shade = clamp(0.9 - (hx * 0.7 + hz * 0.7) * 0.55 - sl * 0.08, 0.42, 1.1);
      let r = 233, g = 223, b = 196;
      const wl = W.waterLevel(wx, wz);
      if (h > 2150) { const sn = clamp((h - 2150) / 120, 0, 1); r += (247 - r) * sn; g += (245 - g) * sn; b += (239 - b) * sn; }
      if (sl > 0.75 && h > 900) { r -= 18; g -= 18; b -= 12; }       // falaises, éboulis
      const f = W.forest(wx, wz, h, sl);
      if (f > 0.3 && h < 2050) { const fw = clamp((f - 0.3) / 0.4, 0, 1); r -= 30 * fw; g -= 14 * fw; b -= 40 * fw; }
      r *= shade; g *= shade; b *= shade * 0.98;
      const c0 = Math.floor(h / ci), c1 = Math.floor(H[k + 1] / ci), c2 = Math.floor(H[k + n2] / ci);
      if (c0 !== c1 || c0 !== c2) { const idx = Math.max(c0, c1, c2) % 5 === 0; const mm = idx ? 0.58 : 0.8; r = r * mm + 40 * (1 - mm); g = g * mm + 24 * (1 - mm); b = b * mm + 8 * (1 - mm); }
      if (wl > h + 0.05) {
        const dp = clamp((wl - h) / 12, 0, 1), dd = clamp((wl - h - 12) / 50, 0, 1);   // lavis bathymétrique en mer
        r = 150 - 40 * dp - 38 * dd; g = 178 - 34 * dp - 30 * dd; b = 184 - 24 * dp - 6 * dd;
      }
      if (out) { r = 214; g = 202; b = 175; }
      const o = (j * n + i) * 4; D[o] = r; D[o + 1] = g; D[o + 2] = b; D[o + 3] = 255;
    }
    x.putImageData(img, 0, 0);
    C.set(key, c);
    if (C.size > 64) C.delete(C.keys().next().value);
    return c;
  }
  drawMap(cv, quick) {
    if (!cv || !this.bookOpen || this.tab !== 'carte') return;
    const g = this.g, m = this.mapV, L = MAPZ[m.z], N = cv.width, x = cv.getContext('2d');
    const sp = L.span, k = N / sp;                 // pixels par mètre
    const wx0 = m.cx - sp / 2, wz0 = m.cz - sp / 2;
    const toP = (wx, wz) => [(wx - wx0) * k, (wz - wz0) * k];
    // 1) relief : tuiles visibles (calculées au plus 4 par appel ; les autres au prochain cadre)
    const rel = this._relC || (this._relC = document.createElement('canvas')); rel.width = rel.height = N;
    const rx = rel.getContext('2d'); rx.fillStyle = '#e6dabb'; rx.fillRect(0, 0, N, N);
    rx.imageSmoothingEnabled = true; rx.imageSmoothingQuality = 'high';
    const T = L.tile, i0 = Math.floor(wx0 / T), i1 = Math.floor((wx0 + sp) / T), j0 = Math.floor(wz0 / T), j1 = Math.floor((wz0 + sp) / T);
    let built = 0, missing = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const key = m.z + ':' + i + ':' + j;
      if (!(this._tiles && this._tiles.has(key)) && built >= (quick ? 1 : 4)) { missing++; continue; }
      if (!(this._tiles && this._tiles.has(key))) built++;
      const t = this.mapTile(m.z, i, j), [px, pz] = toP(i * T, j * T);
      rx.drawImage(t, px - 0.5, pz - 0.5, T * k + 1, T * k + 1);
    }
    // rivières à l'encre (par-dessus le lavis)
    rx.strokeStyle = 'rgba(38,78,98,.9)'; rx.lineCap = 'round'; rx.lineJoin = 'round';
    rx.lineWidth = Math.max(1.4, 18 * k); rx.beginPath();
    for (let z = -7400; z <= 6100; z += 25) { const [px, pz] = toP(riverX(z), z); z === -7400 ? rx.moveTo(px, pz) : rx.lineTo(px, pz); }
    for (let z = 9300; z <= 11000; z += 25) { const [px, pz] = toP(riverX(z), z); z === 9300 ? rx.moveTo(px, pz) : rx.lineTo(px, pz); }   // la Claire, du lac à l'estuaire
    rx.stroke();
    rx.lineWidth = Math.max(1, 7 * k); rx.beginPath();
    const tx0 = riverX(tribZ(0)) + 40;
    for (let tx = tx0; tx <= 6600; tx += 25) { const [px, pz] = toP(tx, tribZ(tx)); tx === tx0 ? rx.moveTo(px, pz) : rx.lineTo(px, pz); }
    rx.stroke();
    // 2) brouillard : masque flou des cellules parcourues, découpé dans le relief
    const EN = EXP_N, cell = MAP.size / EN;
    const fog = this._fogC || (this._fogC = document.createElement('canvas')); fog.width = fog.height = EN;
    const fx = fog.getContext('2d'), fi = fx.createImageData(EN, EN), E = g.explored;
    for (let i = 0; i < EN * EN; i++) fi.data[i * 4 + 3] = E[i] ? 255 : 0;
    fx.putImageData(fi, 0, 0);
    const msk = this._mskC || (this._mskC = document.createElement('canvas')); msk.width = msk.height = N;
    const mx = msk.getContext('2d'); mx.clearRect(0, 0, N, N);
    mx.imageSmoothingEnabled = true; mx.filter = `blur(${Math.max(4, cell * k * 0.7).toFixed(1)}px)`;
    const [fpx, fpz] = toP(MAP.x0, MAP.z0); mx.drawImage(fog, fpx, fpz, MAP.size * k, MAP.size * k); mx.filter = 'none';
    mx.globalCompositeOperation = 'source-in'; mx.drawImage(rel, 0, 0); mx.globalCompositeOperation = 'source-over';
    // 3) papier vierge, quadrillage kilométrique, puis la partie dessinée
    x.fillStyle = '#e8dcc0'; x.fillRect(0, 0, N, N);
    const km = sp > 6000 ? 2000 : 1000;
    x.strokeStyle = 'rgba(60,40,20,.09)'; x.lineWidth = 1;
    for (let gx = Math.ceil(wx0 / km) * km; gx < wx0 + sp; gx += km) { const [px] = toP(gx, 0); x.beginPath(); x.moveTo(px, 0); x.lineTo(px, N); x.stroke(); }
    for (let gz = Math.ceil(wz0 / km) * km; gz < wz0 + sp; gz += km) { const [, pz] = toP(0, gz); x.beginPath(); x.moveTo(0, pz); x.lineTo(N, pz); x.stroke(); }
    x.drawImage(msk, 0, 0);
    // 4) trace des pas : tirets à l'encre rouille
    const tr = g.trail;
    if (tr && tr.length > 2) {
      x.strokeStyle = 'rgba(140,59,34,.75)'; x.lineWidth = 2.2; x.setLineDash([7, 6]); x.beginPath();
      let pen = false, lx = 0, lz = 0;
      for (let i = 0; i < tr.length; i += 2) {
        const [px, pz] = toP(tr[i], tr[i + 1]);
        const jump = i > 0 && Math.hypot(tr[i] - lx, tr[i + 1] - lz) > 400;   // téléportation / reprise de partie
        if (!pen || jump) x.moveTo(px, pz); else x.lineTo(px, pz);
        pen = true; lx = tr[i]; lz = tr[i + 1];
      }
      const [px, pz] = toP(g.player.pos.x, g.player.pos.z); x.lineTo(px, pz);
      x.stroke(); x.setLineDash([]);
    }
    // 5) lieux découverts
    x.textAlign = 'center'; x.textBaseline = 'middle';
    for (const p of PLACES) {
      if (!g.isExplored(p.x, p.z)) continue;
      const [px, pz] = toP(p.x, p.z); if (px < -200 || pz < -40 || px > N + 200 || pz > N + 40) continue;
      x.font = `italic ${m.z === 2 ? 17 : 22}px Georgia`;
      x.fillStyle = 'rgba(232,220,192,.75)'; const w = x.measureText(p.name).width; x.fillRect(px - w / 2 - 6, pz - 13, w + 12, 26);
      x.fillStyle = 'rgba(40,28,16,.88)'; x.fillText(p.name, px, pz);
    }
    // 6) constructions, feux, partenaire
    for (const S of g.build.list.values()) {
      const [px, pz] = toP(S.x, S.z);
      if (S.type === 'foyer') { x.fillStyle = '#8c3b22'; x.beginPath(); x.moveTo(px, pz - 8); x.lineTo(px + 7, pz + 5); x.lineTo(px - 7, pz + 5); x.closePath(); x.fill(); }
      else { x.fillStyle = '#2a2218'; x.fillRect(px - 4, pz - 4, 8, 8); }
    }
    // abris sous roche déjà découverts (cellule explorée) : petite arche
    for (const sh of g.shelters.cells.values()) {
      if (!sh || !g.isExplored(sh.x, sh.z)) continue;
      const [px, pz] = toP(sh.x, sh.z); if (px < -10 || pz < -10 || px > N + 10 || pz > N + 10) continue;
      x.strokeStyle = '#4a4036'; x.lineWidth = 3; x.beginPath(); x.arc(px, pz + 4, 8, Math.PI, 0); x.stroke();
      x.fillStyle = '#4a4036'; x.fillRect(px - 9, pz + 3, 18, 2.5);
    }
    for (const [, Pe] of g.net.peers) if (Pe.pres && Pe.pres.p) {
      const [px, pz] = toP(Pe.pres.p[0], Pe.pres.p[2]);
      x.fillStyle = '#2f5f8a'; x.beginPath(); x.arc(px, pz, 8, 0, 7); x.fill(); x.strokeStyle = '#e8dcc0'; x.lineWidth = 2; x.stroke();
    }
    // 7) toi : flèche orientée (ou repère au bord si hors cadre)
    const P = g.player, [ppx, ppz] = toP(P.pos.x, P.pos.z);
    const inside = ppx > 14 && ppz > 14 && ppx < N - 14 && ppz < N - 14;
    x.save(); x.translate(clamp(ppx, 18, N - 18), clamp(ppz, 18, N - 18));
    if (inside) { x.rotate(-P.yaw); x.fillStyle = '#8c3b22'; x.strokeStyle = '#efe4c8'; x.lineWidth = 2.5; x.beginPath(); x.moveTo(0, -16); x.lineTo(10, 11); x.lineTo(0, 5); x.lineTo(-10, 11); x.closePath(); x.stroke(); x.fill(); }
    else { x.fillStyle = '#8c3b22'; x.beginPath(); x.arc(0, 0, 9, 0, 7); x.fill(); }
    x.restore();
    // 8) cartouche : nord, échelle, altitude
    x.fillStyle = 'rgba(40,28,16,.85)'; x.strokeStyle = 'rgba(40,28,16,.85)'; x.textAlign = 'center';
    x.font = '600 24px Georgia'; x.fillText('N', N - 44, 40);
    x.lineWidth = 2; x.beginPath(); x.moveTo(N - 44, 56); x.lineTo(N - 44, 102); x.stroke();
    x.beginPath(); x.moveTo(N - 44, 54); x.lineTo(N - 50, 68); x.lineTo(N - 38, 68); x.closePath(); x.fill();
    const sb = L.bar, sw = sb * k;
    x.lineWidth = 3; x.beginPath(); x.moveTo(34, N - 34); x.lineTo(34 + sw, N - 34); x.stroke();
    x.lineWidth = 2; for (const t of [0, 0.5, 1]) { x.beginPath(); x.moveTo(34 + sw * t, N - 42); x.lineTo(34 + sw * t, N - 26); x.stroke(); }
    x.font = 'italic 19px Georgia'; x.textAlign = 'left';
    x.fillText(sb >= 1000 ? (sb / 1000) + ' km' : sb + ' m', 34, N - 52);
    x.textAlign = 'right'; x.font = 'italic 18px Georgia';
    x.fillText(`Altitude ${Math.round(P.pos.y)} m · courbes ${L.ci} m`, N - 30, N - 30);
    if (missing) requestAnimationFrame(() => this.drawMap(cv, quick));
  }
  pCorps(el) {
    const b = this.g.body, e = this.g.envState ? this.g.envState.env : null;
    const G = (name, val, pct, cls, note) => `<div class="gauge"><div class="h">${name}<span>${val}</span></div><div class="b"><i class="${cls}" style="width:${clamp(pct, 0, 100)}%"></i></div><p>${note}</p></div>`;
    const kp = b.kcal / KCAL_MAX * 100;
    const lvl = (v) => v < 15 ? 'd' : v < 35 ? 'w' : '';
    const tp = clamp((b.temp - 33) / 4.2 * 100, 0, 100);
    el.innerHTML = `<h2>Corps</h2><div class="sub">Ressenti : ${Math.round(b.feel)} °C${e && e.shelter ? ' · à l’abri' : ''}${e && e.fire > 1 ? ' · près du feu' : ''}</div><div class="body">
      ${G('Santé', Math.round(b.health) + ' %', b.health, lvl(b.health), b.health < 40 ? 'Repos, chaleur, nourriture et eau la font remonter.' : 'Tu tiens debout.')}
      ${G('Réserves', Math.round(b.kcal) + ' kcal', kp, lvl(kp), kp < 25 ? 'Le ventre creux, chaque effort coûte double.' : 'L’effort et le froid brûlent tes réserves.')}
      ${G('Hydratation', Math.round(b.water) + ' %', b.water, lvl(b.water), 'L’eau courante est sûre ; l’eau du marais, beaucoup moins.')}
      ${G('Chaleur', b.temp.toFixed(1) + ' °C', tp, b.temp < 35 ? 'd' : b.temp < 36.2 ? 'w' : '', (b.temp < 36.2 ? 'Tu as froid. Feu, abri, vêtements secs.' : 'Ta laine te garde au chaud.') + ' Confort sous ' + Math.round(b.comfort ?? 13) + ' °C ressentis' + (this.g.insulation().n ? ' grâce à tes vêtements.' : ' — des peaux tannées feraient mieux.'))}
      ${b.bleed > 0.01 ? G('Saignement', b.bleed > 0.5 ? 'fort' : 'léger', b.bleed * 100, b.bleed > 0.5 ? 'd' : 'w', b.bleed > 0.35 ? 'La plaie ne se refermera pas seule : un pansement, vite.' : 'Une petite plaie ; elle se refermera. Un pansement aiderait.') : ''}
      ${G('Énergie', Math.round(b.energy) + ' %', b.energy, lvl(b.energy), 'Dormir sur un lit de branchages la restaure.')}
      ${G('Humidité', Math.round(b.wet * 100) + ' %', b.wet * 100, b.wet > 0.6 ? 'w' : '', 'Mouillé, tu perds ta chaleur bien plus vite.')}
    </div>`;
  }
  pRecit(el) {
    const J = this.g.journal;
    el.innerHTML = `<h2>Récit</h2><div class="sub">Ton journal, écrit au fil des jours.</div><div class="jr">${J.slice().reverse().map(e => `<div class="e"><small>${esc(e.d)}</small>${esc(e.text)}</div>`).join('')}</div>`;
  }
  pOpt(el) {
    const a = this.app, q = a.qualityName;
    el.innerHTML = `<h2>Réglages</h2><div class="sub">${a.input.touch ? 'Gauche : se déplacer (pousser loin = courir). Droite : regarder.' : 'ZQSD/WASD, souris, clic : action, E/R/T : actions proches, Tab : carnet, X : outil, Maj : courir, C : s’accroupir.'}</div>
      <div class="sett">
        <label>Qualité<div class="seg">${['auto', 'basse', 'moyenne', 'haute'].map(k => `<button data-q="${k}" class="${q === k ? 'on' : ''}">${k}</button>`).join('')}</div></label>
        <label>Sensibilité du regard<input type="range" id="sens" min="0.4" max="2" step="0.05" value="${a.input.sens}"></label>
        <label>Volume<input type="range" id="vol" min="0" max="1" step="0.05" value="${a.audio.vol}"></label>
        <label>Partie<span>${this.g.net.mode === 'solo' ? 'en solitaire' : 'à deux · code ' + esc(this.g.net.code) + (this.g.net.mode === 'room' ? ' (salle claude.ai)' : ' (connexion directe)')}</span></label>
        <label>Mesures<span id="perf"></span></label>
        <div><button class="act p" id="saveNow">Sauvegarder</button><button class="act" id="toMenu">Quitter vers le menu</button></div>
      </div>`;
    el.querySelectorAll('[data-q]').forEach(b => b.addEventListener('click', () => { a.setQuality(b.dataset.q); this.render(); }));
    $('sens').addEventListener('input', (e) => { a.input.sens = +e.target.value; a.prefs({ sens: a.input.sens }); });
    $('vol').addEventListener('input', (e) => { a.audio.vol = +e.target.value; a.prefs({ vol: a.audio.vol }); });
    $('saveNow').addEventListener('click', () => { this.toast(this.g.save(true) ? 'Partie sauvegardée' : 'Sauvegarde impossible ici'); });
    $('toMenu').addEventListener('click', () => { this.g.save(); location.reload(); });
    const pf = () => { const p = $('perf'); if (!p) return; p.textContent = `${a.fps.toFixed(0)} i/s · rendu ×${a.pixelRatio.toFixed(2)} · ${this.g.veg.stats ? this.g.veg.stats.trees : 0} arbres`; if (this.bookOpen && this.tab === 'opt') setTimeout(pf, 500); };
    pf();
  }
}
