// WILDERNESS — paysage sonore entièrement synthétisé (Web Audio) : vent en rafales, pluie et toit, rivière et cascade,
// oiseaux, grillons, chouette, loups lointains, feu crépitant, pas selon le sol, hache, craquement et chute d'arbre…
export class Audio {
  constructor() { this.ctx = null; this.on = false; this.vol = 0.9; }
  start() {
    if (this.ctx) { const r = this.ctx.resume(); if (r && r.catch) r.catch(() => {}); return; }
    const C = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.mob = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));
    this.master = C.createGain(); this.master.gain.value = this.vol;
    // étouffement global (sous l'eau, tête dans la neige) avant le compresseur
    this.muffle = C.createBiquadFilter(); this.muffle.type = 'lowpass'; this.muffle.frequency.value = 20000; this.muffle.Q.value = 0.5;
    const comp = C.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3;
    this.master.connect(this.muffle); this.muffle.connect(comp); comp.connect(C.destination);
    this.lp = { x: 0, y: 0, z: 0 }; this.hrtf = []; this._at = null; this.absorb = 240;
    // réverbérations de lieu (plein air, sous-bois, abri, grotte) : réponses impulsionnelles synthétisées, fondues selon l'endroit
    this.verbIn = C.createGain(); this.verbIn.gain.value = 0.22;
    this.rooms = {};
    for (const k of ['open', 'forest', 'room', 'cave']) {
      const cv = C.createConvolver(); cv.buffer = this.room(k);
      const g = C.createGain(); g.gain.value = k === 'open' ? 1 : 0;
      this.verbIn.connect(g); g.connect(cv); cv.connect(this.master);
      this.rooms[k] = { cv, g, live: true, idle: 0 };
    }
    this.verb = this.rooms.open.cv;
    // écho des parois : retard filtré, réinjecté, renvoyé depuis la direction de la falaise la plus proche
    this.echoIn = C.createGain(); this.echoIn.gain.value = 0;
    this.echoD = C.createDelay(3.3); this.echoD.delayTime.value = 1.2; this.echoDel = 1.2;
    const ef = C.createBiquadFilter(); ef.type = 'lowpass'; ef.frequency.value = 1700;
    const eh = C.createBiquadFilter(); eh.type = 'highpass'; eh.frequency.value = 180;
    this.echoFb = C.createGain(); this.echoFb.gain.value = 0.24;
    this.echoP = this.panner(!this.mob);
    this.verbIn.connect(this.echoIn); this.echoIn.connect(this.echoD); this.echoD.connect(ef); ef.connect(eh); eh.connect(this.echoFb); this.echoFb.connect(this.echoD);
    eh.connect(this.echoP); this.echoP.connect(this.master);
    this.white = this.noise('white'); this.pink = this.noise('pink'); this.brown = this.noise('brown');
    // nappes
    this.wind = this.bed(this.pink, 'bandpass', 500, 0.6);
    this.windLow = this.bed(this.brown, 'lowpass', 160, 0.7);
    this.leaves = this.bedSt(this.white, 'bandpass', 3600, 0.55);     // feuillage qui bruisse par rafales
    this.needles = this.bedSt(this.pink, 'bandpass', 950, 0.7);       // soupir des résineux
    this.whistle = this.bed(this.pink, 'bandpass', 700, 22);          // le vent siffle sur les arêtes
    this.whistle2 = this.bed(this.pink, 'bandpass', 1050, 26);
    this.rain = this.bed(this.white, 'highpass', 1400, 0.4);
    this.rainRoof = this.bed(this.white, 'bandpass', 700, 1.2);
    this.river = this.bed(this.brown, 'lowpass', 700, 0.5, true);
    this.riverHi = this.bed(this.white, 'bandpass', 1800, 0.8, true);
    this.fall = this.bed(this.brown, 'lowpass', 260, 0.6, true);
    this.fireBed = this.bed(this.brown, 'lowpass', 320, 0.8, true);
    this.surf = this.bed(this.brown, 'lowpass', 480, 0.6, true);      // déferlante : grondement
    this.surfHi = this.bed(this.white, 'highpass', 2300, 0.5, true);  // l'écume qui se retire sur le sable
    this.sea = this.bedSt(this.pink, 'lowpass', 380, 0.6);            // clapotis du large
    this.under = this.bed(this.brown, 'lowpass', 220, 0.5);
    this.caveBed = this.bed(this.brown, 'lowpass', 95, 0.8);          // souffle grave de la galerie
    // chœurs vivants synthétisés une fois (boucles sans couture) : grillons, cigales, grenouilles
    this.crick = this.bedSt(this.loopBuf('crickets'), 'bandpass', 4700, 1.2);
    this.cicada = this.bedSt(this.loopBuf('cicadas'), 'bandpass', 5600, 1.6);
    this.frogs = this.bedSt(this.loopBuf('frogs'), 'bandpass', 900, 0.6);
    this.t = 0; this.nextBird = 1; this.nextNight = 4; this.nextCrackle = 0; this.nextDrop = 0; this.nextLeaf = 0;
    this.nextBug = 6; this.nextDrip = 0; this.waveT = 0; this.waveP = 8; this.nextCall = 12;
    this.on = true;
  }
  noise(kind) {
    const C = this.ctx, n = C.sampleRate * 3, b = C.createBuffer(1, n, C.sampleRate), d = b.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
    for (let i = 0; i < n; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'white') d[i] = w;
      else if (kind === 'pink') { b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898; d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926; }
      else { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
    }
    return b;
  }
  impulse(sec, decay) {
    const C = this.ctx, n = C.sampleRate * sec, b = C.createBuffer(2, n, C.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, decay); }
    return b;
  }
  // nappe en boucle : source → filtre → gain → panoramique stéréo, ou panner 3D (rivière, cascade, feu, ressac)
  bed(buf, type, f, q, p3) {
    const C = this.ctx, s = C.createBufferSource(); s.buffer = buf; s.loop = true; s.loopStart = Math.random(); s.start(0, Math.random() * 2);
    const fl = C.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const g = C.createGain(); g.gain.value = 0;
    const p = p3 ? this.panner(!this.mob) : C.createStereoPanner();
    s.connect(fl); fl.connect(g); g.connect(p); p.connect(this.master);
    return { s, f: fl, g, p, p3: !!p3 };
  }
  // nappe stéréo large : deux lectures décalées de la même boucle, une par oreille
  bedSt(buf, type, f, q) {
    const C = this.ctx, fl = C.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const g = C.createGain(); g.gain.value = 0; fl.connect(g); g.connect(this.master);
    const s = [];
    for (const side of [-0.75, 0.75]) {
      const src = C.createBufferSource(); src.buffer = buf; src.loop = true; src.start(0, Math.random() * buf.duration);
      const p = C.createStereoPanner(); p.pan.value = side; src.connect(p); p.connect(fl); s.push(src);
    }
    return { s, f: fl, g };
  }
  // réponse impulsionnelle d'un lieu : pré-délai, premières réflexions éparses, écho flottant entre parois parallèles,
  // queue diffuse en trois bandes qui s'éteignent à des vitesses différentes (les aigus d'abord : air, feuillage, mousse)
  room(kind) {
    const C = this.ctx, sr = C.sampleRate;
    const P = {
      open:   { len: 1.7, rt: [1.2, 0.8, 0.38], er: 5,  span: 0.05, pre: 0.008, flut: 0 },
      forest: { len: 2.1, rt: [1.6, 1.05, 0.42], er: 40, span: 0.15, pre: 0.004, flut: 0 },
      room:   { len: 0.9, rt: [0.62, 0.5, 0.3], er: 18, span: 0.03, pre: 0.002, flut: 0.0105 },
      cave:   { len: 3.8, rt: [3.6, 2.7, 1.5], er: 34, span: 0.08, pre: 0.003, flut: 0.0185 },
    }[kind];
    const len = Math.floor(sr * P.len * (this.mob ? 0.75 : 1)), b = C.createBuffer(2, len, sr);
    const a1 = Math.exp(-2 * Math.PI * 320 / sr), a2 = Math.exp(-2 * Math.PI * 2600 / sr);
    const k0 = -6.9 / (P.rt[0] * sr), k1 = -6.9 / (P.rt[1] * sr), k2 = -6.9 / (P.rt[2] * sr);
    const pre = P.pre * sr, rise = 0.03 * sr;
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      let l1 = 0, l2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        l1 = l1 * a1 + w * (1 - a1); l2 = l2 * a2 + w * (1 - a2);
        const on = i < pre ? 0 : Math.min(1, (i - pre) / rise);
        d[i] = (l1 * 3.2 * Math.exp(k0 * i) + (l2 - l1) * Math.exp(k1 * i) + (w - l2) * 0.7 * Math.exp(k2 * i)) * on * 0.3;
      }
      for (let j = 0; j < P.er; j++) {
        const t = P.pre + Math.pow(Math.random(), 1.4) * P.span, i0 = Math.floor(t * sr);
        const a = (0.9 - 0.6 * (t - P.pre) / P.span) * (0.5 + Math.random() * 0.5) * (Math.random() < 0.5 ? -1 : 1);
        for (let q = 0; q < 24 && i0 + q < len; q++) d[i0 + q] += a * Math.exp(-q / 4) * (q % 2 ? -0.4 : 1);
      }
      if (P.flut) for (let r = 1; r < 28; r++) {
        const i0 = Math.floor((P.pre + r * P.flut * (ch ? 1.035 : 1)) * sr); if (i0 >= len) break;
        const a = 0.55 * Math.pow(0.84, r) * (r % 2 ? 1 : -1);
        for (let q = 0; q < 16 && i0 + q < len; q++) d[i0 + q] += a * Math.exp(-q / 3);
      }
    }
    return b;
  }
  // boucles de chœurs vivants, écrites échantillon par échantillon (modulo : la boucle n'a pas de couture)
  loopBuf(kind) {
    const C = this.ctx, sr = C.sampleRate, sec = kind === 'frogs' ? 6 : 4, n = Math.floor(sr * sec);
    const b = C.createBuffer(1, n, sr), d = b.getChannelData(0), R = Math.random, TAU = Math.PI * 2;
    if (kind === 'crickets') {
      // chaque grillon : trilles de 2 à 4 impulsions à 4,3–5 kHz, à son propre tempo (chaleur → plus vite)
      for (let c = 0; c < 10; c++) {
        const f = 4300 + R() * 750, rate = 1.5 + R() * 1.8, np = 2 + (R() * 3 | 0), pw = 0.011 + R() * 0.007, amp = 0.15 + R() * 0.5, m = Math.floor(pw * sr);
        for (let t0 = R() / rate; t0 < sec; t0 += (1 / rate) * (0.94 + R() * 0.12))
          for (let p = 0; p < np; p++) { const s0 = Math.floor((t0 + p * pw * 1.7) * sr); for (let i = 0; i < m; i++) d[(s0 + i) % n] += Math.sin(TAU * f * i / sr + c) * Math.sin(Math.PI * i / m) * amp; }
      }
    } else if (kind === 'cigales' || kind === 'cicadas') {
      // stridulation : porteuse aiguë hachée à ~200 Hz, crescendo puis decrescendo (périodique sur la boucle)
      for (let c = 0; c < 4; c++) {
        const f = 5200 + R() * 1400, am = 170 + R() * 80, ph = R(), amp = 0.25 + R() * 0.3;
        for (let i = 0; i < n; i++) {
          const t = i / sr, env = Math.pow(0.5 - 0.5 * Math.cos(TAU * (t / sec + ph)), 1.5);
          const ch = Math.pow(Math.max(0, Math.sin(TAU * am * t)), 3);
          d[i] += (Math.sin(TAU * f * t) * 0.55 + (R() * 2 - 1) * 0.45) * ch * env * amp;
        }
      }
    } else {
      // grenouilles : coassements de 6 à 12 impulsions résonantes (gorge), chaque grenouille à sa hauteur et son rythme
      for (let c = 0; c < 9; c++) {
        const f = 420 + R() * 520, f2 = f * (1.9 + R() * 0.6), pi = 0.026 + R() * 0.02, np = 6 + (R() * 7 | 0), amp = 0.2 + R() * 0.5;
        const m = Math.floor(0.03 * sr);
        for (let t0 = R() * 2; t0 < sec; t0 += 0.7 + R() * 1.8)
          for (let p = 0; p < np; p++) {
            const s0 = Math.floor((t0 + p * pi) * sr), a = amp * Math.sin(Math.PI * (p + 0.5) / np);
            for (let i = 0; i < m; i++) { const t = i / sr, e = Math.exp(-t / 0.0065); d[(s0 + i) % n] += (Math.sin(TAU * f * t) + 0.45 * Math.sin(TAU * f2 * t)) * e * a; }
          }
      }
    }
    let mx = 0; for (let i = 0; i < n; i++) mx = Math.max(mx, Math.abs(d[i]));
    if (mx > 0) for (let i = 0; i < n; i++) d[i] /= mx;
    return b;
  }
  // ------------------------------------------------------------------ son en 3D
  panner(hq) {
    const pn = this.ctx.createPanner();
    pn.panningModel = hq ? 'HRTF' : 'equalpower';
    pn.distanceModel = 'linear'; pn.rolloffFactor = 0; pn.refDistance = 1; pn.maxDistance = 100000;   // le volume reste réglé par l'appelant
    return pn;
  }
  setPos(pn, x, y, z) {
    if (!pn) return;
    if (pn.positionX) { const t = this.ctx.currentTime; pn.positionX.setTargetAtTime(x, t, 0.05); pn.positionY.setTargetAtTime(y, t, 0.05); pn.positionZ.setTargetAtTime(z, t, 0.05); }
    else pn.setPosition(x, y, z);
  }
  // l'auditeur : position et orientation de la tête (HRTF : devant, derrière, dessus, dessous)
  listen(p, fwd, up) {
    if (!this.ctx) return;
    const L = this.ctx.listener; this.lp.x = p.x; this.lp.y = p.y; this.lp.z = p.z;
    if (L.positionX) {
      L.positionX.value = p.x; L.positionY.value = p.y; L.positionZ.value = p.z;
      L.forwardX.value = fwd.x; L.forwardY.value = fwd.y; L.forwardZ.value = fwd.z; L.upX.value = up.x; L.upY.value = up.y; L.upZ.value = up.z;
    } else { L.setPosition(p.x, p.y, p.z); L.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z); }
  }
  // joue fn() comme une source placée en (x, y, z) : tout ce qu'elle émet passe par un même nœud spatial
  at(x, y, z, fn) {
    if (!this.on) return;
    const prev = this._at; this._at = { x, y, z, node: null, wet: 0 };
    try { fn(); } finally { this._at = prev; }
  }
  spatial(A) {
    const C = this.ctx, d = Math.hypot(A.x - this.lp.x, A.y - this.lp.y, A.z - this.lp.z), now = C.currentTime;
    // absorption de l'air (et du feuillage en forêt) : les aigus s'éteignent avec la distance
    const air = C.createBiquadFilter(); air.type = 'lowpass'; air.Q.value = 0.5;
    air.frequency.value = Math.max(900, 20000 * Math.exp(-d / this.absorb));
    this.hrtf = this.hrtf.filter(t => t > now);
    const hq = this.hrtf.length < (this.mob ? 5 : 12); if (hq) this.hrtf.push(now + 2.5);
    const pn = this.panner(hq);
    if (pn.positionX) { pn.positionX.value = A.x; pn.positionY.value = A.y; pn.positionZ.value = A.z; } else pn.setPosition(A.x, A.y, A.z);
    air.connect(pn); pn.connect(this.master);
    A.node = air; A.wet = Math.min(0.45, d / 320);
    setTimeout(() => { try { air.disconnect(); pn.disconnect(); } catch (e) { /* déjà libéré */ } }, 9000);
  }
  set(b, v, f, tc = 0.4) {
    const t = this.ctx.currentTime;
    b.g.gain.setTargetAtTime(v, t, tc);
    if (f) b.f.frequency.setTargetAtTime(f, t, tc);
  }
  // ------------------------------------------------------------------ nappes d'ambiance
  update(dt, L) {
    if (!this.on) return;
    this.t += dt;
    const C = this.ctx, now = C.currentTime, R = Math.random;
    const cave = L.cave || 0, open = 1 - cave, indoor = (L.indoor || 0) * open;
    this.absorb = 240 - (L.forest || 0) * 150;
    const gust = 0.55 + 0.45 * Math.sin(this.t * 0.37) * Math.sin(this.t * 0.13 + 1);
    const wind = L.wind * (0.5 + gust * 0.7) * (L.shelter ? 0.5 : 1) * (0.7 + L.alt * 0.5) * (1 - cave * 0.93);
    this.set(this.wind, wind * 0.22, 350 + gust * 700 + L.alt * 300);
    this.set(this.windLow, wind * 0.25, 120 + gust * 80);
    // feuillage : bouffées irrégulières dans les feuillus (selon les feuilles restantes), long soupir des résineux
    const broad = L.broad ?? 0.6, leafy = (L.forest || 0) * broad * (L.leaf ?? 1) * open, needle = (L.forest || 0) * (1 - broad) * open;
    if (this.t > this.nextLeaf) {
      this.nextLeaf = this.t + 0.1 + R() * 0.28;
      const k = Math.min(1, wind * 1.5) * (0.35 + 0.65 * R());
      this.set(this.leaves, leafy * k * 0.17, 2600 + k * 2600, 0.09);
    }
    this.set(this.needles, needle * wind * 0.22, 650 + gust * 550, 0.5);
    // arêtes : le vent siffle entre les rochers (deux tuyaux qui se répondent)
    const wh = Math.max(0, L.alt - 0.35) * Math.max(0, L.wind - 0.3) * 2.4 * open * (1 - (L.forest || 0));
    this.set(this.whistle, wh * 0.075 * (0.25 + 0.75 * gust), 620 + gust * 420 + Math.sin(this.t * 0.41) * 70, 0.5);
    this.set(this.whistle2, wh * 0.05 * (0.25 + 0.75 * (1 - gust)), 960 + gust * 320 + Math.sin(this.t * 0.29) * 90, 0.5);
    this.set(this.rain, L.rain * (L.shelter ? 0.12 : 0.28) * (1 - cave * 0.85), L.shelter ? 900 : 1600);
    this.set(this.rainRoof, L.rain * (L.shelter ? 0.25 : 0) * open, 650);
    // rivière : proximité, débit ; placée sur la berge la plus proche (son 3D)
    const rv = Math.max(0, 1 - L.riverD / 70) ** 1.6 * (0.4 + L.riverFoam * 0.8) * (1 - cave * 0.8);
    this.set(this.river, rv * 0.55, 500 + L.riverFoam * 600);
    this.set(this.riverHi, rv * 0.18 * (0.5 + L.riverFoam), 1500 + L.riverFoam * 900);
    if (L.riverP) { this.setPos(this.river.p, L.riverP.x, L.riverP.y, L.riverP.z); this.setPos(this.riverHi.p, L.riverP.x, L.riverP.y + 0.3, L.riverP.z); }
    const cf = Math.max(0, 1 - L.cascadeD / 900) ** 2 * (1 - cave * 0.7);
    this.set(this.fall, cf * 0.9, 200 + cf * 300);
    if (L.fallP) this.setPos(this.fall.p, L.fallP.x, L.fallP.y, L.fallP.z);
    this.set(this.fireBed, L.fire * 0.25, 260);
    if (L.fireP) this.setPos(this.fireBed.p, L.fireP.x, L.fireP.y, L.fireP.z);
    // mer : rouleaux qui déferlent sur le rivage le plus proche (grondement, puis l'écume qui se retire) ; clapotis au large
    const sv = (L.surf || 0) * open;
    if (L.surfP) { this.setPos(this.surf.p, L.surfP.x, L.surfP.y, L.surfP.z); this.setPos(this.surfHi.p, L.surfP.x, L.surfP.y, L.surfP.z); }
    this.waveT += dt;
    if (this.waveT > this.waveP) {
      this.waveT = 0; this.waveP = 6.5 + R() * 4.5;
      const k = sv * (0.6 + 0.5 * R()) * (0.7 + (L.wind || 0) * 0.6);
      this.surf.g.gain.cancelScheduledValues(now); this.surfHi.g.gain.cancelScheduledValues(now);
      this.surf.g.gain.setTargetAtTime(k * 0.75, now, 0.35); this.surf.g.gain.setTargetAtTime(k * 0.18, now + 1.3, 1.4);
      this.surf.f.frequency.setTargetAtTime(380 + k * 500, now, 0.3);
      this.surfHi.g.gain.setTargetAtTime(k * 0.12, now + 0.9, 0.5); this.surfHi.g.gain.setTargetAtTime(k * 0.008, now + 2.6, 1.9);
    }
    this.set(this.sea, (L.seaNear || 0) * 0.12 * open * (0.6 + (L.wind || 0) * 0.6), 300 + (L.wind || 0) * 300, 1);
    this.set(this.under, L.under ? 0.5 : 0, 200, 0.1);
    this.muffle.frequency.setTargetAtTime(L.under ? 520 : 20000, now, L.under ? 0.05 : 0.2);
    this.master.gain.setTargetAtTime(L.under ? this.vol * 0.6 : this.vol, now, 0.2);
    // grotte : souffle grave, gouttes qui tombent dans l'obscurité et résonnent
    this.set(this.caveBed, cave * 0.09, 80 + cave * 40, 0.8);
    if (cave > 0.35 && this.t > this.nextDrip) {
      this.nextDrip = this.t + 0.4 + R() * 2.6 / cave;
      const a = R() * 6.283, r = 2 + R() * 9, P = this.lp;
      this.at(P.x + Math.cos(a) * r, P.y + 0.5 + R() * 2.5, P.z + Math.sin(a) * r, () => this.drip());
    }
    // réverbération : le lieu où l'on se tient ; une salle inutilisée est débranchée (le convolueur ne calcule plus)
    const wC = cave, wR = indoor, wF = (L.forest || 0) * open * (1 - indoor), wO = Math.max(0, 1 - wC - wR - wF);
    const W = { open: wO * 0.9, forest: wF * 1.1, room: wR * 0.8, cave: wC * 1.5 };
    for (const k in this.rooms) {
      const Rm = this.rooms[k], w = W[k];
      if (w > 0.01) { if (!Rm.live) { Rm.g.connect(Rm.cv); Rm.live = true; } Rm.idle = 0; }
      else if (Rm.live && (Rm.idle += dt) > 6) { Rm.g.disconnect(); Rm.live = false; }
      Rm.g.gain.setTargetAtTime(w, now, 0.6);
    }
    this.verbIn.gain.setTargetAtTime(0.22 + cave * 0.3 + indoor * 0.06, now, 0.5);
    // écho de la paroi la plus proche (vallées, cirques)
    const E = L.echo;
    if (E && E.k > 0.01) {
      if (Math.abs(E.delay - this.echoDel) > 0.06) { this.echoDel = E.delay; this.echoD.delayTime.setTargetAtTime(E.delay, now, 0.4); }
      this.setPos(this.echoP, E.x, E.y, E.z);
    }
    this.echoIn.gain.setTargetAtTime(E ? E.k * open : 0, now, 0.8);
    this.echoFb.gain.setTargetAtTime(E ? 0.12 + E.k * 0.3 : 0.1, now, 0.8);
    // crépitement du feu
    if (L.fire > 0.02 && this.t > this.nextCrackle) {
      this.nextCrackle = this.t + 0.03 + R() * 0.22 / (0.3 + L.fire);
      if (L.fireP) this.at(L.fireP.x, L.fireP.y, L.fireP.z, () => this.crackle(L.fire)); else this.crackle(L.fire);
    }
    // gouttes sur le toit / les feuilles
    if (L.rain > 0.05 && this.t > this.nextDrop && cave < 0.5) { this.nextDrop = this.t + 0.02 + R() * 0.15 / L.rain; this.drop(L.shelter); }
    // chœurs : grillons des nuits d'été dans les prés, cigales des après-midi chauds, grenouilles des marais au printemps
    const meadow = (1 - (L.forest || 0) * 0.7) * open * (1 - L.rain), hot = L.season === 1 ? 1 : L.season === 0 ? 0.35 : L.season === 2 ? 0.25 : 0;
    this.set(this.crick, L.night * hot * meadow * (1 - L.alt) * 0.13 + (L.tropic || 0) * L.night * 0.1 * open, 4500 + hot * 400, 1.5);
    this.set(this.cicada, L.day * ((L.tropic || 0) * 0.85 + hot * (L.season === 1 ? 0.3 : 0) * (1 - L.alt)) * open * (1 - L.rain) * 0.09, 5600, 2);
    this.set(this.frogs, Math.min(1, L.night + (L.dusk || 0)) * (L.wetland || 0) * (L.season === 0 ? 1 : L.season === 1 ? 0.7 : 0.1) * open * 0.16, 900, 2);
    // vie : oiseaux le jour (chœur de l'aube), insectes, rapaces des crêtes, goélands de la côte ; chouette, loups la nuit
    const chorus = 1 + (L.dawn || 0) * 3;
    if (this.t > this.nextBird && L.day > 0.3 && L.rain < 0.5 && !L.under && cave < 0.4) {
      this.nextBird = this.t + (1.2 + R() * ((L.forest || 0) > 0.3 ? 4 : 9)) / chorus;
      this.birdAround(L);
    }
    if (this.t > this.nextBug && L.day > 0.5 && L.rain < 0.2 && (L.season === 0 || L.season === 1 || L.tropic > 0.3) && cave < 0.3 && !L.under) {
      this.nextBug = this.t + 5 + R() * 16 / (meadow + 0.2);
      if (R() < 0.6) this.bee(); else this.hopper();
    }
    if (this.t > this.nextNight && L.night > 0.5 && cave < 0.5) {
      this.nextNight = this.t + 2 + R() * 6;
      const r = R(), P = this.lp, a = R() * 6.283;
      if (L.season === 1 && r < 0.35) this.crickets();
      else if (r < 0.85) { const d = 25 + R() * 90; this.at(P.x + Math.cos(a) * d, P.y + 8 + R() * 10, P.z + Math.sin(a) * d, () => this.owl()); }
      else { const d = 500 + R() * 1400; this.at(P.x + Math.cos(a) * d, P.y + 40, P.z + Math.sin(a) * d, () => this.wolf()); }
    }
  }
  // un oiseau quelque part autour : l'espèce dépend du lieu, de la saison et de l'heure ; placé dans les arbres ou le ciel
  birdAround(L) {
    const R = Math.random, P = this.lp, a = R() * 6.283, f = L.forest || 0;
    let kind, d = 12 + R() * 60, y = P.y + (f > 0.3 ? 5 + R() * 12 : 0.5 + R() * 3);
    const r = R();
    if ((L.seaNear || 0) > 0.3 && r < 0.55) { kind = 'gull'; d = 30 + R() * 120; y = P.y + 15 + R() * 40; }
    else if (L.alt > 0.45 && r < 0.4) { kind = R() < 0.55 ? 'raptor' : 'raven'; d = 80 + R() * 300; y = P.y + 40 + R() * 120; }
    else if ((L.tropic || 0) > 0.4 && r < 0.7) kind = 'tropic';
    else if (L.season === 0 && r < 0.12) { kind = 'cuckoo'; d = 120 + R() * 300; }
    else {
      const q = R(), dawn = (L.dawn || 0) + (L.dusk || 0);
      kind = q < 0.18 + dawn * 0.25 ? 'blackbird' : q < 0.36 + dawn * 0.15 ? 'robin' : q < 0.55 ? 'tit' : q < 0.72 ? 'finch' : q < 0.84 && f > 0.25 ? 'pigeon' : q < 0.93 && f > 0.3 ? 'pecker' : 'crow';
    }
    const vol = (0.05 + R() * 0.1) * Math.min(1, L.day * 1.5) * (kind === 'cuckoo' || kind === 'raptor' ? 1.4 : 1) * Math.min(1, 40 / d + 0.35);
    this.at(P.x + Math.cos(a) * d, y, P.z + Math.sin(a) * d, () => this.song(kind, vol));
  }
  pan(x) { return Math.max(-1, Math.min(1, x)); }
  out(g, pan = 0, verb = 0.15) {
    const A = this._at;
    if (A) { if (!A.node) this.spatial(A); g.connect(A.node); verb += A.wet; }
    else { const p = this.ctx.createStereoPanner(); p.pan.value = this.pan(pan); g.connect(p); p.connect(this.master); }
    if (verb > 0) { const v = this.ctx.createGain(); v.gain.value = verb; g.connect(v); v.connect(this.verbIn); }
  }
  burst(buf, type, f, q, dur, vol, pan = 0, verb = 0.1, fEnd, delay = 0) {
    const C = this.ctx, t = C.currentTime + delay;
    const s = C.createBufferSource(); s.buffer = buf; const fl = C.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    if (fEnd) fl.frequency.exponentialRampToValueAtTime(fEnd, t + dur);
    const g = C.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(0.01, dur * 0.2)); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    s.connect(fl); fl.connect(g); this.out(g, pan, verb);
    s.start(t, Math.random() * 2); s.stop(t + dur + 0.05);
  }
  tone(type, f0, f1, dur, vol, pan = 0, verb = 0.2, delay = 0) {
    const C = this.ctx, t = C.currentTime + delay;
    const o = C.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
    const g = C.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(0.02, dur * 0.3)); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    o.connect(g); this.out(g, pan, verb); o.start(t); o.stop(t + dur + 0.05);
    return o;
  }
  // ------------------------------------------------------------------ voix de la nature
  bird(kind, pan, vol) {
    const C = this.ctx;
    if (kind < 0.45) { // mésange : deux notes répétées
      const n = 2 + (Math.random() * 3 | 0);
      for (let i = 0; i < n; i++) { this.tone('sine', 5200, 4300, 0.09, vol, pan, 0.35, i * 0.22); this.tone('sine', 3800, 3700, 0.12, vol * 0.8, pan, 0.35, i * 0.22 + 0.1); }
    } else if (kind < 0.8) { // pinson : trille descendante
      const n = 8 + (Math.random() * 6 | 0);
      for (let i = 0; i < n; i++) this.tone('sine', 4200 - i * 120, 3600 - i * 140, 0.05, vol * (1 - i / n * 0.5), pan, 0.3, i * 0.055);
    } else if (kind < 0.92) { // pic : tambourinage lointain
      for (let i = 0; i < 14; i++) this.burst(this.white, 'bandpass', 1300, 6, 0.025, vol * 0.8 * (1 - i / 16), pan, 0.4);
    } else { // corneille
      this.tone('sawtooth', 700, 520, 0.28, vol * 0.5, pan, 0.4); this.tone('sawtooth', 680, 500, 0.25, vol * 0.4, pan, 0.4, 0.35);
    }
  }
  // voix à formant : oscillateur → filtre passe-bande (gorge, bec) → enveloppe
  voice(type, f0, f1, dur, vol, form, q, delay = 0, verb = 0.3) {
    const C = this.ctx, t = C.currentTime + delay;
    const o = C.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
    const bp = C.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = form; bp.Q.value = q;
    const g = C.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(0.03, dur * 0.25)); g.gain.setValueAtTime(vol * 0.8, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
    o.connect(bp); bp.connect(g); this.out(g, 0, verb); o.start(t); o.stop(t + dur + 0.05);
  }
  // chants d'oiseaux d'Europe tempérée (et des îles) : phrases, trilles et cris, chacun avec sa signature
  song(kind, vol) {
    const R = Math.random, T = (f0, f1, d, v, dl, ty = 'sine') => this.tone(ty, f0, f1, d, v * vol, 0, 0.35, dl);
    switch (kind) {
      case 'blackbird': { // merle : phrase flûtée lente, notes liées, finale gazouillée
        let t = 0; const n = 4 + (R() * 4 | 0), base = 1500 + R() * 500;
        for (let i = 0; i < n; i++) { const f = base * (0.8 + R() * 0.75), d = 0.08 + R() * 0.2; T(f, f * (0.85 + R() * 0.35), d, 0.9, t); T(f * 2, f * 1.9, d, 0.12, t); t += d + 0.02 + R() * 0.05; }
        t += 0.05; for (let i = 0; i < 3 + (R() * 4 | 0); i++) { T(4200 + R() * 2200, 3800 + R() * 1500, 0.03, 0.25, t); t += 0.04; }
        break;
      }
      case 'robin': { // rouge-gorge : cascade aiguë et rapide, sauts de hauteur, petites pauses
        let t = 0; const n = 10 + (R() * 10 | 0);
        for (let i = 0; i < n; i++) { const f = 2600 + R() * 4400, d = 0.035 + R() * 0.07; T(f, f * (0.8 + R() * 0.5), d, 0.6 * (1 - i / n * 0.4), t); t += d + (R() < 0.15 ? 0.12 : 0.01); }
        break;
      }
      case 'tit': this.bird(0.1, 0, vol); break;
      case 'finch': { // pinson : trille descendante accélérée puis fioriture finale
        const n = 8 + (R() * 5 | 0); let t = 0;
        for (let i = 0; i < n; i++) { const d = 0.06 - i * 0.003; T(4400 - i * 110, 3900 - i * 130, d, 1 - i / n * 0.4, t); t += d + 0.008; }
        T(4800, 2900, 0.16, 0.8, t + 0.02); T(3300, 2400, 0.1, 0.5, t + 0.2);
        break;
      }
      case 'pecker': this.bird(0.85, 0, vol); break;
      case 'crow': this.voice('sawtooth', 640, 520, 0.3, vol * 0.7, 1300, 2.5, 0, 0.45); this.voice('sawtooth', 620, 500, 0.28, vol * 0.6, 1250, 2.5, 0.4, 0.45); if (R() < 0.5) this.voice('sawtooth', 600, 480, 0.3, vol * 0.5, 1200, 2.5, 0.8, 0.45); break;
      case 'pigeon': { // pigeon ramier : rou-ROU-rou, rou-rou — voix grave et douce
        const seq = [[0.32, 0.8], [0.5, 1], [0.32, 0.75], [0.26, 0.7], [0.26, 0.6]]; let t = 0;
        for (const [d, v] of seq) { T(470 + R() * 20, 430, d, v * 0.9, t); T(940, 860, d, v * 0.12, t); t += d + 0.12; }
        break;
      }
      case 'cuckoo': { // coucou : coucou… coucou… — tierce mineure descendante, très porteuse
        const n = 4 + (R() * 5 | 0);
        for (let i = 0; i < n; i++) { const t = i * 0.95; T(700, 690, 0.2, 1, t); T(1400, 1380, 0.2, 0.08, t); T(575, 560, 0.32, 0.95, t + 0.26); T(1150, 1120, 0.3, 0.07, t + 0.26); }
        break;
      }
      case 'raven': this.voice('sawtooth', 390, 330, 0.34, vol * 0.9, 1050, 2, 0, 0.6); this.voice('sawtooth', 370, 320, 0.3, vol * 0.7, 1000, 2, 0.55, 0.6); break;
      case 'raptor': { // buse : long miaulement descendant, plané au-dessus des crêtes
        const C = this.ctx, t = C.currentTime, o = C.createOscillator(), v = C.createOscillator(), vg = C.createGain(), g = C.createGain();
        o.type = 'triangle'; o.frequency.setValueAtTime(2500, t); o.frequency.linearRampToValueAtTime(2700, t + 0.12); o.frequency.exponentialRampToValueAtTime(1500, t + 1.1);
        v.frequency.value = 22; vg.gain.value = 35; v.connect(vg); vg.connect(o.frequency);
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * 0.5, t + 0.1); g.gain.exponentialRampToValueAtTime(0.0005, t + 1.2);
        o.connect(g); this.out(g, 0, 0.7); o.start(t); v.start(t); o.stop(t + 1.25); v.stop(t + 1.25);
        break;
      }
      case 'gull': { // goéland : kyaou ! puis éclats de rire ha-ha-ha
        this.voice('sawtooth', 1350, 950, 0.32, vol * 0.8, 1700, 3, 0, 0.4);
        const n = 3 + (R() * 4 | 0); for (let i = 0; i < n; i++) this.voice('sawtooth', 1150, 900, 0.12, vol * 0.6 * (1 - i / (n + 2)), 1600, 3, 0.45 + i * (0.17 - i * 0.008), 0.4);
        break;
      }
      case 'tropic': { // îles : sifflements en glissando montants et descendants, répétés
        const f = 1100 + R() * 900, up = R() < 0.5, n = 2 + (R() * 3 | 0);
        for (let i = 0; i < n; i++) { T(up ? f : f * 2, up ? f * 2.1 : f, 0.22, 0.9, i * 0.32); T(up ? f * 3 : f * 6, up ? f * 6 : f * 3, 0.22, 0.06, i * 0.32); }
        if (R() < 0.4) for (let i = 0; i < 6; i++) T(3000 + R() * 800, 2600, 0.05, 0.5, 1 + i * 0.09, 'triangle');
        break;
      }
    }
  }
  // abeille / bourdon qui passe : bourdonnement modulé, trajectoire qui frôle la tête (HRTF + effet Doppler)
  bee() {
    if (!this.on) return;
    const C = this.ctx, t = C.currentTime, R = Math.random, dur = 2.2 + R() * 2.6, big = R() < 0.35;
    const f0 = big ? 120 + R() * 30 : 200 + R() * 60;
    const o = C.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(f0 * 1.05, t); o.frequency.linearRampToValueAtTime(f0 * 0.95, t + dur);
    const lfo = C.createOscillator(); lfo.frequency.value = 5 + R() * 6; const lg = C.createGain(); lg.gain.value = f0 * 0.04; lfo.connect(lg); lg.connect(o.frequency);
    const bp = C.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = big ? 520 : 900; bp.Q.value = 0.9;
    const g = C.createGain(); const v = big ? 0.07 : 0.045;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + dur * 0.35); g.gain.linearRampToValueAtTime(v, t + dur * 0.6); g.gain.linearRampToValueAtTime(0, t + dur);
    const pn = this.panner(true), P = this.lp, a = R() * 6.283, off = (R() - 0.5) * 2.2, y = P.y - 0.6 + R() * 1.2;
    const x0 = P.x + Math.cos(a) * 8, z0 = P.z + Math.sin(a) * 8, x1 = P.x - Math.cos(a) * 8 - Math.sin(a) * off, z1 = P.z - Math.sin(a) * 8 + Math.cos(a) * off;
    if (pn.positionX) {
      pn.positionX.setValueAtTime(x0, t); pn.positionY.setValueAtTime(y, t); pn.positionZ.setValueAtTime(z0, t);
      pn.positionX.linearRampToValueAtTime(x1, t + dur); pn.positionZ.linearRampToValueAtTime(z1, t + dur); pn.positionY.linearRampToValueAtTime(y + (R() - 0.5), t + dur);
    } else pn.setPosition((x0 + x1) / 2, y, (z0 + z1) / 2);
    o.connect(bp); bp.connect(g); g.connect(pn); pn.connect(this.master);
    o.start(t); lfo.start(t); o.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05);
    setTimeout(() => { try { pn.disconnect(); } catch (e) { /* libéré */ } }, (dur + 1) * 1000);
  }
  // sauterelle dans l'herbe, tout près : stridulation rythmée
  hopper() {
    const R = Math.random, P = this.lp, a = R() * 6.283, d = 2 + R() * 6, n = 6 + (R() * 10 | 0), f = 6500 + R() * 2500;
    const x = P.x + Math.cos(a) * d, y = P.y - 1.5, z = P.z + Math.sin(a) * d, gap = 60 + R() * 40;
    for (let i = 0; i < n; i++) setTimeout(() => this.on && this.at(x, y, z, () => this.burst(this.white, 'bandpass', f, 6, 0.03, 0.045, 0, 0.05)), i * gap);
  }
  // goutte d'eau dans une grotte : « plic » résonant
  drip() {
    const R = Math.random, f = 900 + R() * 1400;
    this.tone('sine', f * 1.6, f, 0.07, 0.05 + R() * 0.05, 0, 1.2);
    this.tone('sine', f * 0.5, f * 0.45, 0.04, 0.03, 0, 1.0, 0.01);
  }
  crickets() { for (let i = 0; i < 18; i++) this.tone('sine', 4600, 4550, 0.035, 0.025, -0.5 + Math.random(), 0.2, i * 0.07); }
  owl() { const p = (Math.random() * 2 - 1) * 0.7; this.tone('sine', 420, 380, 0.45, 0.08, p, 0.6); this.tone('sine', 400, 360, 0.25, 0.05, p, 0.6, 0.6); this.tone('sine', 410, 330, 0.7, 0.07, p, 0.7, 0.95); }
  wolf() {
    const C = this.ctx, t = C.currentTime, o = C.createOscillator(), g = C.createGain(), v = C.createOscillator(), vg = C.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(380, t); o.frequency.linearRampToValueAtTime(690, t + 0.9); o.frequency.linearRampToValueAtTime(640, t + 2.6); o.frequency.linearRampToValueAtTime(380, t + 3.6);
    v.frequency.value = 5.5; vg.gain.value = 9; v.connect(vg); vg.connect(o.frequency);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.045, t + 0.5); g.gain.setValueAtTime(0.045, t + 2.8); g.gain.linearRampToValueAtTime(0, t + 3.7);
    o.connect(g); this.out(g, (Math.random() * 2 - 1) * 0.8, 1.2); o.start(t); v.start(t); o.stop(t + 3.8); v.stop(t + 3.8);
  }
  // grondement : souffle rauque modulé (gorge), très grave
  growl(pan = 0, vol = 1) {
    const C = this.ctx, t = C.currentTime, d = 1.2 + Math.random() * 0.8;
    const o = C.createOscillator(), am = C.createOscillator(), amg = C.createGain(), f = C.createBiquadFilter(), g = C.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(68 + Math.random() * 14, t); o.frequency.linearRampToValueAtTime(58, t + d);
    am.frequency.value = 22 + Math.random() * 8; amg.gain.value = 0.5; am.connect(amg);
    f.type = 'lowpass'; f.frequency.value = 520; f.Q.value = 3;
    const vg = C.createGain(); vg.gain.value = 0.5; amg.connect(vg.gain);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16 * vol, t + 0.25); g.gain.setValueAtTime(0.16 * vol, t + d - 0.3); g.gain.linearRampToValueAtTime(0, t + d);
    o.connect(vg); vg.connect(f); f.connect(g); this.out(g, pan, 0.25);
    o.start(t); am.start(t); o.stop(t + d + 0.05); am.stop(t + d + 0.05);
    this.burst(this.brown, 'bandpass', 260, 1.5, d, 0.12 * vol, pan, 0.2);
  }
  // babines retroussées puis claquement de mâchoires
  snarl(pan = 0) {
    this.burst(this.white, 'bandpass', 1300, 2, 0.35, 0.18, pan, 0.15, 700);
    this.tone('sawtooth', 220, 140, 0.3, 0.06, pan, 0.15);
    setTimeout(() => this.bite(), 260);
  }
  yelp(pan = 0) { this.tone('sawtooth', 1150, 620, 0.22, 0.09, pan, 0.4); this.tone('sine', 1500, 800, 0.25, 0.08, pan, 0.4, 0.04); setTimeout(() => this.tone('sine', 1200, 700, 0.3, 0.05, pan, 0.5), 260); }
  // rugissement d'ours : souffle large, voix grave qui monte puis s'écrase
  roar(pan = 0, vol = 1) {
    const C = this.ctx, t = C.currentTime, d = 1.6;
    const o = C.createOscillator(), v = C.createOscillator(), vg = C.createGain(), f = C.createBiquadFilter(), g = C.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(90, t); o.frequency.linearRampToValueAtTime(150, t + 0.35); o.frequency.exponentialRampToValueAtTime(70, t + d);
    v.frequency.value = 9; vg.gain.value = 12; v.connect(vg); vg.connect(o.frequency);
    f.type = 'lowpass'; f.frequency.setValueAtTime(700, t); f.frequency.linearRampToValueAtTime(1300, t + 0.4); f.frequency.linearRampToValueAtTime(400, t + d); f.Q.value = 2;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.32 * vol, t + 0.15); g.gain.linearRampToValueAtTime(0.22 * vol, t + 1.0); g.gain.linearRampToValueAtTime(0, t + d);
    o.connect(f); f.connect(g); this.out(g, pan, 0.6); o.start(t); v.start(t); o.stop(t + d + 0.05); v.stop(t + d + 0.05);
    this.burst(this.brown, 'lowpass', 500, 0.8, d, 0.45 * vol, pan, 0.5, 200);
    this.burst(this.white, 'bandpass', 1100, 1, 0.9, 0.12 * vol, pan, 0.4, 500);
  }
  // cri du joueur : voix (glotte en dents de scie, deux formants de « HA »)
  shout() {
    const C = this.ctx, t = C.currentTime, d = 0.75;
    const o = C.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(150, t); o.frequency.linearRampToValueAtTime(185, t + 0.12); o.frequency.linearRampToValueAtTime(140, t + d);
    const g = C.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.22, t + 0.05); g.gain.setValueAtTime(0.2, t + d - 0.25); g.gain.linearRampToValueAtTime(0, t + d);
    for (const [fr, q, k] of [[750, 6, 1], [1250, 8, 0.6], [2600, 10, 0.25]]) {
      const f = C.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = fr; f.Q.value = q; const fg = C.createGain(); fg.gain.value = k;
      o.connect(f); f.connect(fg); fg.connect(g);
    }
    this.out(g, 0, 0.8); o.start(t); o.stop(t + d + 0.05);
    this.burst(this.white, 'bandpass', 1800, 1, 0.12, 0.05, 0, 0.3);
  }
  // glace qui travaille : craquement sec qui court sous les pieds, avec la longue résonance aiguë du lac
  iceCrack(v = 1) {
    for (let i = 0; i < 5; i++) setTimeout(() => this.burst(this.white, 'bandpass', 1500 + Math.random() * 2500, 6, 0.05, 0.12 * v, (Math.random() - 0.5) * 0.6, 0.6), i * 40 + Math.random() * 30);
    const C = this.ctx, t = C.currentTime, o = C.createOscillator(), g = C.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(2400, t); o.frequency.exponentialRampToValueAtTime(380, t + 0.9);
    g.gain.setValueAtTime(0.05 * v, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 1.0);
    o.connect(g); this.out(g, 0, 1.2); o.start(t); o.stop(t + 1.05);
  }
  crackle(k) { this.burst(this.white, 'bandpass', 1800 + Math.random() * 3000, 2, 0.02 + Math.random() * 0.05, 0.1 * k * Math.random(), (Math.random() - 0.5) * 0.3, 0.05); }
  drop(sh) { this.burst(this.white, 'bandpass', sh ? 500 + Math.random() * 400 : 2500 + Math.random() * 3000, sh ? 3 : 8, 0.02, sh ? 0.06 : 0.025, Math.random() * 2 - 1, 0.05); }
  // ------------------------------------------------------------------ bruitages
  step(s, run, pan = 0) {
    const v = run ? 1.3 : 1;
    switch (s) {
      case 'herbe': this.burst(this.white, 'highpass', 2200, 0.5, 0.12, 0.05 * v, pan, 0.02); this.burst(this.pink, 'lowpass', 400, 1, 0.08, 0.06 * v, pan, 0); break;
      case 'foret': this.burst(this.white, 'bandpass', 1500, 0.8, 0.14, 0.06 * v, pan, 0.02); if (Math.random() < 0.15) this.burst(this.white, 'bandpass', 3000, 5, 0.03, 0.08, pan, 0.05); break;
      case 'gravier': for (let i = 0; i < 4; i++) this.burst(this.white, 'bandpass', 2500 + Math.random() * 2500, 3, 0.03 + Math.random() * 0.04, 0.06 * v, pan, 0.02); break;
      case 'roche': this.burst(this.white, 'bandpass', 3200, 4, 0.04, 0.08 * v, pan, 0.1); this.tone('sine', 140, 80, 0.06, 0.1 * v, pan, 0.05); break;
      case 'neige': this.burst(this.white, 'lowpass', 1400, 1, 0.18, 0.08 * v, pan, 0); for (let i = 0; i < 3; i++) this.burst(this.white, 'bandpass', 900 + i * 400, 4, 0.05, 0.03, pan, 0); break;
      case 'bois': this.tone('triangle', 190, 120, 0.09, 0.14 * v, pan, 0.15); this.burst(this.white, 'bandpass', 900, 3, 0.05, 0.05, pan, 0.05); break;
      case 'glace': this.tone('sine', 900 + Math.random() * 300, 700, 0.05, 0.03 * v, pan, 0.3); this.burst(this.white, 'highpass', 3500, 1, 0.06, 0.05 * v, pan, 0.2); break;
      case 'eau': this.burst(this.white, 'bandpass', 900, 1.2, 0.25, 0.12 * v, pan, 0.05, 2400); break;
    }
  }
  land(v) { this.tone('sine', 110, 60, 0.15, Math.min(0.3, v * 0.03), 0, 0.05); this.burst(this.pink, 'lowpass', 600, 1, 0.12, Math.min(0.25, v * 0.02), 0, 0.02); }
  chop(pan = 0, vol = 1) {
    this.tone('sine', 120, 60, 0.18, 0.45 * vol, pan, 0.4);
    this.burst(this.white, 'bandpass', 1900, 2.5, 0.08, 0.35 * vol, pan, 0.5);
    this.tone('triangle', 420, 300, 0.12, 0.1 * vol, pan, 0.3);
    for (let i = 0; i < 3; i++) this.burst(this.white, 'bandpass', 4000 + Math.random() * 2000, 6, 0.02, 0.08 * vol, pan + (Math.random() - 0.5) * 0.4, 0.2);
  }
  creak(pan = 0) {
    const C = this.ctx, t = C.currentTime, o = C.createOscillator(), f = C.createBiquadFilter(), g = C.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(38, t); o.frequency.linearRampToValueAtTime(55, t + 0.8); o.frequency.linearRampToValueAtTime(31, t + 1.7);
    f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 7;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.22, t + 0.25); g.gain.linearRampToValueAtTime(0.15, t + 1.2); g.gain.linearRampToValueAtTime(0, t + 1.8);
    o.connect(f); f.connect(g); this.out(g, pan, 0.6); o.start(t); o.stop(t + 1.9);
    for (let i = 0; i < 7; i++) this.burst(this.white, 'bandpass', 1500 + Math.random() * 2500, 4, 0.03, 0.16, pan, 0.4);
  }
  whoosh(pan = 0) { this.burst(this.pink, 'bandpass', 300, 0.8, 1.2, 0.25, pan, 0.4, 1600); }
  crash(v = 1, pan = 0) {
    this.tone('sine', 70, 30, 0.9, 0.7 * v, pan, 0.8);
    this.burst(this.brown, 'lowpass', 300, 0.7, 1.1, 0.8 * v, pan, 0.8);
    for (let i = 0; i < 22; i++) setTimeout(() => this.burst(this.white, 'bandpass', 1200 + Math.random() * 4000, 3, 0.04 + Math.random() * 0.08, 0.18 * v * Math.random(), pan + (Math.random() - 0.5) * 0.8, 0.5), i * 25 + Math.random() * 300);
  }
  // tonnerre : claquement (proche), puis grondement qui roule et rebondit sur le relief ; les aigus s'éteignent avec la distance
  thunder(dist = 3000, pan = 0, k = 1) {
    if (!this.ctx) return;
    const near = 1 / (1 + dist / 1200), v = Math.min(1, (0.35 + 1.4 * near) * k) * 0.9;
    const cut = 180 + 2600 * near * near;
    if (dist < 1600) { this.burst(this.white, 'highpass', 900, 0.5, 0.18, 0.9 * near * k, pan, 0.6); this.tone('sawtooth', 90, 38, 0.5, 0.45 * near * k, pan, 0.6); }
    const C = this.ctx, t0 = C.currentTime, dur = 3.5 + dist / 1500 + Math.random() * 2.5;
    const s = C.createBufferSource(); s.buffer = this.brown; s.loop = true;
    const fl = C.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = cut; fl.Q.value = 0.6;
    const g = C.createGain(); g.gain.setValueAtTime(0.0001, t0);
    // roulement : plusieurs bouffées qui s'enchaînent (échos du relief), enveloppe globale décroissante
    let t = t0; const n = 4 + Math.floor(Math.random() * 5);
    for (let i = 0; i < n; i++) {
      const a = v * (i === 0 ? 1 : 0.35 + Math.random() * 0.65) * Math.pow(1 - i / (n + 1), 0.8);
      g.gain.linearRampToValueAtTime(a, t + 0.08 + Math.random() * 0.12);
      t += dur / n * (0.6 + Math.random() * 0.8);
      g.gain.linearRampToValueAtTime(a * (0.25 + Math.random() * 0.3), t);
    }
    g.gain.exponentialRampToValueAtTime(0.0003, t + 1.6);
    s.connect(fl); fl.connect(g); this.out(g, pan * 0.7, 0.9);
    s.start(t0, Math.random() * 2); s.stop(t + 1.8);
    const sub = C.createOscillator(); sub.type = 'sine'; sub.frequency.setValueAtTime(42, t0); sub.frequency.exponentialRampToValueAtTime(28, t0 + dur);
    const sg = C.createGain(); sg.gain.setValueAtTime(0.0001, t0); sg.gain.linearRampToValueAtTime(0.5 * v, t0 + 0.15); sg.gain.exponentialRampToValueAtTime(0.0003, t0 + dur * 0.8);
    sub.connect(sg); this.out(sg, 0, 0.3); sub.start(t0); sub.stop(t0 + dur);
  }
  rustle() { this.burst(this.white, 'bandpass', 2600, 0.8, 0.22, 0.09, 0.2, 0.05); }
  pickStone() { this.tone('triangle', 2200, 1800, 0.05, 0.08, 0.2, 0.05); this.burst(this.white, 'bandpass', 3500, 6, 0.04, 0.06, 0.2, 0.05); }
  gulp() { this.tone('sine', 180, 320, 0.12, 0.18, 0, 0); this.tone('sine', 160, 300, 0.12, 0.12, 0, 0, 0.32); }
  splash(v = 1) { this.burst(this.white, 'bandpass', 700, 1, 0.35, 0.2 * v, 0, 0.2, 2800); }
  bite() { for (let i = 0; i < 3; i++) this.burst(this.white, 'bandpass', 1800 + Math.random() * 1500, 3, 0.04, 0.1, 0, 0, undefined); }
  scrape() { this.burst(this.white, 'bandpass', 2400 + Math.random() * 800, 4, 0.12, 0.08, 0, 0.05); }
  knap() { this.tone('triangle', 2600, 2200, 0.05, 0.12, 0, 0.2); this.burst(this.white, 'bandpass', 5000, 5, 0.03, 0.08, 0, 0.2); }
  squeak(k) { this.burst(this.white, 'bandpass', 700 + k * 900, 14, 0.09, 0.06 + 0.06 * k, 0, 0.05); this.tone('sawtooth', 300 + k * 260, 260 + k * 200, 0.08, 0.025 + 0.02 * k, 0, 0); }
  blow() { this.burst(this.pink, 'lowpass', 900, 0.7, 0.5, 0.25, 0, 0.05, 300); }
  // gestes de récolte : chaque matière et chaque phase du geste ont leur bruit (pan, vol : pour le partenaire)
  gather(ev, G, pan = 0, v = 1) {
    if (!this.on || !this.ctx) return;
    const id = G && G.id, k = G && G.kind, R = Math.random, later = (ms, f) => setTimeout(f, ms);
    const B = (buf, type, f, q, dur, vol, fEnd) => this.burst(buf, type, f, q, dur, vol * v, pan, 0.06, fEnd);
    const T = (type, f0, f1, dur, vol, dl = 0) => this.tone(type, f0, f1, dur, vol * v, pan, 0.06, dl);
    switch (ev) {
      case 'dig':
        if (id === 'sable') { B(this.white, 'bandpass', 3800, 0.7, 0.42, 0.13, 1400); for (let i = 0; i < 6; i++) later(60 + R() * 300, () => B(this.white, 'highpass', 5000, 0.7, 0.03, 0.04)); }
        else if (id === 'gravier') for (let i = 0; i < 9; i++) later(R() * 320, () => { T('triangle', 1800 + R() * 1600, 1500, 0.025, 0.05); B(this.white, 'bandpass', 4200, 4, 0.03, 0.06); });
        else if (id === 'argile' || id === 'tourbe') { B(this.brown, 'lowpass', 420, 1, 0.32, 0.3); B(this.pink, 'bandpass', 900, 5, 0.25, 0.08, 260); T('sine', 260, 110, 0.2, 0.06, 0.12); }
        else if (id === 'neige') for (let i = 0; i < 5; i++) later(i * 42 + R() * 15, () => B(this.white, 'bandpass', 1500 + R() * 1100, 3, 0.05, 0.09));
        else if (id === 'charbon') { for (let i = 0; i < 7; i++) later(R() * 300, () => T('triangle', 2600 + R() * 1500, 2000, 0.03, 0.04)); B(this.pink, 'bandpass', 2000, 0.8, 0.35, 0.06, 800); }
        else { T('sine', 125, 58, 0.14, 0.14); B(this.pink, 'lowpass', 800, 1, 0.26, 0.18); for (let i = 0; i < 4; i++) later(50 + R() * 250, () => B(this.pink, 'bandpass', 1100 + R() * 600, 2, 0.05, 0.05)); }
        break;
      case 'tug': B(this.brown, 'bandpass', 230, 2, 0.38, 0.22); T('sawtooth', 92, 70, 0.32, 0.025); for (let i = 0; i < 5; i++) later(80 + R() * 220, () => B(this.white, 'bandpass', 1400 + R() * 900, 6, 0.025, 0.04)); break;
      case 'grab':
        if (k === 'pull') { B(this.white, 'bandpass', 1800, 1, 0.2, 0.15, 600); for (let i = 0; i < 6; i++) later(R() * 140, () => B(this.white, 'bandpass', 2500 + R() * 2000, 8, 0.02, 0.06)); }
        else if (k === 'small' || k === 'two') { if (id === 'pierre' || id === 'silex') { T('triangle', 2200, 1800, 0.05, 0.08); B(this.white, 'bandpass', 3500, 6, 0.04, 0.06); } else B(this.white, 'bandpass', 2600, 0.8, 0.2, 0.08); if (k === 'two') T('sine', 110, 70, 0.18, 0.12); }
        else if (k === 'pluck') { if (id === 'branche') { T('square', 1500, 380, 0.03, 0.1); B(this.white, 'highpass', 2600, 0.7, 0.07, 0.26); T('sine', 180, 90, 0.08, 0.08, 0.01); } else B(this.white, 'bandpass', 3000, 2, 0.06, 0.08); }
        else if (k === 'bark') { B(this.white, 'bandpass', 1600, 1.2, 0.28, 0.16, 500); for (let i = 0; i < 4; i++) later(R() * 200, () => B(this.white, 'bandpass', 3000, 5, 0.02, 0.05)); }
        else if (k === 'cut') B(this.white, 'bandpass', 3200, 1.5, 0.08, 0.1, 5000);
        else if (k === 'catch') { for (let i = 0; i < 6; i++) later(R() * 300, () => T('square', 3000 + R() * 1500, 2600, 0.012, 0.03)); }
        else if (k === 'pack') B(this.white, 'bandpass', 1200, 4, 0.1, 0.08);
        else B(this.pink, 'lowpass', 900, 1, 0.12, 0.08);
        break;
      case 'trickle': for (let i = 0; i < 12; i++) later(i * 38 + R() * 40, () => B(this.white, id === 'gravier' ? 'bandpass' : 'highpass', id === 'gravier' ? 3800 : 4800, id === 'gravier' ? 5 : 0.7, 0.025, 0.045 * (1 - i / 14))); break;
      case 'shake': for (let i = 0; i < 4; i++) later(i * 55 + R() * 30, () => B(this.pink, 'lowpass', 650, 1, 0.07, 0.08)); B(this.white, 'bandpass', 2600, 0.8, 0.12, 0.05); break;
      case 'pack': B(this.white, 'bandpass', 1100, 9, 0.08, 0.11); T('sine', 920, 700, 0.06, 0.02); break;
      case 'saw': if (k === 'bark') { B(this.white, 'bandpass', 2300, 3, 0.15, 0.1, 3600); B(this.pink, 'bandpass', 700, 2, 0.12, 0.05); } else B(this.white, 'bandpass', 3600, 1.5, 0.12, 0.09, 2200); break;
      case 'snap': case 'crack': if (id === 'branche' || ev === 'crack') { T('square', 1300, 330, 0.035, 0.11); B(this.white, 'highpass', 2400, 0.7, 0.09, 0.28); later(70, () => B(this.white, 'bandpass', 3000, 1, 0.15, 0.08, 1200)); } else B(this.white, 'bandpass', 2800, 2, 0.07, 0.08); break;
      case 'stow': B(this.white, 'bandpass', 700, 0.8, 0.16, 0.06); later(90, () => B(this.white, 'bandpass', 2200, 0.8, 0.12, 0.04)); break;
      case 'heave': B(this.pink, 'bandpass', 480, 0.7, 0.38, 0.09); T('sine', 140, 110, 0.25, 0.03); break;
      case 'slap': B(this.brown, 'lowpass', 380, 1, 0.22, 0.32); T('sine', 150, 70, 0.12, 0.1); B(this.pink, 'bandpass', 1300, 3, 0.08, 0.06); break;
      case 'smear': B(this.pink, 'bandpass', 900, 1.5, 0.2, 0.07, 1600); break;
      case 'wriggle': for (let i = 0; i < 4; i++) later(R() * 250, () => T('square', 3200 + R() * 1200, 2800, 0.01, 0.025)); break;
    }
  }
  ignite() { this.burst(this.brown, 'lowpass', 180, 0.8, 1.2, 0.7, 0, 0.3, 900); this.burst(this.white, 'bandpass', 900, 0.6, 0.8, 0.2, 0, 0.3, 3000); }
  // ------------------------------------------------------------------ « Time to choose » : bande-son de la cinématique
  // nappe tenue : oscillateurs désaccordés → filtre passe-bas qui respire ; renvoie une poignée pour la faire évoluer
  pad(freqs, vol = 0.12, attack = 2, cutoff = 900) {
    if (!this.on) return null;
    const C = this.ctx, t = C.currentTime;
    const g = C.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + attack);
    const f = C.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cutoff; f.Q.value = 0.9;
    const lfo = C.createOscillator(); lfo.frequency.value = 0.13; const lg = C.createGain(); lg.gain.value = cutoff * 0.35; lfo.connect(lg); lg.connect(f.frequency); lfo.start(t);
    const oscs = [];
    freqs.forEach((fr, i) => {
      for (const d of [-6, 5]) {
        const o = C.createOscillator(); o.type = i === 0 ? 'triangle' : 'sawtooth'; o.frequency.value = fr; o.detune.value = d + (Math.random() - 0.5) * 3;
        const og = C.createGain(); og.gain.value = (i === 0 ? 0.5 : 0.22) / freqs.length;
        const p = C.createStereoPanner(); p.pan.value = ((i % 2) * 2 - 1) * (d > 0 ? 0.5 : -0.5);
        o.connect(og); og.connect(p); p.connect(f); o.start(t); oscs.push(o);
      }
    });
    f.connect(g); this.out(g, 0, 0.45);
    const h = {
      g, f, oscs, lfo,
      glide(fs, sec = 2) { const tt = C.currentTime; oscs.forEach((o, k) => o.frequency.setTargetAtTime(fs[Math.floor(k / 2) % fs.length], tt, sec / 3)); },
      open(cut, sec = 1.5) { f.frequency.setTargetAtTime(cut, C.currentTime, sec / 3); lg.gain.setTargetAtTime(cut * 0.3, C.currentTime, sec / 3); },
      level(v, sec = 1) { g.gain.setTargetAtTime(v, C.currentTime, sec / 3); },
      stop(sec = 2.5) { const tt = C.currentTime; g.gain.cancelScheduledValues(tt); g.gain.setTargetAtTime(0, tt, sec / 4); for (const o of oscs) o.stop(tt + sec + 0.2); lfo.stop(tt + sec + 0.2); },
    };
    return h;
  }
  // le temps s'arrête : coup sourd sous-grave, souffle aspiré, éclat de verre suspendu
  ttcFreeze() {
    if (!this.on) return;
    this.tone('sine', 72, 24, 3.2, 0.55, 0, 0.5);
    this.tone('sine', 144, 40, 1.4, 0.18, 0, 0.4);
    this.burst(this.pink, 'bandpass', 3800, 0.9, 1.5, 0.3, 0, 0.6, 180);
    this.burst(this.brown, 'lowpass', 900, 0.7, 2.2, 0.5, 0, 0.5, 60);
    for (let i = 0; i < 6; i++) this.tone('sine', 2400 + i * 610, 2300 + i * 600, 2.6 - i * 0.25, 0.022, (i % 2 ? 0.6 : -0.6), 0.9, 0.05 + i * 0.03);
  }
  heartbeat(vol = 1) {
    if (!this.on) return;
    this.tone('sine', 68, 38, 0.16, 0.42 * vol, 0, 0.1); this.burst(this.brown, 'lowpass', 160, 1, 0.12, 0.25 * vol, 0, 0.05);
    this.tone('sine', 60, 34, 0.2, 0.3 * vol, 0, 0.1, 0.24); setTimeout(() => this.on && this.burst(this.brown, 'lowpass', 140, 1, 0.14, 0.18 * vol, 0, 0.05), 240);
  }
  // un hologramme se matérialise : cloches FM qui montent, grain scintillant
  holoOn(pan = 0, k = 0) {
    if (!this.on) return;
    const base = [523.25, 587.33, 659.25, 783.99, 880][k % 5];
    this.tone('sine', base * 0.5, base, 0.9, 0.06, pan, 0.7);
    this.tone('triangle', base * 2, base * 2.01, 1.6, 0.035, pan, 0.8, 0.12);
    this.tone('sine', base * 3, base * 3.02, 1.1, 0.018, -pan, 0.9, 0.2);
    this.burst(this.white, 'highpass', 6000, 0.7, 0.9, 0.04, pan, 0.6);
  }
  ttcType() { if (this.on) this.tone('sine', 2600 + Math.random() * 400, 2400, 0.025, 0.012, (Math.random() - 0.5) * 0.4, 0.2); }
  ttcHover(pan = 0) { if (!this.on) return; this.tone('sine', 1320, 1318, 0.25, 0.03, pan, 0.5); this.tone('sine', 1980, 1975, 0.3, 0.015, pan, 0.6, 0.04); }
  ttcTick(urgent) { if (!this.on) return; this.tone('square', urgent ? 1900 : 1500, urgent ? 1880 : 1490, 0.03, urgent ? 0.03 : 0.015, 0, 0.1); if (urgent) this.tone('sine', 95, 60, 0.12, 0.15, 0, 0.1); }
  // la décision : impact, déchirure, accord majeur qui s'ouvre (sa couleur dépend de la voie)
  ttcChoose(path = 'B') {
    if (!this.on) return;
    this.tone('sine', 90, 26, 3.5, 0.6, 0, 0.6);
    this.burst(this.white, 'lowpass', 9000, 0.5, 2.5, 0.35, 0, 0.8, 300);
    this.burst(this.pink, 'bandpass', 220, 0.6, 1.8, 0.4, 0, 0.5, 2400);
    const roots = { B: 130.81, M: 146.83, N: 174.61, H: 196.0 }, r = roots[path] || 130.81;
    [1, 1.25, 1.5, 2, 2.5, 3].forEach((m, i) => { this.tone('triangle', r * m, r * m * 1.002, 4.5 - i * 0.3, 0.05, (i % 2 ? 0.35 : -0.35), 0.9, 0.08 + i * 0.07); });
  }
  // le monde reprend : aspiration inverse, montée
  ttcResume() { if (!this.on) return; this.burst(this.pink, 'bandpass', 180, 0.7, 1.6, 0.3, 0, 0.5, 4200); this.tone('sine', 40, 110, 1.4, 0.25, 0, 0.4); }
  eraRise() {
    if (!this.on) return;
    const fs = [65.41, 98, 130.81, 164.81, 196, 261.63];
    fs.forEach((f, i) => this.tone('sawtooth', f * 0.98, f, 5.5, 0.03, (i % 2 ? 0.5 : -0.5), 0.9, i * 0.25));
    this.burst(this.pink, 'bandpass', 400, 0.5, 5, 0.12, 0, 0.9, 5000);
  }
  // ------------------------------------------------------------------ véhicules
  // voix d'un engin : moteur thermique (dents de scie + sous-harmoniques modulées au rythme des explosions, saturées puis
  // filtrées : le filtre s'ouvre avec la charge), ou électrique (sifflement de turbine) ; bruit d'eau le long de la coque
  // ou des pneus ; souffle d'air (hélice, vent dans la voile) ; claquement de toile qui fasèye
  vehicle(kind) {
    if (!this.on) return null;
    const C = this.ctx, t0 = C.currentTime;
    const out = C.createGain(); out.gain.value = 0;
    const pn = C.createStereoPanner(); out.connect(pn); pn.connect(this.master);
    const rs = C.createGain(); rs.gain.value = 0.12; out.connect(rs); rs.connect(this.verbIn);
    const srcs = [];
    const loop = (buf, type, f, q) => { const s = C.createBufferSource(); s.buffer = buf; s.loop = true; s.start(t0, Math.random() * 2); const fl = C.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = C.createGain(); g.gain.value = 0; s.connect(fl); fl.connect(g); g.connect(out); srcs.push(s); return { f: fl, g }; };
    const hiss = loop(kind === 'quad' ? this.brown : this.white, 'bandpass', kind === 'quad' ? 260 : 1300, 0.6);
    const air = loop(this.pink, 'bandpass', 480, 0.7);
    const flapB = kind === 'sail' ? loop(this.pink, 'bandpass', 900, 1.4) : null;
    let E = null;
    if (kind === 'out' || kind === 'quad' || kind === 'fan') {
      const o1 = C.createOscillator(); o1.type = 'sawtooth';
      const o2 = C.createOscillator(); o2.type = 'square';
      const o3 = C.createOscillator(); o3.type = 'sine';
      const g1 = C.createGain(); g1.gain.value = 0.45; const g2 = C.createGain(); g2.gain.value = 0.22; const g3 = C.createGain(); g3.gain.value = 0.55;
      const am = C.createGain(); am.gain.value = 0.55;
      const lfo = C.createOscillator(); lfo.type = 'square'; const lg = C.createGain(); lg.gain.value = 0.45; lfo.connect(lg); lg.connect(am.gain);
      const sh = C.createWaveShaper(); sh.curve = this.softClip(kind === 'quad' ? 4 : 2.5); sh.oversample = '2x';
      const lp = C.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 1.6; lp.frequency.value = 800;
      const eg = C.createGain(); eg.gain.value = 0;
      o1.connect(g1); o2.connect(g2); o3.connect(g3); g1.connect(am); g2.connect(am); g3.connect(am); am.connect(sh); sh.connect(lp); lp.connect(eg); eg.connect(out);
      const mech = loop(this.white, 'bandpass', 2600, 1.3);
      for (const o of [o1, o2, o3, lfo]) { o.start(t0); srcs.push(o); }
      E = { o1, o2, o3, lfo, lp, eg, mech, base: kind === 'out' ? 42 : kind === 'quad' ? 26 : 30, span: kind === 'out' ? 150 : kind === 'quad' ? 95 : 70 };
    } else if (kind === 'elec') {
      const o1 = C.createOscillator(); o1.type = 'sine'; const o2 = C.createOscillator(); o2.type = 'triangle';
      const g1 = C.createGain(); g1.gain.value = 0.5; const g2 = C.createGain(); g2.gain.value = 0.16;
      const eg = C.createGain(); eg.gain.value = 0; o1.connect(g1); o2.connect(g2); g1.connect(eg); g2.connect(eg); eg.connect(out);
      for (const o of [o1, o2]) { o.start(t0); srcs.push(o); }
      E = { o1, o2, eg, elec: true };
    }
    let alive = true;
    const self = this;
    return {
      set(p) {
        if (!alive) return;
        const t = C.currentTime, T = 0.08, rpm = p.rpm || 0, load = p.load || 0;
        out.gain.setTargetAtTime(p.vol ?? 1, t, 0.1); pn.pan.setTargetAtTime(self.pan(p.pan || 0), t, 0.1);
        hiss.g.gain.setTargetAtTime((p.hiss || 0) * 0.2, t, 0.15); hiss.f.frequency.setTargetAtTime((kind === 'quad' ? 200 : 900) + (p.hiss || 0) * (kind === 'quad' ? 500 : 1900), t, 0.2);
        air.g.gain.setTargetAtTime((p.air || 0) * (kind === 'fan' || kind === 'elec' ? 0.22 : 0.14), t, 0.2); air.f.frequency.setTargetAtTime(300 + (p.air || 0) * 1100, t, 0.2);
        if (flapB) { const fl = p.flap || 0; flapB.g.gain.setTargetAtTime(fl * 0.13 * (0.55 + 0.45 * Math.abs(Math.sin(t * 23) * Math.sin(t * 7.3))), t, 0.03); }
        if (E && !E.elec) {
          const f = E.base + rpm * E.span;
          E.o1.frequency.setTargetAtTime(f, t, T); E.o2.frequency.setTargetAtTime(f * 0.5, t, T); E.o3.frequency.setTargetAtTime(f * 0.25, t, T); E.lfo.frequency.setTargetAtTime(f * 0.5, t, T);
          E.lp.frequency.setTargetAtTime(380 + load * 2200 + rpm * 1400, t, 0.1);
          E.eg.gain.setTargetAtTime(0.11 * (0.45 + 0.55 * load) * (0.5 + 0.5 * rpm) * (rpm > 0.01 ? 1 : 0), t, 0.1);
          E.mech.g.gain.setTargetAtTime((0.012 + rpm * 0.035) * (rpm > 0.01 ? 1 : 0), t, 0.1);
        } else if (E) {
          E.o1.frequency.setTargetAtTime(220 + rpm * 1700, t, T); E.o2.frequency.setTargetAtTime(330 + rpm * 2550, t, T);
          E.eg.gain.setTargetAtTime((0.016 + rpm * 0.035) * (rpm > 0.01 ? 1 : 0), t, 0.1);
        }
      },
      stop() { if (!alive) return; alive = false; const t = C.currentTime; out.gain.cancelScheduledValues(t); out.gain.setTargetAtTime(0, t, 0.15); for (const s of srcs) { try { s.stop(t + 0.8); } catch (e) { /* déjà arrêté */ } } },
    };
  }
  softClip(k) { const n = 1024, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(x * k) / Math.tanh(k); } return c; }
  // démarrage : trois coups de démarreur puis le moteur prend ; l'électrique monte en sifflant
  engineStart(kind) {
    if (!this.on) return;
    if (kind === 'elec') { this.tone('sine', 300, 1800, 0.7, 0.05, 0, 0.2); this.tone('sine', 1200, 600, 0.25, 0.03, 0, 0.2, 0.15); return; }
    for (let i = 0; i < 3; i++) { setTimeout(() => this.on && this.burst(this.brown, 'lowpass', 320, 1, 0.12, 0.25, 0, 0.1), i * 170); this.tone('sawtooth', 70, 52, 0.14, 0.07, 0, 0.1, i * 0.17); }
    this.tone('sawtooth', 48, 120, 0.5, 0.12, 0, 0.2, 0.55);
    setTimeout(() => this.on && this.burst(this.pink, 'lowpass', 600, 1, 0.6, 0.2, 0, 0.2, 2000), 550);
  }
  // pelle qui attaque l'eau, grincement de la dame de nage, gouttes qui retombent
  oar(pan = 0, v = 1) {
    this.burst(this.white, 'bandpass', 950, 1.1, 0.32, 0.15 * v, pan, 0.2, 2600);
    this.burst(this.pink, 'lowpass', 520, 1, 0.25, 0.1 * v, pan, 0.1);
    this.tone('triangle', 520 + Math.random() * 90, 380, 0.13, 0.018 * v, pan * 0.5, 0.05, 0.08);
    for (let i = 0; i < 3; i++) setTimeout(() => this.on && this.drop(false), 380 + i * (90 + Math.random() * 120));
  }
  // empannage : la bôme traverse, la toile claque
  gybe(pan = 0, v = 1) { this.tone('sine', 110, 60, 0.25, 0.3 * v, pan, 0.3); this.burst(this.pink, 'bandpass', 700, 0.8, 0.4, 0.25 * v, pan, 0.25, 2400); this.burst(this.white, 'highpass', 2500, 0.7, 0.12, 0.08 * v, pan, 0.1); }
  // la proue retombe dans le creux d'une vague
  slap(pan = 0, v = 1) { this.tone('sine', 85, 42, 0.3, 0.35 * v, pan, 0.25); this.burst(this.white, 'bandpass', 1200, 0.7, 0.5, 0.22 * v, pan, 0.3, 3200); }
  // coque qui racle le sable ou les galets
  hullScrape(pan = 0, v = 1) { this.burst(this.brown, 'lowpass', 420, 0.8, 0.7, 0.35 * v, pan, 0.15); this.burst(this.white, 'bandpass', 1900, 2, 0.5, 0.06 * v, pan, 0.1); }
  // corne de brume, klaxon, carillon électrique
  horn(kind = 'boat', pan = 0, v = 1) {
    if (kind === 'quad') { for (const d of [0, 0.32]) { this.tone('square', 420, 418, 0.24, 0.05 * v, pan, 0.2, d); this.tone('square', 525, 522, 0.24, 0.035 * v, pan, 0.2, d); } return; }
    if (kind === 'elec') { [880, 1108, 1320].forEach((f, i) => this.tone('sine', f, f * 0.998, 0.5, 0.05 * v, pan, 0.4, i * 0.12)); return; }
    this.tone('sawtooth', 196, 194, 1.3, 0.07 * v, pan, 0.6); this.tone('sawtooth', 247, 245, 1.3, 0.05 * v, pan, 0.6); this.tone('sine', 98, 97, 1.3, 0.1 * v, pan, 0.6);
  }
  thud(pan = 0, delay = 0) { this.tone('sine', 95, 55, 0.2, 0.35, pan, 0.3, delay); this.burst(this.pink, 'lowpass', 500, 1, 0.15, 0.2, pan, 0.2, undefined, delay); }
  click() { this.tone('sine', 1500, 1200, 0.04, 0.05, 0, 0); }
  page() { this.burst(this.white, 'bandpass', 3000, 0.7, 0.18, 0.05, 0, 0, 1200); }
  notify() { this.tone('sine', 880, 870, 0.18, 0.05, 0, 0.3); this.tone('sine', 1320, 1310, 0.25, 0.035, 0, 0.3, 0.09); }
  hooves(pan = 0, v = 1) { for (let i = 0; i < 10; i++) { const d = i * 0.095 + Math.random() * 0.02; this.tone('sine', 90 + Math.random() * 30, 50, 0.08, 0.12 * v * (1 - i / 12), pan, 0.3, d); this.burst(this.pink, 'lowpass', 700, 1, 0.06, 0.06 * v * (1 - i / 12), pan, 0.2, undefined, d); } }
}
