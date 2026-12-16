// WILDERNESS — la partie : temps, interactions, outils, abattage, feu à l'archet, cuisine, pêche, construction,
// sommeil, mort, journal, sauvegarde, synchronisation à deux.
import * as THREE from 'three';
import { Cloud } from './cloud.js';
export const EXP_N = 340;
const TRAIL_MAX = 3000;
import { World, riverX, riverW, floorZ, PLACES, LAKES, MARSH_LVL, MAP, SEA, TIDE_AMP, TIDE_PERIOD, ISLES, coastZ, coastDist, ell } from './world.js';
import { Terrain, L_NEAR, L_FAR } from './terrain.js';
import { Sky, DAY, seasonOf, SEASONS, yearPos } from './sky.js';
import { Water } from './water.js';
import { Ocean } from './ocean.js';
import { Vegetation, VEG_UNI, SPECIES, PICK } from './vegetation.js';
import { Fires } from './fire.js';
import { Builder, PIECES } from './build.js';
import { Fauna } from './fauna.js';
import { Player } from './player.js';
import { Hands } from './hands.js';
import { Body, KCAL_MAX } from './survival.js';
import { Inventory, ITEMS, RECIPES, CAPACITY, MAX_LOAD, itemModel, WEAR_SLOTS, SLOT_NAMES } from './items.js';
import { Spears } from './hunt.js';
import { Predators } from './predators.js';
import { Home, PLANTS } from './home.js';
import { Shelters } from './shelters.js';
import { Harvest } from './harvest.js';
import { Excavation, oreN, oreThr } from './dig.js';
import { FX } from './fx.js';
import { Net } from './net.js';
import { Avatar } from './avatar.js';
import { U } from './shaders.js';
import { Destiny } from './destiny.js';
import { Settlement } from './settlement.js';
import { Vehicles } from './vehicles.js';
import { People } from './npc.js';
import { Industry } from './industry.js';
import { Storm } from './storm.js';
import { clamp, lerp, smooth, hash2 } from './noise.js';

export const SEED = 7319;
export const TIME_SCALE = 24;
const START_T = 7 * DAY + 6.15 * 3600;
export const SAVE_KEY = 'wilderness.save.v1', GUEST_KEY = 'wilderness.guest.v1';
let uid = 0;
const PICK_GESTURE = {
  branche: { kind: 'small' }, pierre: { kind: 'small' }, silex: { kind: 'small' }, champignon: { kind: 'small' },
  baies: { kind: 'pluck', mat: 0x4f6b2a }, fibres: { kind: 'pull', mat: 0x4a3626 }, amadou: { kind: 'bark', mat: 0x8a6e52 },
  argile: { kind: 'scoop', mat: 0x7e7466 },
  coquillage: { kind: 'small' }, boisFlotte: { kind: 'two' }, algues: { kind: 'pull', mat: 0xcdb98e }, coco: { kind: 'small' }, crabe: { kind: 'catch' },
  ail: { kind: 'pluck', mat: 0x3f7a2e }, morille: { kind: 'small' },
};
const PICK_NOTE = {
  coquillage: 'Des coquillages sur la laisse de mer. Brisés, ils coupent comme du silex.',
  boisFlotte: 'Du bois flotté, blanc comme de l’os. La mer en rejette à chaque marée.',
  algues: 'Des algues échouées. Salées, mais elles se mangent.',
  coco: 'Une noix de coco tombée. Du lait et de la chair : un repas entier.',
  crabe: 'Un crabe attrapé à la main, pinces en l’air. Il faudra le griller.',
  ail: 'Un tapis d’ail des ours sous les arbres. L’odeur monte dès qu’on marche dedans. Ça se mange cru.',
  morille: 'Une morille ! Le champignon le plus recherché du printemps. Mais crue, elle rend malade : au feu d’abord.',
};
const FUEL_LABEL = { buche: 'Ajouter une bûche', tourbe: 'Ajouter de la tourbe', charbon: 'Ajouter du charbon', branche: 'Ajouter une branche', ecorce: 'Ajouter de l’écorce', herbe: 'Ajouter de l’herbe sèche' };
const CARC_NAME = { deer: 'le cerf', wolf: 'le loup', bear: 'l’ours' };
const newId = (p) => p + Date.now().toString(36) + (uid++).toString(36) + Math.floor(Math.random() * 1296).toString(36);

