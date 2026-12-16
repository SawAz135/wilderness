// WILDERNESS — déplacement en première personne : marche, course, saut, chutes, pentes, gué, nage, courant
import * as THREE from 'three';
import { clamp, lerp, smooth } from './noise.js';
import { riverX, floorZ, riverW, BOUNDS } from './world.js';
import { CAPACITY, MAX_LOAD } from './items.js';

export class Player {
  constructor(world, veg, build) {
    this.world = world; this.veg = veg; this.build = build;
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.yaw = 0; this.pitch = 0;
    this.onGround = true; this.swim = false; this.wade = 0; this.crouch = false;
    this.eyeY = 0; this.eyeH = 1.66; this.bobPhase = 0; this.bob = new THREE.Vector3();
    this.land = 0; this.landV = 0; this.speed = 0; this.surface = 'herbe';
    this.events = []; this.fallStartY = 0; this.sprinting = false;
    this.roll = 0; this.shake = 0;
    this.groundN = new THREE.Vector3(0, 1, 0);
  }
  place(x, y, z, yaw = 0) { this.pos.set(x, y, z); this.eyeY = y + this.eyeH; this.vel.set(0, 0, 0); this.yaw = yaw; }
  groundAt(x, z, y) {
    let h = this.world.height(x, z);
    // sol creusé (trou, galerie) : le volume remplace le relief d'origine
    if (this.dig) { const d = this.dig.ground(x, z, y); if (d !== null) h = d; }
    const r = this.veg.supportAt(x, z, y); if (r > h) h = r;
    const b = this.build ? this.build.supportAt(x, z, y) : -Infinity; if (b > h) h = b;
    if (this.extraSupport) { const e = this.extraSupport(x, z, y); if (e > h) h = e; }
    // lac gelé : la glace porte si elle est assez épaisse
    if (this.iceAt) { const ice = this.iceAt(x, z); if (ice !== null && ice > h && y > ice - 0.4) h = ice; }
    return h;
  }
  currentAt(x, z) {
    // courant de la rivière : sens nord → sud, vitesse selon la pente du lit
    const d = Math.abs(x - riverX(z)), w = riverW(z) * 0.5 + 4;
    if (d > w || z < -7400 || z > 5900) return null;
    const slope = Math.max(0, floorZ(z - 20) - floorZ(z + 20)) / 40;
    const sp = clamp(0.35 + slope * 9, 0.3, 3.2) * (1 - smooth(w * 0.5, w, d));
    const dx = riverX(z + 1) - riverX(z), l = Math.hypot(dx, 1);
    return { x: dx / l * sp, z: 1 / l * sp, sp };
  }
  update(dt, inp, body, inv, opts = {}) {
    const W = this.world, p = this.pos;
    this.events.length = 0;
    // regard
    this.yaw -= inp.lookX; this.pitch = clamp(this.pitch - inp.lookY, -1.45, 1.45);
    // charge portée
    const load = inv.weight();
    const loadF = load <= CAPACITY ? 1 : Math.max(0.35, 1 - (load - CAPACITY) / (MAX_LOAD - CAPACITY) * 0.65);
    const groundH = this.groundAt(p.x, p.z, p.y);
    // sous terre : ni rivière ni lac au-dessus de la tête ne noient la galerie
    this.under = !!this.dig && this.dig.under(p.x, p.z, p.y);
    const wl = this.under ? groundH - 5 : W.waterLevel(p.x, p.z);
    const depth = wl - groundH;
    this.swim = depth > 1.3;
    this.wade = this.swim ? 0 : clamp(depth / 1.3, 0, 1);
    // pente locale
    const e = 0.6;
    let hx = W.height(p.x + e, p.z) - W.height(p.x - e, p.z), hz = W.height(p.x, p.z + e) - W.height(p.x, p.z - e);
    if (this.dig && this.dig.col(p.x, p.z)) { const q = this.dig.slope(p.x, p.z, p.y); if (q) { hx = q.hx * 2 * e; hz = q.hz * 2 * e; } }
    this.groundN.set(-hx / (2 * e), 1, -hz / (2 * e)).normalize();
    const slope = Math.hypot(hx, hz) / (2 * e);
    // intention de déplacement
    const mx = inp.moveX, mz = inp.moveZ, ml = Math.min(1, Math.hypot(mx, mz));
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    let dx = (fx * -mz + rx * mx), dz = (fz * -mz + rz * mx);
    const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
    const wantSprint = inp.sprint && ml > 0.5 && mz < 0.3 && body.stamina > 2 && load <= CAPACITY + 4 && !this.crouch && !this.stooped;
    this.sprinting = wantSprint && (this.onGround || this.swim);
    let spd = this.swim ? (this.sprinting ? 1.9 : 1.15) : this.crouch || this.stooped ? 1.3 : this.sprinting ? 5.4 : 2.45;
    spd *= loadF * (1 - this.wade * 0.55) * (body.energy < 10 ? 0.7 : 1) * (body.health < 20 ? 0.75 : 1) * (opts.slow ? 0.35 : 1);
    // neige profonde : on s'enfonce à chaque pas ; les raquettes portent
    const snow = this.swim ? 0 : (opts.snow || 0);
    this.snowSink = lerp(this.snowSink || 0, snow * (opts.snowshoes ? 0.08 : 0.42), 1 - Math.exp(-dt * 3));
    if (snow > 0.05) spd *= 1 - snow * (opts.snowshoes ? 0.2 : 0.68);
    if (snow > 0.05 && ml > 0) body.drain(dt * snow * (opts.snowshoes ? 1.5 : 5));
    // montée : ralentit selon la pente dans la direction de marche
    if (!this.swim && ml > 0) {
      const up = -(this.groundN.x * dx + this.groundN.z * dz) / Math.max(this.groundN.y, 0.2);
      if (up > 0) spd *= clamp(1 - up * 0.55, 0.15, 1);
      if (up > 1.05) spd *= 0.15;
    }
    const tvx = dx * spd * ml, tvz = dz * spd * ml;
    const acc = this.swim ? 3 : this.onGround ? (ml > 0 ? 11 : 14) : 1.6;
    const k = 1 - Math.exp(-acc * dt);
    this.vel.x += (tvx - this.vel.x) * k; this.vel.z += (tvz - this.vel.z) * k;
    // paroi trop raide : on glisse… sauf si l'on grimpe, corde à la ceinture, en poussant vers le haut
    const upward = ml > 0 && -(this.groundN.x * dx + this.groundN.z * dz) > 0.3;
    this.climbing = !!opts.rope && this.onGround && !this.swim && slope > 1.0 && upward && body.stamina > 1;
    if (this.climbing) {
      // progression lente et coûteuse, prise après prise ; on reste plaqué à la paroi
      const cs = 0.75 * (opts.snow ? 0.7 : 1);
      this.vel.x = dx * cs * ml; this.vel.z = dz * cs * ml;
      body.drain(dt * 10); this.climbT = (this.climbT || 0) + dt;
    } else if (this.onGround && !this.swim && slope > 1.15) {
      this.vel.x += this.groundN.x * 9 * dt; this.vel.z += this.groundN.z * 9 * dt;
      this.climbT = 0;
    } else this.climbT = 0;
    // courant
    let cur = null;
    if (this.swim || this.wade > 0.4) {
      cur = this.currentAt(p.x, p.z);
      if (cur) { const f = this.swim ? 1 : 0.35; this.vel.x += (cur.x * f - this.vel.x * 0) * dt * 1.6; this.vel.z += cur.z * f * dt * 1.6; }
    }
    this.current = cur;
    // endurance
    if (this.sprinting) body.drain(dt * (this.swim ? 14 : 11));
    else if (this.swim) body.drain(dt * 3.5);
    body.activity = this.swim ? 1.6 : this.sprinting ? 2.2 : ml > 0 ? 1.15 : 1;
    // vertical
    if (this.swim) {
      // en mer, le nageur monte et descend avec la houle (même formule que la surface dessinée)
      const surf = this.waveAt ? this.waveAt(p.x, p.z, wl) : wl;
      const target = surf - 1.38 + Math.sin(performance.now() * 0.002) * 0.04;
      this.vel.y += (target - p.y) * 6 * dt - this.vel.y * 3 * dt;
      if (inp.jump && body.stamina > 5) { this.vel.y = Math.max(this.vel.y, 1.5); }
      this.onGround = false;
    } else {
      this.vel.y -= 9.81 * dt;
      if (inp.jump && this.onGround && body.stamina > 6 && this.wade < 0.6) {
        this.vel.y = 4.1 * (load > CAPACITY ? 0.75 : 1); this.onGround = false; body.drain(7);
        this.events.push({ t: 'jump' }); this.fallStartY = p.y;
      }
    }
    // intégration
    const ox = p.x, oz = p.z;
    this.ox = ox; this.oz = oz;
    p.x += this.vel.x * dt; p.z += this.vel.z * dt; p.y += this.vel.y * dt;
    // limites du territoire
    const B = BOUNDS, m = 60;
    if (p.x < B.x0 + m || p.x > B.x1 - m || p.z < B.z0 + m || p.z > B.z1 - m) { p.x = clamp(p.x, B.x0 + m, B.x1 - m); p.z = clamp(p.z, B.z0 + m, B.z1 - m); this.events.push({ t: 'border' }); }
    // collisions
    this.veg.collide(p, 0.32);
    if (this.build) this.build.collide(p, 0.32);
    if (this.extraCollide) this.extraCollide(p, 0.32);
    const gh = this.groundAt(p.x, p.z, p.y);
    if (!this.swim) {
      if (p.y <= gh + 0.02) {
        if (!this.onGround) {
          const impact = -this.vel.y;
          this.landV = Math.min(impact * 0.05, 0.25);
          this.events.push({ t: 'land', v: impact });
          if (impact > 8.5) this.events.push({ t: 'fall', dmg: Math.pow(impact - 8.5, 2) * 2.6 });
        }
        p.y = gh; this.vel.y = 0; this.onGround = true;
      } else if (this.onGround && this.vel.y <= 0 && p.y - gh < (this.climbing ? 1.2 : 0.55)) {
        // descente : rester collé au sol si la marche n'est pas trop haute
        p.y = gh; this.vel.y = 0;
      } else {
        if (this.onGround) this.fallStartY = p.y;
        this.onGround = false;
      }
    } else if (p.y < gh) p.y = gh;
    // marche réelle (pour la caméra et les pas)
    const moved = Math.hypot(p.x - ox, p.z - oz);
    this.speed = moved / Math.max(dt, 1e-4);
    // surface
    this.surface = this.surfaceAt(p.x, p.z, gh, wl, slope);
    // balancement de tête et pas
    if ((this.onGround || this.swim) && this.speed > 0.2) {
      const stride = this.swim ? 1.4 : this.sprinting ? 2.1 : 1.55;
      const prev = this.bobPhase;
      this.bobPhase += moved / stride;
      if (Math.floor(prev * 2) !== Math.floor(this.bobPhase * 2)) this.events.push({ t: 'step', s: this.surface, run: this.sprinting, wade: this.wade, swim: this.swim });
    } else this.bobPhase = lerp(this.bobPhase, Math.round(this.bobPhase * 2) / 2, 1 - Math.exp(-dt * 4));
    const amp = this.swim ? 0.05 : clamp(this.speed / 2.5, 0, 1.5) * (this.crouch ? 0.6 : 1);
    const ph = this.bobPhase * Math.PI * 2;
    // cycle de marche (bobPhase +1 = deux pas) : la tête oscille latéralement une fois par cycle (au-dessus du pied d'appui)
    // et descend à chaque pose du talon, deux fois par cycle
    this.bob.set(Math.sin(ph) * 0.024 * amp, -Math.pow(Math.abs(Math.cos(ph)), 1.5) * 0.032 * amp + 0.016 * amp, 0);
    this.roll = lerp(this.roll, -inp.moveX * 0.018 + Math.sin(ph) * 0.005 * amp, 1 - Math.exp(-dt * 6));
    // amorti d'atterrissage (ressort)
    this.land += (this.landV - this.land) * Math.min(1, dt * 20); this.landV *= Math.exp(-dt * 7);
    // hauteur des yeux lissée (marches, cailloux)
    // voûte basse : on avance courbé, la tête sous la roche
    const ceilEye = this.lowCeil ? clamp(this.lowCeil - 0.2, 0.9, this.eyeH) : this.eyeH;
    this.stooped = !!this.lowCeil && ceilEye < this.eyeH - 0.05;
    const eh = Math.min(this.crouch ? 1.05 : this.eyeH, ceilEye) - (this.snowSink || 0);
    const targetEye = p.y + eh;
    this.eyeY = this.swim ? targetEye : (Math.abs(targetEye - this.eyeY) > 1.2 ? targetEye : lerp(this.eyeY, targetEye, 1 - Math.exp(-dt * 18)));
    this.shake *= Math.exp(-dt * 5);
  }
  surfaceAt(x, z, h, wl, slope) {
    const W = this.world;
    if (this.under) return this.dig.H(x, z) - h > 2.2 ? 'roche' : 'gravier';   // galerie : terre battue puis roche
    if (this.iceAt && this.iceAt(x, z) !== null) return 'glace';   // la glace avant l'eau : elle la recouvre
    if (wl > h - 0.05) return 'eau';
    if (this.build && this.build.onWood) return 'bois';
    if (h > (this.snowline || 9999) - 40) return 'neige';
    if (slope > 0.8 || h > 2250) return 'roche';
    const d = W.distRiver(x, z);
    if (d < riverW(z) * 0.5 + 9) return 'gravier';
    const f = W.forest(x, z, h, slope);
    if (f > 0.4) return 'foret';
    return 'herbe';
  }
  // caméra : position des yeux + balancement + secousses
  // hands : gestes qui penchent la tête vers les mains (tangage ajouté, abaissement du corps pour ramasser)
  applyCamera(cam, t, hands) {
    const dip = hands ? Math.max(0, hands.camDip) : 0;
    let ep = hands ? hands.camPitch : 0;
    if (this.swim || this.climbing) ep *= 0.3;
    // ne pas dépasser la verticale : le tangage réellement appliqué est rendu aux mains
    ep = clamp(this.pitch + ep, -1.5, 1.5) - this.pitch;
    if (hands) hands.camPitchApplied = ep;
    cam.position.set(this.pos.x + this.bob.x * Math.cos(this.yaw), this.eyeY + this.bob.y - this.land - dip, this.pos.z - this.bob.x * Math.sin(this.yaw));
    const sh = this.shake;
    const sx = sh ? (Math.sin(t * 61) * 0.6 + Math.sin(t * 37) * 0.4) * sh * 0.02 : 0;
    const sy = sh ? (Math.sin(t * 53) * 0.5 + Math.sin(t * 29) * 0.5) * sh * 0.02 : 0;
    cam.rotation.set(this.pitch + ep + sy, this.yaw + sx, this.roll, 'YXZ');
  }
  dir(out) {
    const cp = Math.cos(this.pitch);
    return out.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
  }
}
