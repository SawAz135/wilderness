// WILDERNESS — corps du survivant : calories, eau, chaleur corporelle, énergie, santé, humidité, endurance
import { clamp, lerp, smooth } from './noise.js';

export const KCAL_MAX = 2400;

export class Body {
  constructor() {
    this.kcal = 1900; this.water = 82; this.temp = 37.0; this.energy = 88; this.health = 100;
    this.wet = 0; this.stamina = 100; this.sick = 0; // nausée (secondes de jeu restantes)
    this.bleed = 0;  // saignement 0..1 (morsure, chute) : se referme seul s'il est faible, sinon il faut un pansement
    this.feel = 15; this.activity = 1; this.asleep = false;
    this.warn = {};
  }
  // gdt : secondes de jeu écoulées ; env : conditions autour du joueur
  update(gdt, rdt, env) {
    const a = this.activity; // 1 repos/marche, 2.2 course, 3 effort (abattage), 1.4 nage
    // température ressentie
    let feel = env.air - Math.max(0, (env.alt - 400)) * 0.0065;
    const ins = env.ins || 0, wp = env.wp || 0;
    // les couches coupent le vent (une cape de fourrure surtout), mais trempées elles n'isolent presque plus
    // un abri colmaté au torchis (shelterQ) ne laisse presque plus passer le vent
    const sq = env.shelter ? (env.shelterQ || 0) : 0;
    feel -= env.wind * (env.shelter ? 1 - Math.min(0.85, sq * 0.15) : 7) * (1 - Math.min(0.55, ins * 0.035));
    feel += env.sun * 4;
    feel -= this.wet * 7;
    feel += env.fire;
    if (env.shelter) feel += 3 + sq;
    if (env.inWater) feel -= 9;
    feel += (a - 1) * 4;
    if (this.asleep && env.bed) feel += 4 + (env.bedQ || 0);
    this.feel = feel;
    // chaleur corporelle : confort autour de 13 °C ressentis en vêtements de laine ; chaque couche
    // portée abaisse ce seuil (isolation en « °C gagnés »), sauf si elle est mouillée
    const comfort = 13 - ins * (1 - this.wet * 0.6);
    this.comfort = comfort;
    if (feel < comfort) this.temp -= (comfort - feel) * 1.6e-5 * gdt;
    else this.temp += Math.min((feel - comfort) * 2.2e-5 + 6e-5, 4e-4) * gdt * (this.temp < 37 ? 1 : 0.15);
    this.temp = clamp(this.temp, 30, 38.6);
    if (this.temp > 37.6 && feel < 30) this.temp -= 1e-4 * gdt;
    // humidité : pluie, eau, séchage
    if (env.inWater) this.wet = 1;
    else {
      this.wet += env.rain * (env.shelter ? 0 : 1) * (1 - wp) * gdt / 900;
      if (env.snow > 0.15 && !env.shelter) this.wet += Math.min(1, env.snow) * (1 - wp * 0.8) * gdt / 3600;   // neige fondue dans les jambières
      const dry = (env.fire > 2 ? 1 / 900 : 0) + env.sun * (1 / 5400) + (env.air > 15 ? 1 / 7200 : 1 / 14400);
      this.wet -= dry * gdt * (env.rain > 0.1 && !env.shelter ? 0.2 : 1);
    }
    this.wet = clamp(this.wet, 0, 1);
    // dépense calorique et hydrique
    const cold = this.temp < 36.6 ? 1.35 : 1;
    this.kcal -= (2050 / 86400) * gdt * (this.asleep ? 0.75 : a) * cold;
    const heat = env.air > 24 ? 1.5 : 1;
    this.water -= (100 / (1.15 * 86400)) * gdt * (this.asleep ? 0.6 : (0.6 + 0.4 * a)) * heat * (this.sick > 0 ? 1.8 : 1);
    if (this.sick > 0) { this.sick -= gdt; this.kcal -= 600 / 86400 * gdt; }
    // énergie
    if (this.asleep) this.energy += 100 / (7 * 3600) * gdt * (env.bed ? 1 + (env.bedQ || 0) * 0.08 : 0.6) * (this.temp < 36 ? 0.4 : 1);
    else this.energy -= 100 / (18 * 3600) * gdt * (a > 1.5 ? 1.5 : 1);
    this.kcal = clamp(this.kcal, 0, KCAL_MAX); this.water = clamp(this.water, 0, 100); this.energy = clamp(this.energy, 0, 100);
    // santé
    let dmg = 0;
    if (this.kcal <= 0) dmg += 1.2 / 3600 * gdt;
    if (this.water <= 0) dmg += 5 / 3600 * gdt;
    if (this.temp < 35) dmg += (35 - this.temp) * 7 / 3600 * gdt;
    if (this.energy <= 0) dmg += 0.8 / 3600 * gdt;
    if (this.bleed > 0) {
      dmg += this.bleed * 32 / 3600 * gdt * (this.asleep ? 0.6 : 1);
      // une petite plaie coagule seule ; une grosse continue tant qu'elle n'est pas bandée
      this.bleed = Math.max(0, this.bleed - (this.bleed < 0.35 ? 1 / 2400 : 1 / 14400) * gdt);
    }
    this.health -= dmg;
    const fine = this.kcal > KCAL_MAX * 0.25 && this.water > 25 && this.temp > 36.2 && this.sick <= 0 && this.bleed <= 0;
    if (fine && dmg === 0) this.health += (this.asleep ? 6 : 2) / 3600 * gdt;
    this.health = clamp(this.health, 0, 100);
    // endurance (temps réel)
    const maxSt = 40 + 60 * smooth(0, 35, this.energy) * (this.kcal > 100 ? 1 : 0.6);
    this.maxStamina = maxSt;
    if (!this.draining) this.stamina += rdt * (this.temp < 35.5 ? 8 : 16);
    this.stamina = clamp(this.stamina, 0, maxSt);
    this.draining = false;
  }
  drain(v) { this.stamina = Math.max(0, this.stamina - v); this.draining = true; }
  eat(item, rnd) {
    this.kcal = Math.min(KCAL_MAX, this.kcal + item.food);
    if (item.drink) this.water = Math.min(100, this.water + item.drink);
    if (item.sick && rnd < item.sick) { this.sick = 3 * 3600; return 'sick'; }
    return 'ok';
  }
  drink(amount, risk, rnd) {
    this.water = Math.min(100, this.water + amount);
    if (risk && rnd < risk) { this.sick = Math.max(this.sick, 4 * 3600); return 'sick'; }
    return 'ok';
  }
  // états lisibles pour l'interface
  states() {
    const s = [];
    const kp = this.kcal / KCAL_MAX * 100;
    if (kp < 30) s.push({ k: 'faim', label: kp < 10 ? 'Affamé' : 'Faim', lvl: kp < 10 ? 2 : 1 });
    if (this.water < 30) s.push({ k: 'soif', label: this.water < 10 ? 'Déshydraté' : 'Soif', lvl: this.water < 10 ? 2 : 1 });
    if (this.temp < 36.3) s.push({ k: 'froid', label: this.temp < 35 ? 'Hypothermie' : 'Froid', lvl: this.temp < 35 ? 2 : 1 });
    if (this.energy < 25) s.push({ k: 'fatigue', label: this.energy < 8 ? 'Épuisé' : 'Fatigué', lvl: this.energy < 8 ? 2 : 1 });
    if (this.wet > 0.35) s.push({ k: 'mouille', label: 'Trempé', lvl: this.wet > 0.8 ? 2 : 1 });
    if (this.sick > 0) s.push({ k: 'malade', label: 'Nauséeux', lvl: 1 });
    if (this.bleed > 0.02) s.push({ k: 'sang', label: this.bleed > 0.5 ? 'Hémorragie' : 'Saigne', lvl: this.bleed > 0.5 ? 2 : 1 });
    if (this.health < 40) s.push({ k: 'sante', label: 'Blessé', lvl: this.health < 15 ? 2 : 1 });
    return s;
  }
  toJSON() { const { kcal, water, temp, energy, health, wet, sick, bleed } = this; return { kcal, water, temp, energy, health, wet, sick, bleed }; }
  load(o) { if (o) Object.assign(this, o); }
}