export class Game {
  constructor(app) {
    this.app = app; this.scene = app.scene; this.renderer = app.renderer; this.q = app.quality;
    this.audio = app.audio; this.ui = null;
    this.time = START_T; this.timeScale = TIME_SCALE;
    this.mode = 'menu';
    this.journal = []; this.flags = {}; this.held = null;
    this.name = 'Toi'; this.color = 0;
    this.drops = new Map();
    this.explored = new Uint8Array(EXP_N * EXP_N);
    this.trail = [];             // trace des pas pour la carte : x, z tous les ~25 m
    this.bedId = null;
    this.target = null; this.ctxActions = [];
    this.cook = null; this.firebow = null; this.blow = null; this.sleep = null; this.dead = null; this.craft = null; this.butcher = null;
    this.worn = {};               // vêtements portés : emplacement -> identifiant
    this.avatars = new Map();
    this._v = new THREE.Vector3(); this._d = new THREE.Vector3(); this._af = new THREE.Vector3(); this._au = new THREE.Vector3();
    this.lastSave = 0; this.spoilT = 0; this.exploreT = 0; this.placeT = 0; this.lastPlace = null;
  }
  async init(progress) {
    const W = this.world = new World(SEED);
    await W.bakeAsync(p => progress(0.05 + p * 0.45, 'Relief du territoire'));
    progress(0.5, 'Ciel et eaux');
    this.terrain = new Terrain(W, this.scene, U);
    this.sky = new Sky(this.scene, SEED);
    this.storm = new Storm(this.scene, W, this.audio);
    this.sky.clearUntil = START_T + 10 * 3600;
    const wx = this.sky.wxSegment.bind(this.sky);
    this.sky.wxSegment = (k) => (k * 4 * 3600 < this.sky.clearUntil ? 0 : wx(k));
    this.water = new Water(W, this.scene);
    await tick(); progress(0.6, 'Océan');
    this.ocean = new Ocean(W, this.scene);
    await tick(); progress(0.62, 'Forêts');
    this.veg = new Vegetation(W, this.scene, this.renderer, this.q);
    this.fires = new Fires(this.scene, W);
    this.build = new Builder(this.scene, W, this.veg, this.veg.leafMat[0]);
    this.fauna = new Fauna(this.scene, W, this.veg);
    this.player = new Player(W, this.veg, this.build);
    this.player.waveAt = (x, z, wl) => (W.isSea(x, z) ? this.ocean.heightAt(x, z, U.uTime.value) : wl);
    this.ice = 0; this.iceHoles = [];
    this.player.iceAt = (x, z) => this.iceAt(x, z);
    this.hands = new Hands(this.scene);
    this.hands.onFx = (ev, name, G) => {
      const A = this.audio; if (!A || !A.on) return;
      if (ev === 'rub' || ev === 'brush') A.rustle();
      else if (ev === 'puff') A.blow();
      else if (G && A.gather) A.gather(ev, G);
    };
    this.body = new Body();
    this.inv = new Inventory();
    this.fx = new FX(this.scene);
    this.net = new Net(this);
    this.spears = new Spears(this);
    this.preds = new Predators(this);
    this.home = new Home(this);
    this.shelters = new Shelters(this);
    this.harvest = new Harvest(this);
    // creuser pour de vrai : trous, galeries, grottes (terrain volumique local)
    this.dig = new Excavation(this); this.player.dig = this.dig; this.caveK = 0;
    this.veg.holeAt = (x, y, z) => !!this.dig.col(x, z) && this.dig.dens(x, y - 0.12, z) < 0;
    this.veg.imp.lights = { sun: this.sky.sun, hemi: this.sky.hemi };
    this.build.extraShelter = (x, y, z) => this.shelters.sheltered(x, y, z);
    this.veg.exclude = (x, z) => this.shelters.covers(x, z);
    // le destin et les établissements qui en découlent
    this.destiny = new Destiny(this);
    this.people = new People(this);
    this.settle = new Settlement(this);
    const shelterRock = this.build.extraShelter;
    this.build.extraShelter = (x, y, z) => shelterRock(x, y, z) || this.settle.sheltered(x, y, z);
    this.veh = new Vehicles(this);
    this.industry = new Industry(this);
    this.drive = null;
    this.player.extraCollide = (p, r) => { this.shelters.collide(p, r); this.settle.collide(p, r); this.veh.collide(p, r); this.dig.collide(p, r, this.player); };
    this.player.extraSupport = (x, z, y) => this.settle.supportAt(x, z, y);
    this.racks = () => this.home.racksList(); this.rackRaid = (r) => this.home.raid(r);
    this.dropMeshes = new Map();
    progress(0.7, 'Premier regard');
    const s = W.spawn();
    this.spawn = s;
    this.player.place(s.x, s.y, s.z, Math.PI * 0.15);
  }
  // ------------------------------------------------------------------ préparation du terrain autour d'un point (chargement)
  async warm(x, z, progress, from = 0.7, to = 1) {
    const cam = new THREE.Vector3(x, this.world.height(x, z) + 2, z);
    let it = 0;
    while (it++ < 400) {
      const pend = this.terrain.pending(cam);
      this.terrain.update(cam, 12);
      const vb = this.veg.update(cam, 0, 6, 14);
      progress(lerp(from, to, Math.min(1, it / 60)), 'Premier regard');
      await tick();
      if (pend === 0 && vb === 0) break;
    }
  }
  // ------------------------------------------------------------------ nouvelle partie / chargement
  newGame(name, color) {
    this.name = name || 'Toi'; this.color = color || 0;
    this.time = START_T; this.journal = [];
    this.inv.load([]); this.body = new Body(); this.worn = {}; this.ice = 0;
    this.destiny.reset(); this.settle.reset(); this.people.reset(); this.veh.reset(); this.industry.reset(); this.dig.load([]);
    this.player.place(this.spawn.x, this.spawn.y, this.spawn.z, Math.PI * 0.15);
    this.write('Je me réveille sur la rive de la Claire. Le printemps est froid à l’aube. Rien dans les mains.');
  }
  hasSave() { return !!readKey(SAVE_KEY, 'save'); }
  saveInfo() {
    try { const s = JSON.parse(readKey(SAVE_KEY, 'save')); return s ? this.dateLabel(s.shared.time) : null; } catch (e) { return null; }
  }
  sharedState() {
    const fallen = [];
    for (const [id, D] of this.veg.dyn) if (D.state !== 'standing') fallen.push([id, +D.dir.toFixed(3), D.chops]);
    return {
      v: 1, time: Math.round(this.time), clearUntil: this.sky.clearUntil,
      removed: [...this.veg.removed], fallen,
      taken: [...this.veg.taken].map(([k, v]) => [k, Math.round(v)]),
      builds: [...this.build.list.values()].map(S => [S.id, S.type, +S.x.toFixed(2), +S.y.toFixed(2), +S.z.toFixed(2), +S.rot.toFixed(3)]),
      fires: [...this.fires.list.values()].map(F => [F.id, Math.round(F.fuel * 10) / 10, F.lit ? 1 : 0, Math.round((F.char || 0) * 100) / 100]),
      drops: [...this.drops.values()].map(d => [d.id, d.items, +d.x.toFixed(2), +d.y.toFixed(2), +d.z.toFixed(2)]),
      home: this.home.save(), ice: +this.ice.toFixed(3), harvest: this.harvest.save(),
      destiny: this.destiny.save(), vehicles: this.veh.save(), industry: this.industry.save(), dig: this.dig.save(),
    };
  }
  loadShared(S, hostPres) {
    // remet le monde à zéro puis applique l'état reçu
    for (const id of [...this.veg.dyn.keys()]) this.veg.removeDyn(id);
    this.veg.removed.clear(); this.veg.taken.clear(); this.veg.damage.clear();
    for (const id of [...this.build.list.keys()]) { this.home.detach(id); this.industry.detach(id); this.build.remove(id); }
    for (const id of [...this.fires.list.keys()]) this.fires.remove(id);
    for (const id of [...this.drops.keys()]) this.removeDrop(id);
    this.time = S.time || this.time; this.sky.clearUntil = S.clearUntil || 0;
    for (const id of S.removed || []) this.veg.removed.add(id);
    for (const [id, dir, chops] of S.fallen || []) { const t = this.veg.treeById(id); if (t) this.veg.placeFallen(t, dir, chops); }
    for (const [id, t] of S.taken || []) this.veg.taken.set(id, t);
    for (const [id, type, x, y, z, rot] of S.builds || []) this.placePiece(id, type, x, y, z, rot, false);
    for (const [id, fuel, lit, ch] of S.fires || []) { const F = this.fires.list.get(id); if (F) { F.fuel = fuel; F.lit = !!lit; F.pow = lit ? 1 : 0; F.char = ch || 0; this.fires.layout(F); } }
    for (const [id, items, x, y, z] of S.drops || []) this.addDrop(id, items, x, y, z);
    this.home.load(S.home); this.ice = S.ice || 0;
    this.harvest.load(S.harvest);
    this.destiny.load(S.destiny); this.settle.planDirty = true; this.settle.settleAll();
    this.veh.load(S.vehicles);
    this.industry.load(S.industry);
    this.dig.load(S.dig); this.dig.flush(this.player.pos);
    this.veg.dirty = true;
    if (hostPres && hostPres.p) {
      // le nouvel arrivant apparaît à côté de l'hôte
      const [x, , z] = hostPres.p, a = Math.random() * 6.28;
      const px = x + Math.cos(a) * 2.5, pz = z + Math.sin(a) * 2.5;
      this.player.place(px, this.world.height(px, pz), pz, hostPres.p[3]);
    }
    this.ui && this.ui.toast('Tu as rejoint le monde de ton partenaire');
    this.write('J’ai retrouvé ' + (hostPres && hostPres.nm ? String(hostPres.nm).slice(0, 20) : 'mon partenaire') + '.');
  }
  save(force) {
    const me = { p: [this.player.pos.x, this.player.pos.y, this.player.pos.z, this.player.yaw, this.player.pitch], body: this.body.toJSON(), inv: this.inv.toJSON(), held: this.held, bed: this.bedId, journal: this.journal.slice(-80), name: this.name, color: this.color, flags: this.flags, people: this.people.save(), veh: this.drive && this.veh.seat === 0 ? this.drive.type : null, explored: b64(this.explored), trail: this.trail.slice(-TRAIL_MAX * 2), worn: this.worn };
    const at = Date.now(), guest = this.net.mode !== 'solo' && !this.net.hosting;
    const json = guest ? JSON.stringify({ at, me, code: this.net.code }) : JSON.stringify({ v: 1, at, shared: this.sharedState(), me });
    Cloud.write(guest ? 'guest' : 'save', json, at, force);
    try { localStorage.setItem(guest ? GUEST_KEY : SAVE_KEY, json); return true; } catch (e) { return Cloud.state === 'on'; }
  }
  load() {
    let s; try { s = JSON.parse(readKey(SAVE_KEY, 'save')); } catch (e) { s = null; }
    if (!s) return false;
    this.loadShared(s.shared);
    this.applyMe(s.me);
    this.write('Je reprends la route.');
    return true;
  }
  applyMe(me) {
    if (!me) return;
    this.player.place(me.p[0], me.p[1], me.p[2], me.p[3]); this.player.pitch = me.p[4] || 0;
    this.body.load(me.body); this.inv.load(me.inv); this.bedId = me.bed || null;
    this.journal = me.journal || []; this.name = me.name || this.name; this.color = me.color || 0; this.flags = me.flags || {};
    this.people.load(me.people);
    this.veh.reenter = me.veh || null;
    if (me.explored) { try { this.explored = loadExplored(me.explored); } catch (e) { } }
    this.trail = Array.isArray(me.trail) ? me.trail.slice(-TRAIL_MAX * 2).map(v => Math.round(+v || 0)) : [];
    this.worn = {}; if (me.worn) for (const k of WEAR_SLOTS) if (me.worn[k] && ITEMS[me.worn[k]] && ITEMS[me.worn[k]].wear) this.worn[k] = me.worn[k];
    this.equip(me.held && this.inv.count(me.held) ? me.held : null, true);
  }
  guestMe() { try { const g = JSON.parse(readKey(GUEST_KEY, 'guest')); return g && g.me; } catch (e) { return null; } }
  // ------------------------------------------------------------------ temps
  dateLabel(t = this.time) {
    const d = Math.floor(t / DAY), s = seasonOf(t), day = d % 12 + 1;
    const h = Math.floor((t % DAY) / 3600), m = Math.floor((t % 3600) / 60);
    return { season: SEASONS[s], day, h, m, text: `${SEASONS[s]}, jour ${day}`, clock: `${String(h).padStart(2, '0')} h ${String(m).padStart(2, '0')}` };
  }
  syncTime(gt) { if (Math.abs(gt - this.time) > 120) this.time = gt; else this.time += (gt - this.time) * 0.05; }
  write(text) {
    const d = this.dateLabel();
    this.journal.push({ t: Math.round(this.time), d: `${d.text}, ${d.clock}`, text });
    this.ui && this.ui.journalChanged();
  }
  milestone(key, text) { if (this.flags[key]) return; this.flags[key] = 1; this.write(text); }
  // ------------------------------------------------------------------ équipement
  tools() { const ids = []; for (const s of this.inv.slots) if (ITEMS[s.id].tool && !ids.includes(s.id)) ids.push(s.id); return ids; }
  equip(id, silent) {
    if (id && !this.inv.count(id)) id = null;
    this.held = id; this.hands.setHeld(id);
    if (!silent) this.audio.click();
    this.ui && this.ui.heldChanged();
  }
  cycleTool() { const t = [null, ...this.tools()]; const i = t.indexOf(this.held); this.equip(t[(i + 1) % t.length]); }
  wear(kind, n = 1) {
    const s = this.inv.tool(kind); if (!s) return;
    s.dur -= n;
    if (s.dur <= 0) { this.inv.removeSlot(s); this.ui.toast(ITEMS[s.id].name + ' s’est brisé' + (ITEMS[s.id].name.endsWith('e') ? 'e' : '')); if (!this.inv.count(s.id)) this.equip(null); }
  }
  give(id, n, at) {
    // dans le sac si possible, sinon posé au sol
    let k = 0;
    while (k < n && this.inv.canCarry(id, 1)) { this.inv.add(id, 1, this.time); k++; }
    if (k) this.ui.gain(id, k);
    if (k < n) {
      const p = at || this.player.pos;
      this.dropItems([{ id, n: n - k }], p.x, this.world.height(p.x, p.z), p.z);
      this.ui.toast('Trop lourd : ' + ITEMS[id].name.toLowerCase() + ' posé au sol');
    }
  }
  // ------------------------------------------------------------------ objets posés au sol
  dropItems(items, x, y, z) {
    const id = newId('d');
    this.addDrop(id, items, x, y, z);
    this.net.emit(['drop', id, items, +x.toFixed(2), +y.toFixed(2), +z.toFixed(2)]);
  }
  addDrop(id, items, x, y, z) {
    if (this.drops.has(id)) return;
    const d = { id, items, x, y, z };
    this.drops.set(id, d);
    const g = new THREE.Group();
    items.slice(0, 4).forEach((it, i) => {
      if (!ITEMS[it.id]) return;
      const m = itemModel(it.id);
      if (it.q && items.length === 1) {
        // objet orienté (épieu planté) : le groupe est au centre de la hampe
        const w = new THREE.Group(); m.position.y = -0.95; w.add(m); w.quaternion.set(it.q[0], it.q[1], it.q[2], it.q[3]); g.add(w); d.tall = true; return;
      }
      m.position.set((i % 2) * 0.35 - 0.15, 0.06, Math.floor(i / 2) * 0.35 - 0.15);
      m.rotation.set(it.id === 'rondin' || it.id === 'buche' ? 0 : Math.PI / 2 * (ITEMS[it.id].tool ? 1 : 0), i * 1.3, 0);
      g.add(m);
    });
    g.position.set(x, y, z);
    g.traverse(o => { o.layers.set(L_NEAR); if (o.isMesh) o.castShadow = true; });
    this.scene.add(g); this.dropMeshes.set(id, g);
  }
  removeDrop(id) { const g = this.dropMeshes.get(id); if (g) this.scene.remove(g); this.dropMeshes.delete(id); this.drops.delete(id); }
  dropTarget(eye, dir) {
    let best = null, bd = 2.6;
    for (const d of this.drops.values()) {
      const ox = d.x - eye.x, oy = d.y + 0.1 - eye.y, oz = d.z - eye.z, t = ox * dir.x + oy * dir.y + oz * dir.z;
      if (t < 0 || t > 3) continue;
      const cx = eye.x + dir.x * t - d.x, cy = eye.y + dir.y * t - d.y - 0.1, cz = eye.z + dir.z * t - d.z;
      if (Math.hypot(cx, cy, cz) < (d.tall ? 0.9 : 0.6) && t < bd) { bd = t; best = d; }
    }
    return best;
  }
  // ------------------------------------------------------------------ évènements partagés
  applyRemote(e, P) {
    const [type] = e;
    if (this.home.onNet(e)) return;
    if (this.dig.onNet(e)) return;
    if (this.harvest.onNet(e)) return;
    if (this.destiny.onNet(e)) return;
    if (this.veh.onNet(e)) return;
    if (this.industry.onNet(e)) return;
    if (this.ttc && this.ttc.onNet(e, P)) return;
    if (type === 'icehole') { this.iceHoles.push({ x: e[1], z: e[2], r: 2.4, t: this.time }); this.audio.iceCrack(0.8); return; }
    const at = (x, z) => this.pan(x, z);
    switch (type) {
      case 'hit': { const t = this.veg.treeById(e[1]); if (t) { const D = this.veg.makeDyn(t); D.shake = 1; this.sfxAt(t.x, t.z, () => this.audio.chop(at(t.x, t.z).pan, at(t.x, t.z).vol)); this.fx.chips(t.x, t.y + 1, t.z, 0, 0, 8); } break; }
      case 'fell': { const t = this.veg.treeById(e[1]); if (t && !this.veg.removed.has(t.id)) this.fellTree(t, null, e[2]); break; }
      case 'chop': { const D = this.veg.dyn.get(e[1]); if (D) { D.chops = e[2]; this.logVisual(D); const p = D.logPts[0]; this.sfxAt(p.x, p.z, () => this.audio.chop(at(p.x, p.z).pan, at(p.x, p.z).vol * 0.8)); } break; }
      case 'logdone': this.veg.removeDyn(e[1]); break;
      case 'take': this.veg.take(e[1], e[2]); break;
      case 'bld': this.placePiece(e[1], e[2], e[3], e[4], e[5], e[6], true); break;
      case 'unbld': this.removePiece(e[1]); break;
      case 'fuel': { const F = this.fires.list.get(e[1]); if (F) { const was = F.lit; F.fuel = e[2]; if (e[3] && !was) this.fires.light(F); else F.lit = !!e[3]; this.fires.layout(F); } break; }
      case 'drop': this.addDrop(e[1], e[2], e[3], e[4], e[5]); break;
      case 'undrop': { const d = this.drops.get(e[1]); if (d) { if (e[2] && e[2].length) { this.removeDrop(e[1]); this.addDrop(e[1], e[2], d.x, d.y, d.z); } else this.removeDrop(e[1]); } break; }
      case 'sfx': if (e[1] === 'ignite') { this.audio.ignite(); } break;
    }
  }
  onPeerJoin(P, pres) {
    const A = new Avatar(this.scene, String(pres.nm || 'Partenaire').slice(0, 18), pres.c | 0);
    this.avatars.set(P.label, A); P.avatar = A;
    this.ui.toast((String(pres.nm || 'Ton partenaire').slice(0, 18)) + ' est arrivé');
    this.audio.notify();
    this.milestone('coop', 'Nous sommes deux désormais. Le territoire paraît moins vaste.');
  }
  onPeerLeave(P) {
    const A = this.avatars.get(P.label); if (A) { this.veh.dropBody(A); A.dispose(); }
    this.avatars.delete(P.label);
    this.ui.toast('Ton partenaire est parti');
    if (this.ttc) this.ttc.peerLeft();
    this.veh.peerLeft(P.label);
  }
  // joue un son placé à cet endroit du monde (HRTF, absorption de l'air, réverbération selon la distance)
  sfxAt(x, z, fn, y) { this.audio.at(x, y ?? this.world.height(x, z) + 1.2, z, fn); }
  soundEnv(P, S, sheltered, wl, dt) {
    const W = this.world, x = P.pos.x, z = P.pos.z, ey = P.eyeY, E = this._senv || (this._senv = { scanT: 0, indoor: 0, broad: 0.6, wet: 0, echo: null });
    E.scanT -= dt;
    if (E.scanT <= 0) { E.scanT = 1.5; this.echoScan(P, E); }
    E.indoor = lerp(E.indoor, sheltered ? 1 : 0, 1 - Math.exp(-dt * 3));
    const dR = W.distRiver(x, z) - riverW(z) * 0.5;
    const slope = Math.max(0, floorZ(z - 30) - floorZ(z + 30)) / 60;
    const rx = riverX(z);
    const near = this.fires.nearest(x, z, 25);
    const C = this.water.cascade;
    // rivage le plus proche (continent ou île) : ressac
    let sd = 1e9, sp = null;
    if (z > 7600) { const c = coastZ(x); sd = Math.abs(coastDist(x, z)); sp = { x, y: SEA + 0.5, z: c }; }
    for (const I of ISLES) {
      const e = ell(I, x, z); if (e > 4) continue;
      const d = Math.abs(e - 1) * Math.min(I.rx, I.rz);
      if (d < sd) { sd = d; const k = 1 / Math.max(e, 0.05); sp = { x: I.x + (x - I.x) * k, y: SEA + 0.5, z: I.z + (z - I.z) * k }; }
    }
    const h = (this.time % DAY) / 3600;
    const leafAmt = this.veg.SU && this.veg.SU[1] ? this.veg.SU[1].uLeafAmt.value : 1;
    return {
      wind: S.wind, rain: S.rain, shelter: sheltered, alt: smooth(500, 2500, P.pos.y), riverD: Math.max(0, dR), riverFoam: clamp(slope * 5, 0, 1),
      riverP: { x: rx + clamp(x - rx, -riverW(z) * 0.4, riverW(z) * 0.4), y: W.waterLevel(rx, z) + 0.2, z },
      cascadeD: Math.hypot(x - C.x, z - C.z), fallP: { x: C.x, y: C.y + 4, z: C.z },
      fire: near ? near.pow * clamp(1 - Math.hypot(near.x - x, near.z - z) / 25, 0, 1) : 0, fireP: near ? { x: near.x, y: (near.y || W.height(near.x, near.z)) + 0.4, z: near.z } : null,
      surf: Math.pow(clamp(1 - sd / 260, 0, 1), 1.5), surfP: sp, seaNear: clamp(1 - sd / 700, 0, 1),
      day: S.day, night: S.night, forest: W.forest(x, z, P.pos.y, 0), season: seasonOf(this.time), under: P.swim && P.eyeY < wl - 0.05,
      broad: E.broad, leaf: leafAmt, tropic: W.tropic(x, z), wetland: E.wet,
      dawn: smooth(4.8, 6, h) * (1 - smooth(7.5, 9, h)), dusk: smooth(18, 19.5, h) * (1 - smooth(20.5, 21.5, h)),
      indoor: E.indoor, cave: this.caveK || 0, echo: E.echo,
    };
  }
  // écho : la paroi la plus proche qui se dresse au-dessus du regard ; essences autour ; eaux dormantes (grenouilles)
  echoScan(P, E) {
    const W = this.world, ex = P.pos.x, ez = P.pos.z, ey = P.eyeY;
    let best = null;
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * Math.PI * 2, dx = Math.sin(a), dz = Math.cos(a);
      let hp = W.height(ex + dx * 20, ez + dz * 20, false);
      for (let d = 50; d <= 540; d += 30) {
        const x = ex + dx * d, zz = ez + dz * d, h = W.height(x, zz, false), st = (h - hp) / 30; hp = h;
        if (h - ey > 20 + d * 0.2) {
          if (st > 0.45 && (!best || d < best.d)) best = { d, x, z: zz, y: Math.min(h, ey + d * 0.35), st };
          break;
        }
      }
    }
    const f = W.forest(ex, ez, P.pos.y, 0);
    E.echo = best ? { delay: Math.min(3.15, 2 * best.d / 343), x: best.x, y: best.y, z: best.z, k: 0.55 * (1 - best.d / 640) * clamp(best.st / 1.2, 0.4, 1) * (1 - f * 0.75) } : null;
    let nb = 0, nt = 0, wet = 0;
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * Math.PI * 2 + 0.3, x = ex + Math.sin(a) * 28, z = ez + Math.cos(a) * 28, h = W.height(x, z);
      if (W.forest(x, z, h, 0) > 0.3) { nt++; const sp = W.species(x, z, h, hash2(Math.floor(x), Math.floor(z), 3)); if (sp === 1 || sp === 3 || sp === 4 || sp === 6) nb++; }
      const x2 = ex + Math.sin(a) * 45, z2 = ez + Math.cos(a) * 45;
      if (W.waterLevel(x2, z2) > W.height(x2, z2) + 0.05 && !W.isSea(x2, z2)) wet++;
    }
    E.broad = nt ? nb / nt : 0.6;
    E.wet = Math.min(1, wet / 3) * (1 - smooth(1400, 2000, P.pos.y));
  }
  pan(x, z) {
    const p = this.player.pos, dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
    const a = Math.atan2(dx, -dz) + this.player.yaw; // angle relatif au regard
    return { pan: clamp(Math.sin(a) * Math.min(1, d / 6), -1, 1), vol: clamp(1 - d / 140, 0, 1) ** 1.5 };
  }
  // ------------------------------------------------------------------ constructions
  placePiece(id, type, x, y, z, rot, animate) {
    const S = this.build.place(id, type, x, y, z, rot, animate);
    if (type === 'foyer') this.fires.create(id, x, y, z, {});
    this.home.attach(S); this.industry.attach(S);
    return S;
  }
  removePiece(id) {
    // ce qui était dans le coffre ou sur la claie retombe au sol
    const C = this.home.chests.get(id), S = this.build.list.get(id);
    if (C && C.items.length && S) this.dropItems(C.items, S.x, S.y + 0.1, S.z);
    this.home.detach(id); this.industry.detach(id); this.build.remove(id); this.fires.remove(id); if (this.bedId === id) this.bedId = null;
  }
  // ------------------------------------------------------------------ abattage
  fellTree(t, from, dir) {
    const fx = from ? from.x : t.x - Math.sin(dir || 0), fz = from ? from.z : t.z - Math.cos(dir || 0);
    const D = this.veg.fell(t, fx, fz, (D, v) => {
      // impact : poussière, feuilles, secousse, fracas
      const L = D.len * 0.7, x = t.x + Math.sin(D.dir) * L, z = t.z + Math.cos(D.dir) * L;
      const y = this.world.height(x, z);
      this.fx.dust(x, y + 0.5, z, 26, 1.4, [0.55, 0.5, 0.42], 4);
      if (t.sp !== 2 || this.veg.SU[2].uLeafAmt.value > 0.3) this.fx.leaves(x, y + 2, z, 40, 4, t.sp === 1 || t.sp === 3 ? this.veg.autumn : 0);
      const P = this.pan(x, z);
      this.sfxAt(x, z, () => this.audio.crash(P.vol, P.pan));
      const d = Math.hypot(x - this.player.pos.x, z - this.player.pos.z);
      this.player.shake = Math.max(this.player.shake, clamp(1 - d / 30, 0, 1) * 1.2);
    });
    if (dir !== undefined) { D.dir = dir; const dx = Math.sin(dir), dz = Math.cos(dir), L = D.len * 0.6; D.stopAng = Math.PI / 2 + Math.atan2(t.y + 0.4 - this.world.height(t.x + dx * L, t.z + dz * L), L) - 0.06; }
    const P = this.pan(t.x, t.z);
    this.audio.creak(P.pan); setTimeout(() => this.audio.whoosh(P.pan), 900);
    return D;
  }
  logYield(D) { const t = D.t; return { br: Math.round(3 + 3 * t.s), logs: clamp(Math.round(D.len / 6), 2, 5) }; }
  logVisual(D) {
    const y = this.logYield(D);
    const bDone = Math.min(D.chops, y.br);
    D.leaves.visible = bDone < y.br;
    D.leaves.scale.set(1, 0.75 * (1 - bDone / y.br * 0.7), 1);
    const cut = Math.max(0, Math.floor((D.chops - y.br) / 2));
    D.grp.scale.y = D.t.sy * (1 - cut / y.logs * 0.85);
  }
  // ------------------------------------------------------------------ boucle
  update(dt, inp) {
    const P = this.player, W = this.world;
    // « Time to choose » : le monde ralentit jusqu'à se figer (rdt = temps réel : réseau, son, cinématique),
    // puis le temps file en accéléré pendant que les chantiers sortent de terre (warp)
    const rdt = dt;
    dt = dt * (this.slowmo ?? 1);
    // temps du monde (accéléré pendant le sommeil)
    let ts = this.timeScale;
    if (this.sleep && this.sleep.fast) ts = 900;
    const gdt = this.mode === 'menu' ? 0 : dt * ts + (this.warp ? rdt * this.warp : 0);
    if (this.mode !== 'menu' && (this.net.mode === 'solo' || this.net.hosting || !this.net.peers.size)) this.time += gdt;
    else if (this.mode !== 'menu') this.time += gdt; // le partenaire corrige par syncTime
    U.uTime.value += dt;
    const cam = this.app.camera;
    const S = this.sky.update(gdt, this.time, cam.position, this.renderer, this.q);
    // orage : le flash de l'éclair s'ajoute à la lumière du ciel (paysage blanchi un instant)
    const fl = this.storm.update(rdt, this.sky.weatherAt(this.time), cam.position, cam, this.sky.SU.uCloudBase.value);
    if (fl > 0.001) { const k = U.uFlash.value * 1.6; this.sky.hemi.color.r += 0.55 * k; this.sky.hemi.color.g += 0.6 * k; this.sky.hemi.color.b += 0.9 * k; U.uAmbient.value.copy(this.sky.hemi.color); }
    const yp = yearPos(this.time);
    this.veg.setSeason(yp); this.veg.gameTime = this.time;
    P.snowline = U.uSnowline.value;
    // joueur
    const playing = this.mode === 'play' || this.mode === 'build';
    const busy = !!(this.firebow || this.blow || this.sleep || this.dead || this.craft || this.cook || this.butcher);
    if (playing && this.drive) {
      // à bord : l'engin remplace la marche (siège, regard libre, caméra embarquée ou extérieure)
      this.veh.control(Math.min(dt, 0.05), busy ? { ...inp, moveX: 0, moveZ: 0, jump: false, sprint: false } : inp, cam);
    } else if (playing) {
      const mi = busy ? { ...inp, moveX: 0, moveZ: 0, jump: false, sprint: false, lookX: this.sleep || this.dead ? 0 : inp.lookX, lookY: this.sleep || this.dead ? 0 : inp.lookY } : inp;
      P.crouch = inp.crouch;
      const snow = this.snowDepth();
      if (snow > 0.25 && this.inv.count('raquettes') && !this.shoesOn) { this.shoesOn = true; this.ui.toast('Tu chausses les raquettes'); this.milestone('raquettes', 'Avec les raquettes, je flotte sur la neige au lieu de m’y noyer jusqu’aux cuisses.'); }
      if (snow < 0.1) this.shoesOn = false;
      if (snow > 0.45 && !this.inv.count('raquettes')) this.milestone('deepsnow', 'La neige m’arrive aux genoux. Chaque pas est une lutte. Il me faudrait des raquettes.');
      P.update(Math.min(dt, 0.05), mi, this.body, this.inv, { snow, snowshoes: !!this.inv.count('raquettes'), rope: !!this.inv.count('corde') });
      if (P.climbing) this.milestone('climb', 'La corde en bandoulière, j’ai attaqué la paroi. Les doigts gelés, prise après prise.');
      this.updIce(dt, gdt, S);
      for (const e of P.events) this.onPlayerEvent(e);
      P.applyCamera(cam, U.uTime.value, this.hands);
    }
    U.uCamPos.value.copy(cam.position);
    // environnement du corps
    const sheltered = this.build.sheltered(P.pos.x, P.pos.y + 1, P.pos.z) || this.caveK > 0.6;
    const fireHeat = this.fires.heatAt(P.pos.x, P.pos.z);
    const wl = W.waterLevel(P.pos.x, P.pos.z);
    const env = {
      air: S.temp, alt: P.pos.y, wind: S.wind * (P.pos.y > 1500 ? 1.4 : 1) + (this.drive ? Math.abs(this.drive.vf) * 0.04 : 0), sun: S.day * (1 - S.cloud) * (1 - S.rain),
      rain: S.rain, shelter: sheltered, fire: fireHeat, inWater: P.swim || P.wade > 0.5, bed: this.sleep && this.sleep.bed,
      ins: this.insulation().ins, wp: this.insulation().wp, snow: this.snowDepth ? this.snowDepth() : 0,
      shelterQ: sheltered ? this.harvest.shelterQ(P.pos.x, P.pos.z) : 0, bedQ: this.sleep && this.bedId ? this.harvest.bedQ(this.bedId) : 0,
    };
    if (playing && !this.dead) {
      this.body.asleep = !!this.sleep;
      if (this.craft || this.cook || this.butcher) this.body.activity = 1.2;
      this.body.update(gdt, dt, env);
      if (this.body.health <= 0) this.die();
    }
    // interactions
    if (playing && !busy) { if (this.drive) this.veh.rideActions(inp); else this.interact(inp, dt); }
    if (this.mode === 'build') this.buildMode(inp);
    this.updateSequences(dt, inp);
    // monde
    const windX = Math.sin(this.time * 0.00002 + 1) * S.wind * 2, windZ = Math.cos(this.time * 0.00002 + 1) * S.wind * 2;
    const torchOn = this.held === 'torche' && this.torchLit;
    if (torchOn) { this.torchLeft -= gdt / 60; if (this.torchLeft <= 0) { this.torchLit = false; this.inv.remove('torche', 1); this.equip(null); this.ui.toast('La torche s’est consumée'); } }
    const torchPos = torchOn ? this._v.set(P.pos.x - Math.sin(P.yaw - 0.4) * 0.5, P.eyeY - 0.15, P.pos.z - Math.cos(P.yaw - 0.4) * 0.5).clone() : null;
    for (const F of this.fires.list.values()) F.sheltered = this.build.sheltered(F.x, F.y + 0.5, F.z);
    this.fires.update(dt, gdt, cam.position, { rain: S.rain, night: S.night, windX, windZ, torch: torchPos });
    this.build.update(dt, (Sp, m, last) => { const wp = m.getWorldPosition(new THREE.Vector3()); this.fx.dust(wp.x, wp.y, wp.z, 3, 0.35, [0.6, 0.55, 0.45], 0.6); if (m.userData.th2 === undefined) { m.userData.th2 = 1; const Pn = this.pan(wp.x, wp.z); this.audio.at(wp.x, wp.y, wp.z, () => this.audio.thud(Pn.pan)); } });
    if (this.mode !== 'menu') { this.settle.update(this.warp ? rdt : dt, cam.position, S); this.settleEvents(); this.destiny.netTick(rdt); this.checkJalons(rdt); this.ttcCheck(rdt); this.people.update(dt); this.people.tick(rdt); this.veh.update(dt); this.industry.update(dt, { day: S.day, night: S.night, cloud: S.cloud, rain: S.rain, fog: S.fog || 0, wind: S.wind }); }
    this.terrain.update(cam.position, this.q.terrainBudget);
    this.dig.update(dt, cam.position); this.caveK = this.dig.caveK;
    // dans une galerie : l'œil s'habitue à l'obscurité, la pluie ne tombe pas
    if (this.caveK > 0.01) { this.renderer.toneMappingExposure *= 1 + this.caveK * 2.0; if (this.caveK > 0.5) this.sky.rain.visible = false; }
    this.veg.update(cam.position, dt, this.q.vegBudget);
    this.water.update(cam.position);
    // marée semi-diurne (12 h 25) : la mer monte et descend sur les plages et remonte l'estuaire
    const tide = TIDE_AMP * Math.sin(this.time / TIDE_PERIOD * Math.PI * 2);
    W.tide = tide;
    this.ocean.update(cam.position, tide, S.wind);
    const players = [{ x: P.pos.x, z: P.pos.z, loud: P.sprinting ? 2.2 : P.crouch ? 0.55 : 1 }];
    for (const [, Pe] of this.net.peers) { const p = Pe.pres && Pe.pres.p; if (p) players.push({ x: p[0], z: p[2], loud: 1 }); }
    if (this.mode !== 'menu') this.fauna.update(dt, players, { night: S.night, windX, windZ, time: this.time, fires: this.fires, sheltered: (x, z) => this.build.sheltered(x, 1, z) });
    if (this.mode !== 'menu' && !this.dead) this.preds.update(dt, { night: S.night, sheltered });
    this.shelters.update(P.pos.x, P.pos.z);
    if (playing && this.shelters.sheltered(P.pos.x, P.pos.y + 1, P.pos.z)) this.milestone('rockshelter', 'Un abri sous roche, au pied de la paroi. Le plafond est noirci : d’autres y ont fait du feu, il y a longtemps.');
    if (this.mode !== 'menu') this.harvest.update(dt, { air: S.temp, fire: fireHeat });
    if (this.mode !== 'menu') this.home.update(dt, gdt, { rain: S.rain, sun: S.day * (1 - S.cloud) * (1 - S.rain), wind: S.wind, night: S.night, air: S.temp });
    this.spears.update(dt);
    for (const e of this.fauna.events) { if (e.t === 'deerflee') { const Pn = this.pan(e.x, e.z); if (Pn.vol > 0.05) this.sfxAt(e.x, e.z, () => this.audio.hooves(Pn.pan, Pn.vol)); } else this.onFaunaEvent(e); }
    this.fauna.events.length = 0;
    this.fx.update(dt, { x: windX * 0.5, z: windZ * 0.5 });
    VEG_UNI.uPlayers.value[0].set(P.pos.x, P.pos.y, P.pos.z, 1);
    // partenaires
    let k = 1;
    for (const [label, Pe] of this.net.peers) {
      const A = this.avatars.get(label); if (!A) continue;
      const p = this.net.interp(Pe);
      A.update(dt, p, Pe.pres && Pe.pres.a);
      this.veh.poseBody(A, Pe.pres && Pe.pres.a && Pe.pres.a.vh, Pe.pres ? Pe.pres.c | 0 : 0, false);
      if (p && k < 2) { VEG_UNI.uPlayers.value[k].set(p[0], p[1], p[2], 1); k++; }
    }
    for (; k < 2; k++) VEG_UNI.uPlayers.value[k].w = 0;
    // mains
    if (this.mode !== 'menu') {
      this.hands.root.visible = this.app.showHands !== false && !this.sleep && !this.dead && !this.drive && (this.mode === 'play' || this.mode === 'build');
      if (!this.drive || this.mode !== 'play') this.veh.arms.hide();
      this.hands.update(dt, { lookX: inp.lookX, lookY: inp.lookY, speed: P.speed, phase: P.bobPhase * 2, sprint: P.sprinting, swim: P.swim, land: P.land, climb: P.climbing, climbT: P.climbT || 0, cold: this.body.temp < 36 ? clamp((36 - this.body.temp) / 1.5, 0, 1) * (this.worn.mains ? 0.5 : 1) : 0, mode: this.mode, drill: this.firebow ? this.firebow.speed : 0,
        air: !P.onGround && !P.swim && !P.climbing, crouch: P.crouch, outfit: this.worn, breathFog: this.envState ? clamp((5 - this.envState.S.temp) / 10, 0, 1) : 0 });
    }
    // son : l'auditeur suit la tête ; le lieu règle les réverbérations, l'écho des parois et les voix de la nature
    this.audio.listen(cam.position, this._af.set(0, 0, -1).applyQuaternion(cam.quaternion), this._au.set(0, 1, 0).applyQuaternion(cam.quaternion));
    this.audio.update(rdt, this.soundEnv(P, S, sheltered, wl, rdt));
    // périodiques : denrées, exploration, lieux, sauvegarde
    this.spoilT -= dt; if (this.spoilT < 0 && (this.settle.built('glaciere') || this.settle.built('grenier'))) this.spoilT = 5;
    if (this.spoilT < 0) { this.spoilT = 5; const n = this.inv.spoil(this.time); if (n) this.ui.toast('Des vivres se sont gâtés'); }
    this.exploreT -= dt; if (this.exploreT < 0 && playing) { this.exploreT = 1; this.explore(); }
    if (playing && performance.now() - this.lastSave > 20000) { this.lastSave = performance.now(); this.save(); }
    // réseau
    this.net.update(rdt, { name: this.name, color: this.color, p: [r2(P.pos.x), r2(P.pos.y), r2(P.pos.z), r3(P.yaw), r3(P.pitch)], a: { h: this.held, sw: P.swim ? 1 : 0, cr: P.crouch ? 1 : 0, g: this.gestureN || 0, gn: this.gestureName || 'swing', sl: this.sleep ? 1 : 0, tl: torchOn ? 1 : 0, vh: this.veh.pres() } });
    // météo : mention au journal
    if (S.wx !== this.lastWx) { if (this.lastWx !== undefined && playing) { if (S.wx === 2 || S.wx === 4) this.ui.toast('La pluie arrive'); if (S.wx === 3) this.ui.toast('Le brouillard monte de la vallée'); } this.lastWx = S.wx; }
    this.envState = { S, env, sheltered, fireHeat };
    return S;
  }
  pieceNeed(type) {
    // l'architecte économise un quart ; la carrière du hameau fournit la pierre taillée (-40 %)
    const n = PIECES[type].need, arch = this.destiny.talent('architecte'), quarry = this.settle.built('carriere');
    if (!arch && !(quarry && n.pierre)) return n;
    const o = {}; for (const k in n) { let v = n[k] * (arch ? 0.75 : 1); if (quarry && k === 'pierre') v *= 0.6; o[k] = Math.max(1, Math.ceil(v)); } return o;
  }
  // ------------------------------------------------------------------ destin : les grands moments de la partie
  checkJalons(dt) {
    this.jalT = (this.jalT || 0) - dt; if (this.jalT > 0) return; this.jalT = 1.5;
    const D = this.destiny, P = this.player, W = this.world, F = this.flags;
    const guest = this.net.mode !== 'solo' && !this.net.hosting;
    if (F.born === undefined) F.born = this.time;
    // la première maison : un plancher, une porte, au moins deux autres murs et un toit, réunis (l'hôte en juge)
    if (!guest && !D.done.maison && !D.pending.includes('maison')) { const h = this.findHouse(); if (h) { D.home = h; D.reach('maison', h); this.write('Un plancher, des murs, une porte, un toit. Pour la première fois depuis longtemps, je suis chez moi.'); } }
    // le premier hiver : il est passé quand la neige commence à fondre
    const yp = yearPos(this.time);
    if (seasonOf(this.time) === 3) F.winter = 1;
    if (!guest && F.winter && !D.done.hiver && (yp > 0.94 || seasonOf(this.time) === 0)) D.reach('hiver');
    // une année entière depuis le premier matin
    if (!guest && !D.done.an && this.time - F.born >= 48 * DAY) D.reach('an');
    if (this.mode !== 'play' && this.mode !== 'build') return;
    const x = P.pos.x, z = P.pos.z;
    // la mer : la voir de près (au moins deux directions sur huit sont de l'eau de mer à 25 m)
    let sea = 0;
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2, sx = x + Math.cos(a) * 25, sz = z + Math.sin(a) * 25; if (W.isSea(sx, sz) && W.height(sx, sz) < W.waterLevel(sx, sz) - 0.4) sea++; }
    const inSea = W.isSea(x, z) && (P.swim || P.wade > 0.3);
    if (sea >= 2 && !D.done.mer) D.reach('mer');
    this.seaT = (this.seaT || 0) + (sea >= 2 ? 1.5 : 0);
    if (this.seaT > 20) { this.seaT = 0; D.act(inSea ? 'swimSea' : 'shore'); }
    // les îles : poser le pied sur l'une d'elles
    for (const I of ISLES) {
      const dx = x - I.x, dz = z - I.z, c = Math.cos(I.rot), s2 = Math.sin(I.rot);
      const u = (dx * c - dz * s2) / I.rx, v = (dx * s2 + dz * c) / I.rz;
      if (u * u + v * v < 1.1 && !P.swim && W.height(x, z) > W.waterLevel(x, z)) { if (!D.done.ile) D.reach('ile'); if (!F['isle_' + I.id]) { F['isle_' + I.id] = 1; D.act('explore', 3); } break; }
    }
    // le sommet : au-dessus de tout, près du Cornu
    if (!D.done.sommet && Math.hypot(x - 800, z + 8700) < 260 && P.pos.y > W.height(800, -8700) - 70) D.reach('sommet');
    // à deux : le temps passé ensemble rapproche des autres
    for (const [, Pe] of this.net.peers) { const p = Pe.pres && Pe.pres.p; if (p && Math.hypot(p[0] - x, p[2] - z) < 30) { this.coopT = (this.coopT || 0) + 1.5; if (this.coopT > 30) { this.coopT = 0; D.act('coop'); } } }
  }
  findHouse() {
    const L = [...this.build.list.values()];
    for (const F of L) {
      if (F.type !== 'plancher') continue;
      let door = 0, walls = 0, roof = 0;
      for (const S of L) {
        const d = Math.hypot(S.x - F.x, S.z - F.z); if (d > 3.6) continue;
        if (S.type === 'porte') door++; else if (S.type === 'mur') walls++; else if (S.type === 'toit') roof++;
      }
      if (door && door + walls >= 3 && roof) return { x: Math.round(F.x), z: Math.round(F.z), r: 7 };
    }
    return null;
  }
  // « Time to choose » : un jalon en attente s'ouvre dès que le moment s'y prête (hôte ou joueur seul)
  ttcCheck(dt) {
    const T = this.ttc, D = this.destiny;
    if (!T || T.active || !D.pending.length) { this.ttcWait = 0; return; }
    if (this.net.mode !== 'solo' && !this.net.hosting) return;
    const P = this.player;
    const calm = this.mode === 'play' && !this.dead && !this.sleep && !this.firebow && !this.blow && !this.craft && !this.cook && !this.butcher && !this.ui.bookOpen && !this.people.open
      && P.onGround && !P.swim && !P.climbing && this.body.health > 25 && !this.threat() && !(this.drive && Math.abs(this.drive.vf) > 0.8);
    let peersOk = true; for (const [, Pe] of this.net.peers) if (Pe.pres && Pe.pres.a && Pe.pres.a.sl) peersOk = false;
    this.ttcWait = calm && peersOk ? (this.ttcWait || 0) + dt : 0;
    if (this.ttcWait > 3.5) { this.ttcWait = 0; T.open(D.pending[0]); }
  }
  threat() {
    const p = this.player.pos;
    for (const A of this.preds.list) if (!A.dead && Math.hypot(A.x - p.x, A.z - p.z) < 70 && /charge|circle|lunge|notice|stare|scent/.test(A.state)) return true;
    return false;
  }
  gesture(name) { this.gestureN = (this.gestureN || 0) + 1; this.gestureName = name; }
  // chantiers des établissements : coups de maillet, poussière, journal
  settleEvents() {
    const E = this.settle.events; if (!E.length) return;
    for (const e of E) {
      const m = e.m, P = this.pan(e.x ?? m.x, e.z ?? m.z);
      if (e.t === 'stage') {
        this.sfxAt(m.x, m.z, () => { this.audio.thud(P.pan); this.audio.thud(P.pan * 0.8, 0.18); });
        const y = m.stagesG && m.stagesG[e.i] ? m.stagesG[e.i].userData.y0 : m.y;
        this.fx.dust(m.x, y + 0.3, m.z, 18, 1.2, [0.62, 0.57, 0.48], m.r * 0.8);
      } else if (e.t === 'knock') { if (P.vol > 0.05) this.sfxAt(e.x ?? m.x, e.z ?? m.z, () => this.audio.chop(P.pan, P.vol * 0.35)); }
      else if (e.t === 'start') { if (P.vol > 0.02) this.ui.toast('Un chantier commence : ' + this.settle.describe(m)); }
      else if (e.t === 'done') { this.ui.toast('Achevé : ' + this.settle.describe(m)); this.audio.notify(); this.fx.dust(m.x, m.y + 0.2, m.z, 30, 1.5, [0.7, 0.66, 0.58], m.r); }
      else if (e.t === 'doneFar') this.write('Au loin, un chantier s’est achevé : ' + this.settle.describe(m) + '.');
    }
    E.length = 0;
  }
  isExplored(x, z) { const C = MAP.size / EXP_N, i = Math.floor((x - MAP.x0) / C), j = Math.floor((z - MAP.z0) / C); return i >= 0 && j >= 0 && i < EXP_N && j < EXP_N && !!this.explored[j * EXP_N + i]; }
  // Brouillard de la carte : cellules de 78 m. On voit plus loin depuis les crêtes et les clairières qu'en sous-bois.
  explore() {
    const p = this.player.pos, C = MAP.size / EXP_N;
    const open = 1 - clamp(this.world.forest(p.x, p.z, p.y, 0.1), 0, 1);
    const R = 230 + open * 220 + clamp((p.y - 1100) / 900, 0, 1) * 650;
    const cx = (p.x - MAP.x0) / C, cz = (p.z - MAP.z0) / C, rc = R / C;
    for (let dz = Math.floor(-rc); dz <= Math.ceil(rc); dz++) for (let dx = Math.floor(-rc); dx <= Math.ceil(rc); dx++) {
      if (dx * dx + dz * dz > rc * rc) continue;
      const x = Math.floor(cx + dx), z = Math.floor(cz + dz); if (x >= 0 && z >= 0 && x < EXP_N && z < EXP_N) this.explored[z * EXP_N + x] = 1;
    }
    const tr = this.trail, n = tr.length;
    if (n < 2 || Math.hypot(p.x - tr[n - 2], p.z - tr[n - 1]) > 25) {
      tr.push(Math.round(p.x), Math.round(p.z));
      if (tr.length > TRAIL_MAX * 2) tr.splice(0, tr.length - TRAIL_MAX * 2);
    }
    const pl = this.world.placeName(p.x, p.z);
    if (pl && pl !== this.lastPlace) {
      this.lastPlace = pl;
      this.ui.place(pl);
      if (!this.flags['place_' + pl]) this.destiny.act('explore', 2);
      this.milestone('place_' + pl, 'J’ai atteint ' + (pl.startsWith('Le ') ? 'le ' + pl.slice(3) : pl.startsWith('Les ') ? 'les ' + pl.slice(4) : pl.startsWith('La ') || pl.startsWith('Lac') || pl.startsWith('Plateau') || pl.startsWith('Vallée') || pl.startsWith('Marais') || pl.startsWith('Cascade') || pl.startsWith('Versants') || pl.startsWith('Collines') ? pl.charAt(0).toLowerCase() + pl.slice(1) : pl) + '.');
    } else if (!pl) this.lastPlace = null;
  }
  onPlayerEvent(e) {
    const P = this.player;
    if (e.t === 'step') {
      this.audio.step(e.swim ? 'eau' : e.wade > 0.25 ? 'eau' : e.s, e.run);
      if ((e.wade > 0.2 || e.swim) && Math.random() < 0.7) this.fx.splash(P.pos.x - Math.sin(P.yaw) * 0.4, this.world.waterLevel(P.pos.x, P.pos.z), P.pos.z - Math.cos(P.yaw) * 0.4, 6, 0.5);
    }
    if (e.t === 'land') { this.audio.land(e.v); if (e.v > 4) this.fx.dust(P.pos.x, P.pos.y + 0.1, P.pos.z, 5, 0.3); }
    if (e.t === 'fall') { this.body.health -= e.dmg; this.player.shake = 1; this.ui.flash('hurt'); this.ui.toast(e.dmg > 25 ? 'Mauvaise chute…' : 'Tu t’es fait mal en tombant'); }
    if (e.t === 'border') { if (!this.borderT || performance.now() - this.borderT > 6000) { this.borderT = performance.now(); this.ui.toast('Les montagnes deviennent infranchissables'); } }
  }
  // ------------------------------------------------------------------ ciblage et actions contextuelles
  interact(inp, dt) {
    const P = this.player, eye = this._v.set(P.pos.x, P.eyeY, P.pos.z), dir = P.dir(this._d);
    const eyeC = eye.clone(), dirC = dir.clone();
    const tg = this.veg.target(eyeC, dirC, 2.8);
    const drop = this.dropTarget(eyeC, dirC);
    const piece = this.build.target(eyeC, dirC, 3);
    const fire = piece && (piece.type === 'foyer' || piece.type === 'cheminee') ? this.fires.list.get(piece.id) : null;
    const carc = this.fauna.carcassTarget(eyeC, dirC);
    // eau à portée (regard vers la surface ou pieds dans l'eau)
    let water = null;
    const wlHere = this.world.waterLevel(P.pos.x, P.pos.z);
    if (P.wade > 0.15 || P.swim) water = { x: P.pos.x, z: P.pos.z, y: wlHere };
    else if (dir.y < -0.15) for (let t = 0.6; t < 3; t += 0.2) {
      const x = eye.x + dir.x * t, y = eye.y + dir.y * t, z = eye.z + dir.z * t;
      const wl = this.world.waterLevel(x, z);
      if (y <= wl + 0.05 && wl > this.world.height(x, z)) { water = { x, z, y: wl }; break; }
      if (y < this.world.height(x, z)) break;
    }
    const acts = [];
    const held = this.held;
    const npc = this.people.target(eyeC, dirC);
    if (npc) acts.push({ label: 'Parler à ' + npc.N.name, run: () => this.people.talk(npc) });
    const vh = this.veh.target(eyeC, dirC), vact = vh && this.veh.actions(vh);
    if (vact) acts.unshift(vact);
    if (drop) acts.push({ label: 'Ramasser ' + dropLabel(drop), run: () => this.pickDrop(drop) });
    if (carc) {
      if (carc.kind === 'hare') acts.push({ label: 'Ramasser le lièvre', run: () => this.takeHare(carc) });
      else if (this.inv.count('couteau')) acts.push({ label: 'Dépecer ' + CARC_NAME[carc.kind], run: () => this.startButcher(carc) });
      else acts.push({ label: 'Dépecer (il faut un couteau)', dim: true, run: () => this.ui.toast('Il te faut un couteau de silex pour dépecer') });
    }
    // tout se récolte : branche morte, écorce, résine ; charbon des foyers éteints ; torchis, litière, amendement
    let knifeTree = null, groundT = null;
    if (tg && tg.kind === 'tree' && !this.veg.removed.has(tg.t.id)) knifeTree = this.harvest.treeActs(tg, held, acts);
    if (tg && tg.kind === 'pick') {
      const p = tg.p, def = PICK[p.type];
      acts.push({ label: p.type === 'ail' ? 'Cueillir l’ail des ours' : p.type === 'morille' ? 'Cueillir la morille' : p.type === 'baies' ? 'Cueillir des myrtilles' : p.type === 'fibres' ? 'Arracher des orties' : p.type === 'amadou' ? 'Détacher l’amadou' : p.type === 'crabe' ? 'Attraper le crabe' : p.type === 'algues' ? 'Ramasser des algues' : 'Ramasser ' + def.label.toLowerCase(), run: () => this.pick(p) });
    }
    if (fire) {
      const fuel = this.bestFuel();
      if (fuel && fire.fuel < 580) acts.push({ label: FUEL_LABEL[fuel], run: () => this.feed(fire) });
      if (!fire.lit && fire.fuel > 0) {
        if (this.inv.count('archet') && this.tinder()) acts.push({ label: 'Allumer à l’archet', run: () => this.startFirebow(fire) });
        else acts.push({ label: 'Allumer (archet + amadou)', dim: true, run: () => this.ui.toast(this.inv.count('archet') ? 'Il te faut de l’amadou, de l’écorce de bouleau ou deux poignées d’herbe sèche' : 'Il te faut un archet à feu') });
      }
      if (fire.lit) {
        const cookable = ['viande', 'poisson', 'crabe', 'champignon', 'morille', 'potEau'].find(id => this.inv.count(id));
        if (cookable) acts.push({ label: cookable === 'potEau' ? 'Faire bouillir l’eau' : 'Cuire : ' + ITEMS[cookable].name.toLowerCase(), run: () => this.startCook(fire, cookable) });
        if (this.inv.count('torche') && !this.torchLit) acts.push({ label: 'Allumer la torche', run: () => { this.equip('torche'); this.torchLit = true; this.torchLeft = ITEMS.torche.burn; this.audio.ignite(); this.ui.toast('La torche s’embrase'); } });
      }
    }
    if (fire) this.harvest.fireActs(fire, acts);
    if (piece) this.harvest.pieceActs(piece, acts);
    const rockT = !tg && !drop && !piece && !carc ? this.veg.rockTarget(eyeC, dirC, 2.7) : null;
    if (rockT) { this.harvest.digAct = null; this.rockActs(rockT, acts); }
    if (!tg && !drop && !piece && !carc && !rockT) groundT = this.harvest.groundActs(eyeC, dirC, acts, held, dt);
    if (this.preds.near(32)) acts.unshift({ label: 'Crier, faire face', run: () => this.shout() });
    if (piece && this.homeActs(piece, acts)) { /* actions de la maison ajoutées */ }
    const salt = water && this.seaWater(water.x, water.z);
    if (water && this.inv.count('pot')) { const pid = salt ? 'potMer' : 'potEau'; acts.push({ label: salt ? 'Remplir le pot d’eau de mer' : 'Remplir le pot', run: () => { this.inv.remove('pot', 1); this.inv.add(pid, 1, this.time); this.audio.splash(0.6); this.hands.play('drink'); this.ui.gain(pid, 1); } }); }
    if (piece && piece.type === 'lit') {
      // des bêtes rôdent : on ne ferme l'œil qu'à l'abri ou près d'un feu qui brûle
      const unsafe = this.preds.near(60) && !this.nearFire(5) && !this.build.sheltered(piece.x, piece.y + 1, piece.z);
      acts.push({ label: unsafe ? 'Dormir (des bêtes rôdent)' : 'Dormir', dim: unsafe, run: () => unsafe ? this.ui.toast('Impossible de dormir : des bêtes rôdent. Un feu, ou un abri.') : this.startSleep(piece) });
    }
    if (water) acts.push({ label: 'Boire', run: () => this.drink(water) });
    if (piece && acts.length < 3) acts.push({ label: 'Démonter', minor: true, run: () => this.dismantle(piece) });
    // action principale selon l'outil
    let main = null;
    if (held === 'hache') {
      if (tg && tg.kind === 'tree') main = { label: 'Abattre', run: () => this.swingAt(tg) };
      else if (tg && tg.kind === 'log') main = { label: 'Débiter', run: () => this.swingAt(tg) };
      else main = { label: 'Frapper', run: () => this.swingAt(null) };
    } else if (held === 'epieu') {
      // une bête à portée de bras : on frappe ; sinon on lance
      const close = this.meleeTarget(eyeC, dirC, 2.7);
      if (water && !close) main = { label: 'Harponner', run: () => this.spear(water) };
      else if (close) main = { label: 'Frapper', run: () => this.spear(null, close) };
      else main = { label: 'Lancer', run: () => this.throwSpear() };
    }
    else if (held === 'couteau') {
      const cutGrass = groundT && acts.find(a => a.label === 'Couper de l’herbe');
      main = knifeTree || cutGrass || { label: 'Couper', run: () => { this.hands.play('gather', { kind: 'cut', id: null }); } };
    }
    else if (held === 'pic' && rockT) main = acts.find(a => a.label.startsWith('Tailler le rocher')) || main;
    else if ((held === 'pic' || held === 'pelle') && this.harvest.digAct) main = this.harvest.digAct;
    else if (tg && tg.kind === 'tree') main = { label: 'Il faut une hache', dim: true, run: () => { this.hands.play('punch', { on: (ev) => { if (ev === 'impact') { this.audio.thud(); this.player.shake = 0.2; } } }); this.ui.toast('Il te faut une hache pour abattre un arbre'); } };
    this.ctxActions = acts.slice(0, 3);
    this.mainAction = main;
    this.target = (vh ? { kind: 'named', name: vh.S.name } : null) || tg || drop || groundT || (rockT ? { kind: 'named', name: rockT.r.s > 2 ? 'Gros bloc' : 'Rocher' } : null) || (carc ? { kind: 'named', name: carc.kind === 'hare' ? 'Lièvre' : carc.kind === 'wolf' ? 'Loup' : carc.kind === 'bear' ? 'Ours brun' : (carc.male ? 'Cerf' : 'Biche') } : null) || piece || (water ? { kind: 'water' } : null);
    this.ui.setContext(this.ctxActions, main, this.target);
    if (inp.use) { const a = this.ctxActions.find(a => !a.minor && !a.dim); if (a) a.run(); }
    if (inp.actionDown && main && !this.hands.busy()) main.run();
    if (this.queuedCtx !== undefined) { const a = this.ctxActions[this.queuedCtx]; this.queuedCtx = undefined; if (a) a.run(); }
  }
  pick(p) {
    if (this.hands.busy()) return;
    const it = PICK[p.type].item;
    const n = p.type === 'baies' ? 2 + (hash2(p.x | 0, p.z | 0, 3) * 3 | 0) : p.type === 'fibres' || p.type === 'ail' ? 3 : 1;
    if (!this.inv.canCarry(it, n)) { this.ui.toast('Ton sac est trop lourd'); return; }
    this.gesture('pick');
    // chaque ressource a son geste : pincer un caillou, cueillir au buisson, arracher les orties, détacher l'amadou…
    const G = PICK_GESTURE[p.type] || { kind: 'small' };
    this.hands.play('gather', { kind: G.kind, id: it, mat: G.mat, on: (ev) => {
      if (ev !== 'grab') return;
      this.veg.take(p.id, this.time); this.net.emit(['take', p.id, Math.round(this.time)]);
      this.inv.add(it, n, this.time); this.ui.gain(it, n);
      this.destiny.act('pick'); this.destiny.item(it, n);
      if (PICK_NOTE[p.type]) this.milestone('pick_' + p.type, PICK_NOTE[p.type]);
      if (p.type === 'fibres') this.milestone('fibres', 'Les orties piquent, mais leurs tiges donnent une fibre solide.');
      if (p.type === 'amadou') this.milestone('amadou', 'J’ai trouvé de l’amadou sur un bouleau. De quoi recueillir une braise.');
    } });
  }
  // rochers : pierres détachées à leur pied, et la masse elle-même se taille au pic
  rockActs(R, acts) {
    const free = this.veg.rockFree(R.r).length, pic = this.inv.tool('pic');
    if (free) acts.push({ label: 'Ramasser une pierre au pied du rocher (' + free + ')', run: () => this.rockPick(R) });
    if (pic) acts.push({ label: pic.fe ? 'Tailler le rocher à la pioche' : 'Tailler le rocher au pic', run: () => this.rockHew(R) });
    else if (!free) acts.push({ label: 'Tailler le rocher (il faut un pic)', dim: true, run: () => this.ui.toast('Un pic en bois de cerf (os, branche, cordelettes) entame la roche') });
  }
  rockPick(R) {
    if (this.hands.busy()) return;
    if (!this.inv.canCarry('pierre', 1)) { this.ui.toast('Ton sac est trop lourd'); return; }
    this.gesture('pick');
    this.hands.play('gather', { kind: 'small', id: 'pierre', on: (ev) => {
      if (ev !== 'grab') return;
      const id = this.veg.rockFree(R.r)[0]; if (!id) return;     // le partenaire a été plus rapide
      this.veg.take(id, this.time); this.net.emit(['take', id, Math.round(this.time)]);
      const flint = Math.random() < 0.12 && this.inv.canCarry('silex', 1);
      const it = flint ? 'silex' : 'pierre';
      this.inv.add(it, 1, this.time); this.ui.gain(it, 1); this.destiny.item(it, 1);
      this.audio.knap && this.audio.knap();
      this.milestone('pick_rocher', 'Au pied du bloc, des éclats tombés avec le gel. Des pierres plates, parfaites pour le feu ou une lame.');
    } });
  }
  rockHew(R) {
    if (this.hands.busy()) return;
    if (this.body.stamina < 5) { this.ui.toast('À bout de souffle'); return; }
    if (this.held !== 'pic') this.equip('pic', true);
    const sl = this.inv.tool('pic'), fe = !!(sl && sl.fe), at = R.at, P = this.player;
    this.gesture('swing');
    this.hands.play('swing', { on: (ev) => {
      if (ev !== 'impact') return;
      const dx = at.x - P.pos.x, dz = at.z - P.pos.z, l = Math.hypot(dx, dz) || 1;
      this.audio.chop(0, 0.6); this.audio.knap && this.audio.knap();
      this.fx.chips(at.x, at.y, at.z, -dx / l, -dz / l, 10);
      this.fx.dust(at.x, at.y, at.z, 8, 0.35, [0.52, 0.5, 0.47], 0.55);
      P.shake = 0.32; this.body.drain(fe ? 2.2 : 3.2); this.body.activity = 2.4;
      this.wear('pic', fe ? 1 : 2);
      const got = ['pierre'];
      const vein = oreN(at.x, at.y, at.z) > oreThr(at.y);
      if (vein ? Math.random() < 0.45 : R.r.y > 1100 && Math.random() < 0.05) got.push('minerai');
      if (Math.random() < 0.1) got.push('silex');
      let lost = false;
      for (const id of got) { if (this.inv.canCarry(id, 1)) { this.inv.add(id, 1, this.time); this.ui.gain(id, 1); } else lost = true; }
      if (lost) this.ui.toast('Sac plein : les éclats restent au sol');
      if (got.includes('minerai')) this.milestone('minerai', 'Une veine rouille dans le bloc, lourde comme du plomb. Du minerai de fer. Fondu au charbon, il donnera du métal.');
      this.milestone('roche', 'Le pic mord la roche. Éclat après éclat, le bloc cède un peu.');
    } });
  }
  pickDrop(d0) {
    if (this.hands.busy()) return;
    // un objet lourd (rondin, bûche, peau d'ours) se soulève à deux mains ; le reste se pince d'une main.
    // Le transfert se fait quand la main se referme sur l'objet, pas avant.
    const heavy = d0.items.some(it => ITEMS[it.id] && ITEMS[it.id].w >= 2);
    if (!d0.items.some(it => this.inv.canCarry(it.id, 1))) { this.ui.toast('Trop lourd'); return; }
    this.gesture('pick');
    this.hands.play('gather', { kind: heavy ? 'two' : 'small', id: d0.items[0] && ITEMS[d0.items[0].id] ? d0.items[0].id : null, on: (ev) => {
      if (ev !== 'grab') return;
      const d = this.drops.get(d0.id); if (!d) return;     // ramassé entre-temps par le partenaire
      const left = [];
      let got = 0;
      for (const it of d.items) {
        let k = 0;
        while (k < it.n && this.inv.canCarry(it.id, 1)) { this.inv.add(it.id, 1, this.time); k++; if (it.dur !== undefined && ITEMS[it.id].tool) { const sl = this.inv.slots[this.inv.slots.length - 1]; if (sl.id === it.id) sl.dur = it.dur; } }
        if (k) { this.ui.gain(it.id, k); got += k; }
        if (k < it.n) left.push({ id: it.id, n: it.n - k, dur: it.dur });
      }
      if (!got) { this.ui.toast('Trop lourd'); return; }
      this.removeDrop(d.id);
      if (left.length) this.addDrop(d.id, left, d.x, d.y, d.z);
      this.net.emit(['undrop', d.id, left]);
    } });
  }
  swingAt(tg) {
    const P = this.player;
    if (this.body.stamina < 6) { this.ui.toast('À bout de souffle'); return; }
    this.gesture('swing');
    this.hands.play('swing', { on: (ev) => {
      if (ev === 'windup') this.audio.whoosh(0.1);
      if (ev !== 'impact') return;
      this.body.drain(9); this.body.activity = 3;
      const dir = P.dir(new THREE.Vector3());
      if (tg && tg.kind === 'tree' && !this.veg.removed.has(tg.t.id)) {
        const t = tg.t;
        const hx = t.x - dir.x * t.r, hz = t.z - dir.z * t.r;
        this.fx.chips(hx, P.eyeY - 0.5, hz, -dir.x, -dir.z, 16);
        this.audio.chop(0.05, 1); this.player.shake = 0.25; this.wear('hache');
        this.net.emit(['hit', t.id]);
        const ax = this.inv.tool('hache'), felled = this.veg.hit(t, P.pos.x, P.pos.z, (this.destiny.talent('bucheron') && Math.random() < 0.35 ? 2 : 1) + (ax && ax.fe ? 1 : 0));
        const D = this.veg.dyn.get(t.id);
        if (D && D.dmg === 1) this.ui.toast(SPECIES[t.sp].name + ' : ' + t.hp + ' coups environ');
        if (felled) {
          const Df = this.fellTree(t, P.pos);
          this.net.emit(['fell', t.id, +Df.dir.toFixed(3)]);
          this.ui.toast('L’arbre tombe !');
          this.destiny.act('fell');
          this.milestone('fell', 'Premier arbre abattu. Le bruit de sa chute a résonné longtemps dans la vallée.');
        } else if (Math.random() < 0.5) this.fx.leaves(t.x, t.y + 8, t.z, 6, 3, t.sp === 1 || t.sp === 3 ? this.veg.autumn : 0);
      } else if (tg && tg.kind === 'log') {
        const D = tg.D, y = this.logYield(D);
        D.chops++;
        this.fx.chips(tg.at.x, tg.at.y, tg.at.z, -dir.x, -dir.z, 12);
        this.audio.chop(0, 0.9); this.wear('hache'); this.player.shake = 0.2;
        if (D.chops <= y.br) this.give('branche', 1, tg.at);
        else if ((D.chops - y.br) % 2 === 0) { this.give('rondin', 1, tg.at); this.milestone('rondin', 'Un rondin de deux mètres. Lourd, mais c’est le début d’un abri.'); }
        this.logVisual(D);
        if (D.chops >= y.br + y.logs * 2) { this.veg.removeDyn(D.id); this.net.emit(['logdone', D.id]); this.ui.toast('Tronc entièrement débité'); }
        else this.net.emit(['chop', D.id, D.chops]);
      } else {
        // frapper dans le vide ou un rocher
        this.audio.whoosh(0);
      }
    } });
  }
  // cible au corps-à-corps : d'abord le regard exact, sinon une bête basse (loup qui charge, ours) dans un cône étroit
  // devant soi — sur un écran tactile, viser un loup collé aux jambes au degré près serait injouable
  meleeTarget(eye, dir, reach) {
    const h = this.fauna.hitTest(eye, eye.clone().addScaledVector(dir, reach));
    if (h) return h;
    const P = this.player, fl = Math.hypot(dir.x, dir.z) || 1, fx = dir.x / fl, fz = dir.z / fl;
    let best = null, bd = 1e9;
    for (const A of this.preds.list) {
      if (A.dead) continue;
      const dx = A.x - P.pos.x, dz = A.z - P.pos.z, d = Math.hypot(dx, dz), r = A.kind === 'bear' ? 1.1 : 0.45;
      if (d > reach + r || d < 0.01) continue;
      const cos = (dx * fx + dz * fz) / d;
      if (cos < 0.78 || d >= bd) continue;
      bd = d; const yc = A.kind === 'bear' ? 0.9 + A.rear * 0.8 : 0.7;
      best = { A, kind: A.kind, t: Math.max(0, d - r) / reach, at: [A.x - fx * r, A.y + yc, A.z - fz * r] };
    }
    return best;
  }
  spear(water, close) {
    const P = this.player;
    this.gesture('swing');
    this.hands.play('spear', { on: (ev) => {
      if (ev !== 'impact') return;
      this.body.drain(6);
      if (close) {
        const eye = new THREE.Vector3(P.pos.x, P.eyeY, P.pos.z), dir = P.dir(new THREE.Vector3());
        const h = this.meleeTarget(eye, dir, 2.9);
        if (h) { const r = this.fauna.wound({ ...h, from: { x: P.pos.x, z: P.pos.z } }, 2); this.audio.thud(0); this.fx.dust(h.at[0], h.at[1], h.at[2], 10, 0.35, [0.35, 0.05, 0.03], 0.8); this.wear('epieu'); this.player.shake = 0.35; if (r === 'dead' && h.kind === 'deer') this.ui.toast('Le cerf s’effondre'); }
        else this.audio.whoosh(0);
        return;
      }
      if (!water) { this.audio.whoosh(0); return; }
      const dir = P.dir(new THREE.Vector3());
      // point d'impact : là où le regard touche l'eau
      let x = P.pos.x + dir.x * 1.8, z = P.pos.z + dir.z * 1.8;
      if (dir.y < -0.1) { const t = (P.eyeY - water.y) / -dir.y; if (t < 4) { x = P.pos.x + dir.x * t; z = P.pos.z + dir.z * t; } }
      this.fx.splash(x, water.y, z, 26, 1); this.audio.splash(1);
      if (this.fauna.spearAt(x, z)) {
        this.wear('epieu');
        this.hands.fishProp.visible = true; this.hands.fishProp.position.set(0.05, -0.32, -0.75);
        setTimeout(() => { this.hands.fishProp.visible = false; }, 1100);
        this.give('poisson', 1); this.destiny.act('fish');
        this.milestone('fish', 'Une truite au bout de l’épieu. Il faudra la cuire.');
      } else this.ui.toast('Manqué');
    } });
  }
  // ------------------------------------------------------------------ chasse
  throwSpear() {
    if (this.hands.busy()) return;
    if (this.body.stamina < 8) { this.ui.toast('À bout de souffle'); return; }
    const slot = this.inv.tool('epieu'); if (!slot) return;
    this.gesture('swing');
    this.hands.play('throw', { on: (ev) => {
      if (ev === 'windup') this.body.drain(4);
      if (ev === 'done' && this.hands.held) this.hands.held.visible = true;
      if (ev !== 'release') return;
      if (this.hands.held) this.hands.held.visible = false;   // la main est vide jusqu'à ce qu'elle reprenne un autre épieu
      const sl = this.inv.tool('epieu'); if (!sl) return;
      const dur = Math.max(1, sl.dur - 1);
      this.inv.removeSlot(sl);
      this.spears.throw(dur, 1);
      this.body.drain(8); this.body.activity = 2.5;
      if (!this.inv.count('epieu')) this.equip(null, true); else this.hands.setHeld('epieu');
      this.milestone('throw', 'J’ai lancé l’épieu. Il faudra apprendre à juger la distance et la chute.');
    } });
  }
  takeHare(A) {
    if (!this.inv.canCarry('lievre', 1)) { this.ui.toast('Ton sac est trop lourd'); return; }
    this.hands.play('pickup'); this.audio.rustle();
    this.give('lievre', 1);
    for (const sp of A.spears || []) this.give('epieu', 1), this.fixDur('epieu', sp.dur);
    this.fauna.removeCarcass(A);
    this.destiny.act('hunt');
    this.milestone('hare', 'Un lièvre. Ce soir, de la viande — et une peau à faire sécher.');
  }
  fixDur(id, dur) { for (let i = this.inv.slots.length - 1; i >= 0; i--) { const s = this.inv.slots[i]; if (s.id === id) { s.dur = dur; return; } } }
  startButcher(A) {
    if (this.butcher || this.hands.busy()) return;
    const dur = A.kind === 'bear' ? 30 : A.kind === 'wolf' ? 12 : 16;
    this.butcher = { A, t: 0, dur };
    this.hands.play('craft', { time: dur, force: true, on: (ev) => { if (ev === 'tick') this.audio.scrape(); } });
    this.ui.progress('Dépeçage', 0);
  }
  finishButcher(A) {
    const male = !!A.male;
    if (A.kind === 'wolf') { this.give('peauLoup', 1, A); this.give('viande', 3, A); this.give('tendon', 1, A); this.give('os', 1, A); }
    else if (A.kind === 'bear') { this.give('peauOurs', 1, A); this.give('viande', 14, A); this.give('tendon', 3, A); this.give('os', 3, A); }
    else {
      this.give('viande', male ? 8 : 6, A); this.give('peauC', 1, A); this.give('tendon', 2, A); this.give('os', 2, A);
      if (male) this.give('boisCerf', 1, A);
    }
    for (const sp of A.spears || []) { this.give('epieu', 1, A); this.fixDur('epieu', sp.dur); }
    this.wear('couteau', 3);
    for (let i = 0; i < 8; i++) this.fauna.drip(A.x + (Math.random() - 0.5) * 1.4, A.z + (Math.random() - 0.5) * 1.4, 2.5);
    this.fx.dust(A.x, A.M.root.position.y + 0.3, A.z, 12, 0.6, [0.3, 0.06, 0.04], 1);
    this.fauna.removeCarcass(A);
    if (A.kind === 'wolf') this.write('J’ai dépecé le loup. Sa peau me tiendra chaud ; je n’oublierai pas ses yeux dans le noir.');
    else if (A.kind === 'bear') this.write('L’ours est tombé. Il m’a fallu une demi-heure pour le dépecer. Assez de viande pour des semaines, et une peau immense.');
    else this.write('J’ai dépecé ' + (male ? 'un cerf' : 'une biche') + '. Viande, peau, tendons, os' + (male ? ', et ses bois' : '') + '. Il faudra tout traiter vite.');
    if (A.kind === 'deer') this.milestone('butcher', 'Le premier gros gibier. Les mains rouges jusqu’aux coudes, et assez de viande pour une semaine — si elle ne se gâte pas.');
    this.lastKillAt = this.time; this.lastKillX = A.x; this.lastKillZ = A.z;   // l'odeur attire les prédateurs
  }
  onFaunaEvent(e) {
    if (e.t === 'kill') this.destiny.act('hunt', e.kind === 'bear' ? 2 : 1);
    if (e.t === 'kill' && e.kind === 'deer') this.milestone('kill_deer', 'Un cerf est tombé. Je m’approche doucement ; il ne bouge plus.');
    if (e.t === 'kill' && e.kind === 'wolf') { this.ui.toast('Le loup s’effondre'); this.milestone('kill_wolf', 'J’ai tué un loup. Les autres se sont tus, puis éloignés.'); }
    if (e.t === 'kill' && e.kind === 'bear') { this.ui.toast('L’ours s’effondre'); this.milestone('kill_bear', 'L’ours est tombé à quelques pas de moi. Je tremble encore.'); }
  }
  // blessure infligée par une bête : choc, sang, recul, et le carnet s'en souvient
  hurt(dmg, bleed, A, kind) {
    if (this.dead) return;
    const B = this.body, P = this.player;
    // les vêtements de cuir amortissent un peu les crocs
    const armor = (this.worn.corps === 'pelisse' ? 0.25 : this.worn.corps ? 0.15 : 0) + (this.worn.jambes ? 0.08 : 0) + (this.worn.dos ? 0.07 : 0);
    B.health -= dmg * (1 - armor); B.bleed = Math.min(1, B.bleed + bleed * (1 - armor));
    if (this.sleep) this.wake();
    P.shake = kind === 'bear' ? 1.4 : 0.8;
    // projeté en arrière, loin de la bête
    if (A) { const dx = P.pos.x - A.x, dz = P.pos.z - A.z, d = Math.hypot(dx, dz) || 1, k = kind === 'bear' ? 5 : 2.5; P.vel.x += dx / d * k; P.vel.z += dz / d * k; }
    this.ui.flash('hurt'); this.audio.bite(); this.audio.thud(0);
    if (kind === 'bear') this.audio.roar && this.audio.roar(0, 1.2);
    this.fx.dust(P.pos.x, P.eyeY - 0.6, P.pos.z, 10, 0.3, [0.4, 0.04, 0.03], 0.7);
    this.fauna.drip(P.pos.x, P.pos.z, 1.6);
    this.ui.toast(kind === 'bear' ? 'L’ours t’a fauché d’un coup de patte' : 'Un loup t’a mordu !');
    this.milestone('bitten_' + kind, kind === 'bear' ? 'L’ours m’a renversé comme une branche. Je saigne. Je dois panser ça, vite.' : 'Les crocs se sont refermés sur mon mollet. Le sang coule dans ma botte.');
    if (B.health <= 0) this.die();
  }
  shout() {
    this.audio.shout && this.audio.shout(); this.gesture('shout');
    this.hands.play('pickup2'); this.player.shake = 0.15;
    this.preds.shout();
    this.body.drain(6);
    this.milestone('shout', 'J’ai crié, les bras écartés, sans reculer. Ils ont hésité.');
  }
  onPredator(k) {
    if (k === 'pack') this.milestone('wolves', 'Des hurlements, de l’autre côté de la vallée. Puis plus près. Il me faudrait un feu.');
    if (k === 'bear') this.milestone('bear', 'Des traces énormes dans la boue, et une odeur de musc. Un ours rôde.');
  }
  // l'ours a trouvé la viande : il la dévore (au sol, ou sur la claie)
  bearAte(sc) {
    if (!sc) return;
    if (sc.drop && this.drops.has(sc.drop.id)) {
      const D = sc.drop, keep = D.items.filter(i => !['viande', 'viandeG', 'viandeS', 'poisson', 'lievre'].includes(i.id));
      this.removeDrop(D.id);
      if (keep.length) this.addDrop(D.id, keep, D.x, D.y, D.z);
      this.net.emit(['undrop', D.id, keep]);
      this.write('L’ours a trouvé la viande que j’avais laissée. Il ne reste que des os rongés.');
    }
    if (sc.rack && this.rackRaid) this.rackRaid(sc.rack);
  }
  nearFire(r = 3.5) { const P = this.player.pos; for (const F of this.fires.list.values()) if (F.lit && Math.hypot(F.x - P.x, F.z - P.z) < r) return F; return null; }
  bandage() {
    if (!this.inv.count('pansement')) return;
    this.inv.remove('pansement', 1);
    const was = this.body.bleed;
    this.body.bleed = Math.max(0, this.body.bleed - 0.7);
    this.body.health = Math.min(100, this.body.health + 6);
    this.hands.play('craft', { time: 2.5, force: true }); this.audio.rustle();
    this.ui.toast(was > 0.7 ? 'Le pansement rougit déjà… il en faudra un autre' : was > 0.02 ? 'Plaie bandée : le sang s’arrête' : 'Pansement posé');
    this.milestone('bandage', 'J’ai serré les fibres d’ortie autour de la plaie. Ça tient.');
  }
  homeActs(piece, acts) {
    if (this.industry.acts(piece, acts)) return true;
    const H = this.home, id = piece.id;
    switch (piece.type) {
      case 'claie': {
        const R = H.racks.get(id); if (!R) return false;
        const raw = this.inv.count('viande') + this.inv.count('poisson');
        const dry = R.strips.filter(s => s.p >= 1).length, n = R.strips.length;
        if (raw && n < 12) acts.push({ label: 'Suspendre la viande (' + Math.min(raw, 12 - n) + ')', run: () => H.hang(id) });
        if (n) acts.push({ label: dry === n ? 'Décrocher la viande séchée (' + n + ')' : 'Décrocher (' + dry + '/' + n + ' sèches)', run: () => H.unhang(id) });
        return true;
      }
      case 'coffre': acts.push({ label: 'Ouvrir le coffre', run: () => this.ui.openChest(id) }); return true;
      case 'porte': { const D = H.doors.get(id); if (D) acts.push({ label: D.open ? 'Fermer la porte' : 'Ouvrir la porte', run: () => { H.toggleDoor(id); this.hands.play('pickup'); } }); return true; }
      case 'collet': {
        const N = H.snares.get(id); if (!N) return false;
        if (N.caught === 1) acts.push({ label: 'Relever le collet : un lièvre', run: () => H.checkSnare(id) });
        else if (N.caught === 2) acts.push({ label: 'Relever le collet (restes)', run: () => H.checkSnare(id) });
        else acts.push({ label: 'Collet tendu', dim: true, run: () => this.ui.toast('Rien pour l’instant. Les lièvres passent surtout la nuit, en lisière.') });
        return true;
      }
      case 'potager': {
        const P = H.gardens.get(id); if (!P) return false;
        const ripe = P.plots.some(p => p && p.grow >= 1 && !p.dead);
        if (ripe) acts.push({ label: 'Récolter', run: () => H.harvest(id) });
        const seed = Object.keys(PLANTS).find(k => this.inv.count(k));
        if (seed && P.plots.some(p => !p)) acts.push({ label: 'Repiquer : ' + PLANTS[seed].name, run: () => H.plant(id, seed) });
        if (this.inv.count('potEau') && P.plots.some(Boolean)) acts.push({ label: 'Arroser', run: () => H.water(id) });
        const dead = P.plots.findIndex(p => p && p.dead);
        if (dead >= 0) acts.push({ label: 'Arracher les plants gelés', minor: true, run: () => { P.plots[dead] = null; H.emitGarden(id); H.layoutGarden(P); } });
        return true;
      }
    }
    return false;
  }
  // ------------------------------------------------------------------ hiver : glace des eaux dormantes, neige profonde
  stillWater(x, z) {
    for (const L of LAKES) { const ex = (x - L.cx) / L.rx, ez = (z - L.cz) / L.rz; if (ex * ex + ez * ez < 1.35) return L.level; }
    const d = Math.abs(x - riverX(z));
    if (z > 4300 && z < 5800 && d < 1500 && d > riverW(z) * 0.5 + 8) return MARSH_LVL;
    return null;
  }
  iceAt(x, z) {
    if (this.ice < 0.03) return null;
    const l = this.stillWater(x, z); if (l === null) return null;
    for (const H of this.iceHoles) if (Math.hypot(H.x - x, H.z - z) < H.r) return null;
    return l + 0.03;
  }
  updIce(dt, gdt, S) {
    // la glace s'épaissit sous -1 °C (~1 cm par heure à -10 °C), fond au-dessus de 0
    const T = S.temp;
    this.ice = clamp(this.ice + gdt / 3600 * (T < -1 ? (-1 - T) * 0.0011 : -Math.max(0, T) * 0.0022), 0, 0.45);
    U.uIce.value = smooth(0.012, 0.05, this.ice);
    U.uIceSnow.value = seasonOf(this.time) === 3 ? smooth(0.04, 0.2, this.ice) * 0.85 : 0;
    this.iceHoles = this.iceHoles.filter(H => this.time - H.t < 8 * 3600);
    const P = this.player;
    if (P.surface === 'glace' && P.onGround && P.speed > 0.3) {
      this.milestone('ice', this.ice < 0.08 ? 'La glace gémit sous mes pas. Elle est encore trop fine.' : 'J’ai traversé le lac gelé. La glace noire laisse voir des bulles prises dedans.');
      // glace fine : elle craque, puis cède sous la course ou le saut
      if (this.ice < 0.09) {
        const stress = (P.sprinting ? 2.5 : 1) * (this.inv.weight() > CAPACITY ? 1.5 : 1) * dt;
        this.iceStress = (this.iceStress || 0) + stress;
        if (Math.random() < dt * 0.9) this.audio.iceCrack(0.6 + (0.09 - this.ice) * 6);
        if (this.ice < 0.065 && this.iceStress > 2 + this.ice * 40) {
          this.iceHoles.push({ x: P.pos.x, z: P.pos.z, r: 2.4, t: this.time });
          this.iceStress = 0; this.audio.iceCrack(1.4); this.audio.splash(1.4);
          this.fx.splash(P.pos.x, P.pos.y, P.pos.z, 40, 1.4); P.shake = 1;
          this.ui.toast('La glace cède !'); this.write('La glace a cédé sous moi. L’eau glacée m’a coupé le souffle. Il faut sortir, et faire du feu, vite.');
          this.net.emit(['icehole', +P.pos.x.toFixed(1), +P.pos.z.toFixed(1)]);
        }
      } else this.iceStress = 0;
    }
  }
  snowDepth() {
    const P = this.player.pos, sl = U.uSnowline.value;
    const cover = smooth(sl - 70, sl + 50, P.y);
    if (cover <= 0 || this.build.onWood) return 0;
    if (this.build.sheltered(P.x, P.y + 1, P.z)) return 0;
    const winter = seasonOf(this.time) === 3;
    const deep = (winter ? 0.72 : 0.3) * smooth(-50, 500, P.y - sl) + 0.12;
    const f = this.world.forest(P.x, P.z, P.y, 0.2);      // moins de neige sous les sapins
    return clamp(cover * deep * (1 - f * 0.45), 0, 0.9);
  }
  // ------------------------------------------------------------------ vêtements
  insulation() {
    let ins = 0, wp = 0, n = 0;
    for (const k of WEAR_SLOTS) { const id = this.worn[k]; if (!id) continue; const w = ITEMS[id].wear; ins += w.ins; wp += w.wp; n++; }
    return { ins, wp: Math.min(0.8, wp), n };
  }
  wearItem(id) {
    const it = ITEMS[id]; if (!it || !it.wear || !this.inv.count(id)) return;
    const slot = it.wear.slot, prev = this.worn[slot];
    this.inv.remove(id, 1);
    this.worn[slot] = id;
    if (prev) this.give(prev, 1);
    this.audio.rustle(); this.hands.play('pickup2');
    this.ui.toast(it.name + ' : porté (' + SLOT_NAMES[slot].toLowerCase() + ')');
  }
  unwear(slot) {
    const id = this.worn[slot]; if (!id) return;
    if (!this.inv.canCarry(id, 1)) { this.ui.toast('Ton sac est trop lourd'); return; }
    delete this.worn[slot]; this.inv.add(id, 1, this.time); this.audio.rustle();
  }
  // eau de mer : la mer ouverte, hors du lit de la rivière qui s'y jette
  seaWater(x, z) { return this.world.isSea(x, z) && Math.abs(x - riverX(z)) > riverW(z) * 0.5 + 8; }
  drink(w) {
    if (this.body.water > 98) { this.ui.toast('Tu n’as plus soif'); return; }
    if (this.seaWater(w.x, w.z)) {
      this.hands.play('drink', { on: (ev) => { if (ev === 'gulp') { this.audio.gulp(); this.body.water = Math.max(0, this.body.water - 4); this.ui.toast('Salée ! L’eau de mer assoiffe encore plus.'); this.milestone('seawater', 'J’ai bu à la mer. Erreur : le sel brûle la gorge et la soif redouble.'); } } });
      return;
    }
    this.gesture('drink');
    this.hands.play('drink', { on: (ev) => {
      if (ev === 'splash') { this.fx.splash(w.x, w.y, w.z, 10, 0.4); this.audio.splash(0.4); }
      if (ev === 'gulp') {
        this.audio.gulp();
        const marsh = w.z > 4300 && w.z < 5900 && Math.abs(w.x - riverX(w.z)) > 40;
        const filt = this.inv.count('filtre') ? 0.15 : 1;
        if (filt < 1) this.wear('filtre');
        const r = this.body.drink(22, (marsh ? 0.3 : 0.03) * filt, Math.random());
        if (r === 'sick') { this.ui.toast('L’eau avait un goût de vase…'); this.write('J’ai bu une eau douteuse. Mon ventre se tord.'); }
        this.milestone('drink', 'L’eau de la Claire est glacée et claire. Mieux vaut boire au courant qu’aux eaux dormantes.');
      }
    } });
  }
  eat(id) {
    const it0 = ITEMS[id];
    if (it0 && it0.drink && !it0.food && this.inv.count(id)) {
      if (this.body.water > 97) { this.ui.toast('Tu n’as pas soif'); return; }
      this.inv.remove(id, 1); if (it0.ret) this.inv.add(it0.ret, 1, this.time);
      this.hands.play('eat', { force: true, on: (ev) => { if (ev === 'bite') this.audio.gulp(); } });
      const r = this.body.drink(it0.drink, (it0.risk || 0) * (this.inv.count('filtre') ? 0.15 : 1), Math.random());
      if (it0.chill) { this.body.temp -= 0.12; this.ui.toast('La neige fond dans ta bouche et te glace les dents'); return; }
      this.ui.toast(r === 'sick' ? 'L’eau avait un goût de vase…' : 'Tu bois (' + it0.name.toLowerCase() + ')');
      return;
    }
    const it = ITEMS[id]; if (!it || !it.food || !this.inv.count(id)) return;
    if (this.body.kcal > KCAL_MAX - 20) { this.ui.toast('Tu n’as plus faim'); return; }
    this.inv.remove(id, 1);
    this.hands.play('eat', { force: true, on: (ev) => { if (ev === 'bite') this.audio.bite(); } });
    const r = this.body.eat(it, Math.random());
    if (r === 'sick') { this.ui.toast('Ton estomac proteste…'); this.write('Je n’aurais pas dû manger ça cru.'); }
    this.ui.toast(it.name + ' (+' + it.food + ' kcal)');
  }
  bestFuel() { return ['buche', 'tourbe', 'charbon', 'branche', 'ecorce', 'herbe'].find(id => this.inv.count(id)); }
  feed(F) {
    const id = this.bestFuel(); if (!id) return;
    this.inv.remove(id, 1); this.fires.addFuel(F, ITEMS[id].fuel);
    this.hands.play('pickup'); this.audio.rustle();
    if (F.lit) this.fx.embers(F.x, F.y + 0.3, F.z, 18);
    this.net.emit(['fuel', F.id, Math.round(F.fuel * 10) / 10, F.lit ? 1 : 0]);
  }
  dismantle(S) {
    const need = PIECES[S.type].need;
    this.removePiece(S.id); this.net.emit(['unbld', S.id]);
    for (const k in need) { const n = Math.floor(need[k] / 2); if (n) this.give(k, n, S); }
    this.fx.dust(S.x, S.y + 0.4, S.z, 14, 0.8, [0.6, 0.55, 0.45], 1.5); this.audio.thud();
    this.ui.toast(PIECES[S.type].name + ' démonté');
  }
  // ------------------------------------------------------------------ séquences longues : feu à l'archet, souffle, cuisson, artisanat, sommeil
  // ce qui recueille la braise : amadou, à défaut écorce de bouleau, à défaut un nid d'herbe sèche
  tinder() { return this.inv.count('amadou') ? 'amadou' : this.inv.count('ecorce') ? 'ecorce' : this.inv.count('herbe') >= 2 ? 'herbe' : null; }
  startFirebow(F) {
    if (this.firebow || this.blow || this.craft || this.cook) return;
    if (this.hands.busy()) this.hands.cancel();     // geste en cours (poser une branche…) : l'allumage a priorité
    this.firebow = { F, prog: 0, speed: 0, phase: 0, t: 0, hint: true };
    this.hands.play('firebow', { force: true });
    this.hands.action.keepProps = true;
    this.hands.camHold = [-0.55, 0.5];      // à genoux, penché sur la planchette
    this.ui.sequence('firebow');
  }
  startBlow() {
    const F = this.firebow.F;
    this.firebow = null; this.hands.board.visible = this.hands.spindle.visible = false; this.hands.manual = false; this.hands.camHold = null;
    this.blow = { F, glow: 0.35, blows: 0, t: 0, flame: 0 };
    this.hands.play('blow', { force: true });
    this.hands.emberMat.opacity = 0.8;
    this.ui.sequence('blow');
    const tn = this.tinder(); if (tn) this.inv.remove(tn, tn === 'herbe' ? 2 : 1);
    this.wear('archet');
  }
  startCook(F, id) {
    if (this.cook) return;
    this.inv.remove(id, 1);
    this.cook = { F, id, t: 0, dur: id === 'poisson' ? 14 : id === 'potEau' ? 20 : 8 };
    this.hands.play('craft', { time: this.cook.dur });
    this.ui.progress('Cuisson : ' + ITEMS[id].name.toLowerCase(), 0);
  }
  craftItem(r) {
    if (this.craft || this.hands.busy()) return false;
    if (!this.inv.has(r.need)) return false;
    if (r.tools && !r.tools.every(t => this.inv.count(t))) return false;
    if (r.near === 'fire' && !this.nearFire()) { this.ui.toast('Il faut être près d’un feu allumé'); return false; }
    if (r.req && !this.industry.reqOk(r.req)) { this.ui.toast(this.industry.reqName(r.req)); return false; }
    if (r.upgrade) { const s = this.inv.slots.find(s => s.id === r.upgrade && !s.fe); if (!s) { this.ui.toast('Tous tes outils de ce type ont déjà une lame de fer'); return false; } }
    for (const k in r.need) this.inv.remove(k, r.need[k]);
    this.craft = { r, t: 0 };
    this.hands.play('craft', { time: r.time, force: true, on: (ev) => { if (ev === 'tick') (r.anim === 'knap' ? this.audio.knap() : this.audio.scrape()); } });
    this.ui.progress(r.upgrade ? 'Forge : lame de fer' : 'Fabrication : ' + ITEMS[r.out].name.toLowerCase(), 0);
    return true;
  }
  startSleep(bed) {
    if (this.body.energy > 85 && this.dateLabel().h > 6 && this.dateLabel().h < 19) { this.ui.toast('Tu n’as pas sommeil'); return; }
    this.bedId = bed.id;
    const solo = this.net.mode === 'solo' || !this.net.peers.size;
    this.sleep = { bed: true, t: 0, fast: false, solo, wake: false };
    this.ui.sequence('sleep');
    this.milestone('sleep', 'Première nuit sur un lit de branchages. Le sol ne me vole plus ma chaleur.');
  }
  wake() { if (!this.sleep) return; this.sleep = null; this.ui.sequence(null); this.write('Réveil. ' + this.dateLabel().text + ', ' + this.dateLabel().clock + '.'); }
  die() {
    if (this.dead) return;
    const p = this.player.pos;
    if (this.inv.slots.length) { this.dropItems(this.inv.slots.map(s => (s.dur !== undefined && ITEMS[s.id].tool ? { id: s.id, n: s.n, dur: s.dur } : { id: s.id, n: s.n })), p.x, this.world.height(p.x, p.z), p.z); this.inv.load([]); this.equip(null); }
    this.dead = { t: 0 };
    this.ui.sequence('dead');
    this.write('Je me suis effondré. Mes affaires sont restées là-bas.');
  }
  respawn() {
    const bed = this.bedId && this.build.list.get(this.bedId);
    const s = bed ? { x: bed.x + 1.2, z: bed.z } : this.spawn;
    this.player.place(s.x, this.world.height(s.x, s.z), s.z, this.player.yaw);
    this.body.health = 55; this.body.kcal = Math.max(this.body.kcal, 900); this.body.water = Math.max(this.body.water, 50); this.body.temp = 36.6; this.body.energy = Math.max(this.body.energy, 60); this.body.wet = 0; this.body.sick = 0; this.body.bleed = 0;
    for (const A of [...this.preds.list]) if (!A.dead) this.preds.remove(A);
    this.time += 6 * 3600;
    this.dead = null; this.ui.sequence(null);
  }
  updateSequences(dt, inp) {
    const H = this.hands;
    if (this.firebow) {
      const B = this.firebow; B.t += dt;
      if (inp.moveX || inp.moveZ || this.ui.cancelSeq) { this.ui.cancelSeq = false; this.firebow = null; H.cancel(); H.camHold = null; H.board.visible = H.spindle.visible = H.smoke.visible = false; this.ui.sequence(null); return; }
      // maintenir l'action : l'archet va-et-vient de plus en plus vite
      const pressing = inp.action;
      B.speed = lerp(B.speed, pressing ? 1 : 0, 1 - Math.exp(-dt * (pressing ? 1.5 : 3)));
      const wet = this.envState && this.envState.S.rain > 0.2 && !this.envState.sheltered ? 0.45 : 1;
      if (pressing) { B.prog += dt * B.speed * 0.085 * wet * (this.body.stamina > 3 ? 1 : 0.2); this.body.drain(dt * 7); }
      else B.prog = Math.max(0, B.prog - dt * 0.03);
      B.phase += dt * (2 + B.speed * 9);
      const s = Math.sin(B.phase);
      const tgt = H.action ? null : 1;
      // pose des mains pilotée directement : l'archet scie, la main gauche appuie sur le fuseau
      if (!H.action) {
        H.manual = true;
        const k = 1 - Math.exp(-dt * 14);
        H.curR.p.lerp(this._v.set(lerp(0.0, 0.24, 0.5 + 0.5 * s), -0.3 + Math.cos(B.phase) * 0.006, -0.37), k);
        H.curR.r.set(0.3, 0.15 * s, -1.45); H.curR.g = 0.95;
        H.curL.p.set(-0.06 + Math.sin(B.phase * 0.5) * 0.003, -0.38 - B.speed * 0.008, -0.42);
      }
      H.smokeU.uAmt.value = smooth(0.15, 0.7, B.prog);
      if (pressing && Math.floor(B.phase / Math.PI) !== Math.floor((B.phase - dt * (2 + B.speed * 9)) / Math.PI)) this.audio.squeak(B.speed);
      this.ui.progress(B.prog < 0.98 ? 'Friction : maintiens l’action' : 'Une braise !', B.prog);
      if (B.prog >= 1) { this.audio.notify(); this.startBlow(); }
      return;
    }
    if (this.blow) {
      const Bl = this.blow; Bl.t += dt;
      H.ember.scale.setScalar(0.6 + Bl.glow * 1.6);
      H.emberMat.opacity = 0.5 + Bl.glow * 0.5;
      H.glowSpr.material.opacity = Bl.glow * 0.9 * (0.85 + 0.15 * Math.sin(Bl.t * 18));
      H.smokeU.uAmt.value = 0.5 + Bl.glow * 0.5;
      Bl.glow = Math.max(0.15, Bl.glow - dt * 0.05);
      if (inp.actionDown || inp.use) {
        Bl.blows++; Bl.glow = Math.min(1.2, Bl.glow + 0.28); this.audio.blow();
        H.nest.position.z = -0.02; setTimeout(() => { H.nest.position.z = 0; }, 120);
      }
      this.ui.progress(Bl.glow < 1.05 ? 'Souffle sur la braise (touche l’action)' : 'Elle prend !', clamp(Bl.glow / 1.1, 0, 1));
      if (Bl.glow >= 1.1 && !Bl.done) {
        Bl.done = true;
        this.audio.ignite(); H.glowSpr.material.opacity = 1;
        H.play('place', { force: true, on: (ev) => {
          if (ev !== 'placed') return;
          H.nest.visible = false; H.smoke.visible = false; H.emberMat.opacity = 0; H.glowSpr.material.opacity = 0;
          const F = Bl.F; this.fires.light(F);
          this.fx.embers(F.x, F.y + 0.2, F.z, 40);
          this.net.emit(['fuel', F.id, Math.round(F.fuel * 10) / 10, 1]); this.net.emit(['sfx', 'ignite']);
          this.blow = null; this.ui.sequence(null); this.ui.progress(null);
          this.ui.toast('Le feu prend');
          this.milestone('fire', 'Le premier feu. Friction, braise, souffle — et soudain la flamme. Je ne suis plus seul dans le noir.');
        } });
      }
      if (inp.moveX || inp.moveZ || this.ui.cancelSeq) { this.ui.cancelSeq = false; this.blow = null; H.cancel(); H.nest.visible = H.smoke.visible = false; this.ui.sequence(null); this.ui.progress(null); this.ui.toast('La braise s’est éteinte'); }
      return;
    }
    if (this.cook) {
      const C = this.cook; C.t += dt;
      this.ui.progress('Cuisson : ' + ITEMS[C.id].name.toLowerCase(), C.t / C.dur);
      if (Math.random() < dt * 6) this.audio.crackle(0.8);
      if (!C.F.lit) { this.cook = null; this.ui.progress(null); this.give(C.id, 1); this.ui.toast('Le feu s’est éteint'); return; }
      if (C.t >= C.dur) { this.cook = null; this.ui.progress(null); this.give(ITEMS[C.id].cook, 1); this.audio.notify(); if (C.id === 'potEau') this.milestone('boil', 'L’eau a bouilli dans mon pot de terre. Plus de fièvre à craindre du marais.'); else this.milestone('cook', 'Un repas chaud. La différence est immense.'); }
      return;
    }
    if (this.butcher) {
      const B = this.butcher; B.t += dt;
      this.ui.progress('Dépeçage : ' + ({ wolf: 'loup', bear: 'ours' }[B.A.kind] || (B.A.male ? 'cerf' : 'biche')), B.t / B.dur);
      if (Math.random() < dt * 1.5) this.fauna.drip(B.A.x + (Math.random() - 0.5), B.A.z + (Math.random() - 0.5), 1.2);
      if (inp.moveX || inp.moveZ || this.ui.cancelSeq) { this.ui.cancelSeq = false; this.butcher = null; this.hands.cancel(); this.ui.progress(null); this.ui.toast('Dépeçage interrompu'); return; }
      if (B.t >= B.dur) { this.butcher = null; this.ui.progress(null); this.finishButcher(B.A); this.audio.notify(); }
      return;
    }
    if (this.craft) {
      const C = this.craft; C.t += dt;
      this.ui.progress(C.r.upgrade ? 'Forge : lame de fer' : 'Fabrication : ' + ITEMS[C.r.out].name.toLowerCase(), C.t / C.r.time);
      if (C.t >= C.r.time) {
        this.craft = null; this.ui.progress(null);
        if (C.r.upgrade) {
          // l'outil garde son manche : on remplace la pierre par une lame de fer forgée
          const s = this.inv.slots.find(s => s.id === C.r.upgrade && !s.fe);
          if (s) { s.fe = 1; s.dur = C.r.upgrade === 'hache' ? 520 : C.r.upgrade === 'pic' ? 600 : 400; this.inv.onChange && this.inv.onChange(); }
          else this.give('fer', C.r.need.fer || 1);
          this.audio.notify(); this.destiny.act('craft');
          this.milestone('fer_' + C.r.upgrade, C.r.upgrade === 'pic' ? 'Une vraie pioche de fer. La roche éclate sous le fer, la galerie avance enfin.' : C.r.upgrade === 'hache' ? 'Une lame de fer sur le vieux manche. Elle mord le bois deux fois plus vite et ne s’ébrèche plus sur les nœuds.' : 'Un couteau à lame de fer. Il tranche le cuir comme du papier.');
          return;
        }
        this.give(C.r.out, C.r.n); this.audio.notify(); this.destiny.act('craft'); this.destiny.item(C.r.out, C.r.n);
        if (C.r.extra) for (const k in C.r.extra) this.give(k, C.r.extra[k]);
        if (C.r.tools) for (const t of C.r.tools) if (ITEMS[t].tool && t !== 'pierre') this.wear(ITEMS[t].tool, 1);
        this.milestone('craft_' + C.r.out, ({ cordelette: 'Trois brins d’ortie tressés : une cordelette.', hache: 'Une hache de pierre, ligaturée à l’ortie. Grossière, mais elle mordra le bois.', couteau: 'Un éclat de silex emmanché. Mon premier couteau.', archet: 'Archet, fuseau, planchette. Reste à trouver la patience.', epieu: 'Un épieu. Les truites n’ont qu’à bien se tenir.', torche: 'Une torche, pour repousser la nuit.', buche: 'Le rondin éclate en quatre bûches.', viande: 'Le lièvre est vidé et dépouillé. Rien ne se perd.', fourrure: 'Les peaux ont séché au feu. Une fourrure souple, qui sent la fumée.', cuir: 'Gratter, tendre, fumer. Une journée de travail pour un cuir qui ne pourrira plus.', poincon: 'Un poinçon d’os. Je vais pouvoir coudre.', pansement: 'De quoi panser une plaie.', torchis: 'Terre et herbe pétries à pleines mains : du torchis.', litiere: 'Une litière d’herbe et de mousse, roulée serré.', filtre: 'Un cône d’écorce : gravier, sable, charbon. L’eau qui en goutte est claire.', potBouilli: 'La neige a fondu dans le pot. Une eau pure, sans goût.', mocassins: 'Des mocassins. Je ne sens plus chaque caillou.', jambieres: 'Des jambières de cuir.', veste: 'Une veste de cuir. Le vent ne passe plus.', cape: 'Une cape de fourrure. La première nuit froide où je n’ai pas grelotté.', pelisse: 'La pelisse d’ours. Elle pèse sur les épaules comme une bête vivante, et l’hiver peut venir.', bonnet: 'Un bonnet de fourrure.' })[C.r.out] || 'Fabriqué : ' + ITEMS[C.r.out].name + '.');
        if (ITEMS[C.r.out].tool && !this.held) this.equip(C.r.out);
      }
      return;
    }
    if (this.sleep) {
      const Sl = this.sleep; Sl.t += dt;
      // seul : la nuit passe vite ; à deux : seulement si les deux dorment
      let allAsleep = Sl.solo;
      if (!Sl.solo) { allAsleep = true; for (const [, Pe] of this.net.peers) if (!(Pe.pres && Pe.pres.a && Pe.pres.a.sl)) allAsleep = false; }
      Sl.fast = Sl.t > 1.2 && allAsleep && (this.net.mode === 'solo' || this.net.hosting);
      const d = this.dateLabel();
      this.ui.sleepInfo(d, allAsleep);
      if ((this.body.energy >= 99 && (d.h >= 6 && d.h < 20)) || this.ui.cancelSeq || (Sl.t > 2 && inp.actionDown)) { this.ui.cancelSeq = false; this.wake(); }
      return;
    }
    if (this.dead) { this.dead.t += dt; if (this.dead.t > 5 && (inp.actionDown || inp.use || this.ui.cancelSeq)) { this.ui.cancelSeq = false; this.respawn(); } }
  }
  // ------------------------------------------------------------------ mode construction
  enterBuild(type) {
    const lock = this.industry.unlocked(type); if (lock) { this.ui.toast(lock); return; }
    const need = this.pieceNeed(type);
    this.buildType = type; this.mode = 'build';
    this.ui.buildMode(type, this.inv.has(need));
  }
  exitBuild() { this.build.hideGhost(); this.mode = 'play'; this.buildType = null; this.ui.buildMode(null); }
  buildMode(inp) {
    const P = this.player, eye = new THREE.Vector3(P.pos.x, P.eyeY, P.pos.z), dir = P.dir(new THREE.Vector3());
    const type = this.buildType;
    const { p, why } = this.build.showGhost(type, eye, dir);
    const has = this.inv.has(this.pieceNeed(type));
    this.ui.buildStatus(why || (has ? null : 'Matériaux insuffisants'), p.snapped);
    if ((inp.actionDown || this.ui.placeReq) && !why && has && !this.hands.busy()) {
      this.ui.placeReq = false;
      const need = this.pieceNeed(type);
      for (const k in need) this.inv.remove(k, need[k]);
      const id = newId('b');
      this.placePiece(id, type, p.x, p.y, p.z, p.rot, true);
      this.destiny.act(type === 'potager' ? 'plant' : 'build');
      this.net.emit(['bld', id, type, +p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2), +p.rot.toFixed(3)]);
      this.hands.play('build'); this.gesture('swing');
      this.milestone('build_' + type, ({ foyer: 'Un cercle de pierres. Ici, il y aura du feu.', lit: 'Un lit de branchages, épais et souple.', appentis: 'Un appentis. Un toit, enfin, contre la pluie.', plancher: 'Un plancher de rondins, bien à plat. Une cabane peut naître ici.', mur: 'Un premier mur de rondins.', porte: 'Une porte. La cabane prend forme.', toit: 'Le toit est posé.' })[type]);
      if (!this.inv.has(this.pieceNeed(type))) this.exitBuild();
    } else if (this.ui.placeReq) { this.ui.placeReq = false; this.ui.toast(why || 'Matériaux insuffisants'); }
  }
}

function dropLabel(d) { const it = d.items[0]; if (!it) return ''; const n = d.items.reduce((a, b) => a + b.n, 0); return (ITEMS[it.id] ? ITEMS[it.id].name.toLowerCase() : '') + (n > 1 ? ' (' + n + ')' : ''); }
const r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000;
const tick = () => new Promise(r => setTimeout(r, 0));
// Stockage local d'abord ; sauvegarde en ligne si le local est vide ou indisponible.
function readKey(localKey, cloudKey) {
  let v = null; try { v = localStorage.getItem(localKey); } catch (e) { }
  return v || Cloud.get(cloudKey);
}
function loadExplored(str) {
  const N = EXP_N, raw = str.replace(/~(\d+)~/g, (m, k) => '0'.repeat(+k));
  if (raw.length >= N * N) return unb64(str, N * N);
  // anciennes sauvegardes (grilles 128² ou 256² sur ±10 km, avant la mer) : chaque cellule est reportée dans la grille actuelle
  const n0 = raw.length <= 128 * 128 ? 128 : 256, o = unb64(str, n0 * n0), u = new Uint8Array(N * N), C0 = 20000 / n0, C = MAP.size / N;
  for (let j = 0; j < n0; j++) for (let i = 0; i < n0; i++) if (o[j * n0 + i]) {
    const xa = Math.floor((-10000 + i * C0 - MAP.x0) / C), xb = Math.floor((-10000 + (i + 1) * C0 - MAP.x0) / C);
    const za = Math.floor((-10000 + j * C0 - MAP.z0) / C), zb = Math.floor((-10000 + (j + 1) * C0 - MAP.z0) / C);
    for (let z = za; z <= zb; z++) for (let x = xa; x <= xb; x++) if (x >= 0 && z >= 0 && x < N && z < N) u[z * N + x] = 1;
  }
  return u;
}
function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i] ? 49 : 48); return s.replace(/0{8,}/g, m => '~' + m.length + '~'); }
function unb64(s, n) { const x = s.replace(/~(\d+)~/g, (m, k) => '0'.repeat(+k)); const u = new Uint8Array(n); for (let i = 0; i < n && i < x.length; i++) u[i] = x.charCodeAt(i) === 49 ? 1 : 0; return u; }
