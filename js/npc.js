// WILDERNESS — les autres. Des personnages arrivent selon le destin (un feu de signal attire un voyageur, l'accueil
// en fait rester d'autres, un équipage débarque, le peuple des îles se montre, un marchand passe…). Chacun a un lieu,
// une routine (trajets entre quelques points, pauses, il se tourne vers toi quand tu approches), un caractère et une
// mémoire de vos échanges. Ils parlent par écrit : Claude leur prête sa voix quand la page y a droit (capacité
// « sample », consentement demandé au premier échange), sinon ils puisent dans des répliques écrites.
// Leur position ne dépend que du temps de jeu et du destin : les deux joueurs les voient au même endroit.
import * as THREE from 'three';
import { Avatar } from './avatar.js';
import { PATHS, ERAS, FUTURES } from './destiny.js';
import { SEASONS, seasonOf, DAY } from './sky.js';
import { hashStr, clamp, lerp } from './noise.js';
import { ITEMS } from './items.js';

// ------------------------------------------------------------------ la distribution
// tags : l'un d'eux fait venir le personnage ; at : lieu de vie (établissement) ; gift : ce qu'il donne une fois par jour
export const CAST = [
  { id: 'aurele', tags: ['signal'], name: 'Aurèle', role: 'voyageur', path: 'H', at: 'home', jacket: 0x6d5a3a,
    bio: 'Un marcheur d’une cinquantaine d’années, venu du col nord après avoir vu la fumée de ton feu de signal. Ancien charpentier, taiseux, précis, curieux de tout ce que tu as appris seul.',
    gift: ['cordelette', 2], hello: ['Ton feu se voyait depuis le col. J’ai marché trois jours pour savoir qui l’avait allumé.', 'Encore debout ? Bien. Ici, ça compte déjà beaucoup.'] },
  { id: 'ines', tags: ['accueil'], name: 'Inès', role: 'guérisseuse', path: 'N', at: 'home', jacket: 0x4b6b58,
    bio: 'Une femme vive qui connaît les plantes, les entorses et les fièvres. Elle soigne sans faire de discours et rit facilement.',
    gift: ['pansement', 1], hello: ['Montre-moi tes mains. Des ampoules partout… tu bâtis trop vite.', 'L’achillée pousse au bord du sentier. Tu marchais dessus.'] },
  { id: 'theo', tags: ['ouvriers'], name: 'Théo', role: 'bâtisseur', path: 'B', at: 'home', jacket: 0x8a4a2a,
    bio: 'Un jeune homme costaud, impatient, qui ne tient pas en place tant qu’un mur n’est pas d’aplomb.',
    gift: ['rondin', 2], hello: ['Le chantier avance. Il nous faudrait encore du bois sec.', 'Tu as vu la charpente ? Pas un clou, que des entailles.'] },
  { id: 'jeanne', tags: ['refuge'], name: 'Jeanne', role: 'bergère des hauts', path: 'N', at: 'home', jacket: 0x5a5f6e,
    bio: 'Une vieille femme sèche, perdue dans la neige l’hiver dernier et recueillie au refuge. Elle connaît le ciel et les bêtes.',
    gift: ['fourrure', 1], hello: ['Le vent tourne à l’ouest. Demain, de la pluie.', 'Sans ton refuge, la neige m’aurait gardée.'] },
  { id: 'malo', tags: ['equipage', 'voilier'], name: 'Malo', role: 'marin', path: 'M', at: 'coast', jacket: 0x2f4f7a,
    bio: 'Un marin bavard au visage tanné, capitaine d’un petit équipage qui longe la côte. Il parle des courants comme d’autres parlent de leurs amis.',
    gift: ['poisson', 2], hello: ['La marée descend dans une heure. Après, le chenal est à sec.', 'La mer est belle aujourd’hui. Méfie-toi quand même.'] },
  { id: 'nour', tags: ['message', 'comptoirIle'], name: 'Nour', role: 'naufragée', path: 'M', at: 'coast', jacket: 0x7a3a4a,
    bio: 'Une jeune femme qui a trouvé ta bouteille sur une plage lointaine et a suivi les courants jusqu’ici sur un radeau. Têtue, débrouillarde, elle dessine des cartes.',
    gift: ['coquillage', 3], hello: ['Ta bouteille ! Je l’ai gardée. Le dessin de la côte était faux, tu sais.', 'J’ai refait la carte des récifs. Il reste des blancs au sud.'] },
  { id: 'sefa', tags: ['peupleIles'], name: 'Sefa', role: 'insulaire', path: 'M', at: 'verte', jacket: 0x3a7a6a,
    bio: 'Un homme calme du peuple de l’île Verte, pêcheur au filet, qui parle peu et observe beaucoup. Son peuple vit ici depuis toujours.',
    gift: ['coco', 2], hello: ['Tu viens de la grande terre. On voyait ta fumée.', 'Le lagon nourrit ceux qui ne le pressent pas.'] },
  { id: 'baptiste', tags: ['commerce'], name: 'Baptiste', role: 'marchand ambulant', path: 'H', at: 'home', jacket: 0x7a6a2a,
    bio: 'Un marchand rond et rusé qui fait la tournée des communautés avec deux sacs énormes. Il exagère tout et tient parole.',
    gift: ['sel', 2], trade: true, hello: ['Du sel, des aiguilles, des nouvelles du sud ! Qu’est-ce que tu as à échanger ?', 'Je repasse dans dix jours. Garde-moi tes plus belles peaux.'] },
  { id: 'lucie', tags: ['conseil', 'federation'], name: 'Lucie', role: 'porte-parole du conseil', path: 'H', at: 'home', jacket: 0x5a3a6a,
    bio: 'Une femme posée qui écoute tout le monde avant de parler et rappelle les décisions du conseil. Ancienne institutrice.',
    gift: ['potBouilli', 1], hello: ['Le conseil se réunit ce soir. Ta voix compte, tu sais.', 'On manque de bras pour la récolte. On en parlera au feu.'] },
  { id: 'ada', tags: ['metropole', 'grandeCite', 'barrage', 'antenne'], name: 'Ada', role: 'ingénieure', path: 'B', at: 'home', jacket: 0x34424f,
    bio: 'Une ingénieure enthousiaste qui a remonté la vallée avec une caisse d’outils. Elle répare tout ce qui tourne, bourdonne ou s’allume.',
    gift: ['corde', 1], hello: ['La turbine tourne rond. Ce soir, on a de la lumière.', 'Donne-moi six mois et je te fais rouler une machine ici.'] },
  { id: 'kai', tags: ['citeFlottante', 'nomadesRecifs', 'reserveMarine'], name: 'Kaï', role: 'plongeur', path: 'M', at: 'coast', jacket: 0x2a6a7a,
    bio: 'Un plongeur rieur qui replante le corail et connaît chaque poisson du lagon par son caractère.',
    gift: ['crabe', 2], hello: ['Le corail repart ! Il faut voir ça de près.', 'Les tortues sont revenues sur l’atoll.'] },
  { id: 'elie', tags: ['ecodomes', 'sanctuaire', 'canopee', 'jardinSauvage'], name: 'Élie', role: 'botaniste', path: 'N', at: 'home', jacket: 0x4a6a2a,
    bio: 'Une botaniste rêveuse et précise qui note chaque plante dans un carnet usé et parle aux arbres à mi-voix.',
    gift: ['baies', 4], hello: ['Les orchidées sauvages sont sorties près du ruisseau.', 'Une forêt, c’est une conversation très lente.'] },
];

const TOPICS = [
  { id: 'qui', q: 'Qui es-tu ?' },
  { id: 'ici', q: 'Que penses-tu de ce qu’on bâtit ici ?' },
  { id: 'conseil', q: 'Tu aurais un conseil ?' },
];
// répliques écrites (sans IA) : par sujet, quelques variantes génériques qui prennent la couleur du personnage
const WRITTEN = {
  qui: (N) => [N.bio.split('. ')[0].replace(/^Une? /, 'Je suis un' + (N.bio.startsWith('Une') ? 'e ' : ' ')) + '.', 'On m’appelle ' + N.name + '. ' + cap(N.role) + ', depuis toujours.'],
  ici: (N, ctx) => [ctx.era >= 2 ? 'Ça a changé si vite… Je me souviens quand il n’y avait qu’une cabane.' : 'C’est petit, mais c’est solide. Ça se voit que vous y tenez.', ctx.lean ? 'Tu ' + { B: 'bâtis comme si tu voulais que ça dure cent ans', M: 'regardes toujours vers la mer', N: 'prends soin de la forêt plus que de toi', H: 'ouvres ta porte à tout le monde' }[ctx.lean] + '. C’est rare.' : 'Il y a de la place pour d’autres, ici.'],
  conseil: (N, ctx) => [{ hiver: 'Ne gaspille pas ton bois en automne. L’hiver est long.', ete: 'Bois avant d’avoir soif. La chaleur trompe.', mer: 'Ne nage jamais quand la marée descend.', any: 'Fais sécher ta viande avant les pluies.' }[ctx.season === 3 ? 'hiver' : ctx.season === 1 ? 'ete' : N.path === 'M' ? 'mer' : 'any'], 'Écoute les oiseaux. Quand ils se taisent, quelque chose approche.'],
  bye: () => ['À plus tard.', 'Prends soin de toi.', 'Reviens quand tu veux.'],
};
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export class People {
  constructor(game) {
    this.g = game; this.list = new Map(); this.talkT = {};
    this.open = null; this.aiOk = false; this.sampleP = null; this.busy = false;
    this.memory = {};               // id → derniers échanges (gardés dans la sauvegarde)
    this.css(); this.dom();
  }
  // ---------------------------------------------------------------- qui est là
  present() {
    const D = this.g.destiny;
    return CAST.filter(N => N.tags.some(t => D.tags[t]) && !(D.tags.solitude && N.id !== 'sefa'));
  }
  anchor(N) {
    const g = this.g, D = g.destiny, S = g.settle;
    const C = S && S.clusters.get(N.at);
    if (C && C.mods.length) return { x: C.cx, z: C.cz };
    if (N.at === 'verte') return { x: -3600 + 420, z: 14250 - 300 };
    if (N.at === 'coast') { const m = S && [...S.mods.values()].find(m => m.cl === 'coast'); if (m) return { x: m.x, z: m.z }; }
    if (D.home) return { x: D.home.x, z: D.home.z };
    const sp = g.spawn; return { x: sp.x, z: sp.z };
  }
  // routine : quatre points autour du lieu de vie, marche lente, pauses ; une pure fonction du temps
  pose(N, t) {
    const A = this.anchor(N), R = rng(hashStr(N.id));
    const pts = [];
    for (let i = 0; i < 4; i++) { const a = R() * Math.PI * 2, r = 5 + R() * 9; pts.push([A.x + Math.cos(a) * r, A.z + Math.sin(a) * r]); }
    const W = this.g.world;
    const legT = 24, pause = 20, cyc = (legT + pause) * 4;
    const u = ((t / 24 + hashStr(N.id) % 997) % cyc + cyc) % cyc;           // en secondes réelles environ
    const k = Math.floor(u / (legT + pause)), f = u - k * (legT + pause);
    const a = pts[k], b = pts[(k + 1) % 4];
    const s = f < pause ? 0 : (f - pause) / legT;
    const e = s * s * (3 - 2 * s);
    let x = lerp(a[0], b[0], e), z = lerp(a[1], b[1], e);
    // pas dans l'eau
    if (W.height(x, z) < W.waterLevel(x, z) - 0.2) { x = A.x; z = A.z; }
    const yaw = Math.atan2(-(b[0] - a[0]), -(b[1] - a[1]));
    return { x, z, y: W.height(x, z), yaw, moving: f >= pause };
  }
  update(dt) {
    const g = this.g, D = g.destiny, P = g.player;
    const here = this.present();
    // arrivées et départs
    for (const N of here) if (!this.list.has(N.id)) {
      const av = new Avatar(g.scene, N.name, 0);
      const chest = av.torso.children[0]; if (chest && chest.material) { chest.material = chest.material.clone(); chest.material.color.setHex(N.jacket); }
      this.list.set(N.id, { N, av, yaw: 0, look: 0 });
      if (!g.flags['met_' + N.id] && g.mode !== 'menu' && g.time > 10) { g.flags['met_' + N.id] = 1; g.ui && g.ui.toast('Quelqu’un est là : ' + N.name + ', ' + N.role); g.write('Quelqu’un approche du ' + (N.at === 'coast' ? 'rivage' : 'foyer') + '. ' + N.name + ', ' + N.role + '.'); }
    }
    for (const [id, E] of this.list) if (!here.includes(E.N)) { E.av.dispose(); this.list.delete(id); }
    if (!g.net || g.net.mode === 'solo' || g.net.hosting) D.npcs = here.length;
    // déplacement, regard vers le joueur proche
    for (const E of this.list.values()) {
      const p = this.pose(E.N, g.time);
      const d = Math.hypot(P.pos.x - p.x, P.pos.z - p.z);
      const talking = this.open && this.open.N === E.N;
      const near = d < 6 || talking;
      E.look = lerp(E.look, near ? 1 : 0, 1 - Math.exp(-dt * 3));
      const toP = Math.atan2(-(P.pos.x - p.x), -(P.pos.z - p.z));
      let dy = toP - p.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      const yaw = p.yaw + dy * E.look;
      const stand = near && !p.moving ? 1 : 0;
      E.pos = p; E.d = d;
      if (talking || (near && d < 3)) { if (!E.hold) E.hold = { x: p.x, z: p.z, y: p.y }; }
      else E.hold = null;
      const q = E.hold || p;
      E.av.update(Math.max(dt, 1e-3), [q.x, q.y, q.z, yaw, (talking ? -0.1 : 0) * stand], { h: null });
      E.av.root.visible = d < 400;
      E.av.tag.visible = d < 25;
    }
  }
  target(eye, dir, reach = 3.2) {
    let best = null, bd = reach;
    for (const E of this.list.values()) {
      if (!E.pos) continue;
      const q = E.hold || E.pos;
      const cx = q.x - eye.x, cy = q.y + 1.3 - eye.y, cz = q.z - eye.z;
      const t = cx * dir.x + cy * dir.y + cz * dir.z; if (t < 0 || t > bd) continue;
      const dx = cx - dir.x * t, dy = cy - dir.y * t, dz = cz - dir.z * t;
      if (dx * dx + dy * dy + dz * dz < 0.55 * 0.55) { bd = t; best = E; }
    }
    return best;
  }

  // ---------------------------------------------------------------- la conversation
  ctx() {
    const g = this.g, D = g.destiny, st = D.story();
    const lean = Object.entries(D.aff).sort((a, b) => b[1] - a[1])[0];
    return { era: D.era, eraName: ERAS[D.era], future: D.future && FUTURES[D.future] ? FUTURES[D.future].name : null, history: st.history, lean: lean[1] > 6 ? lean[0] : null, season: seasonOf(g.time), seasonName: SEASONS[seasonOf(g.time)], day: Math.floor(g.time / DAY) + 1, others: this.present().map(N => N.name + ' (' + N.role + ')') };
  }
  talk(E) {
    const g = this.g, N = E.N;
    if (this.open) return;
    this.open = E; this.log = [];
    g.app.input.enabled = false;
    if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock();
    const u = this.ui;
    u.root.style.setProperty('--c', (PATHS[N.path] || PATHS.H).col);
    u.av.textContent = N.name.charAt(0); u.nm.textContent = N.name; u.rl.textContent = N.role;
    u.root.classList.add('on');
    g.destiny.act('talk');
    if (!g.flags.talked) { g.flags.talked = 1; }
    g.destiny.reach('rencontre', { x: E.pos.x, z: E.pos.z });
    // cadeau du jour
    const day = Math.floor(g.time / DAY);
    let gift = null;
    if (N.gift && this.talkT[N.id] !== day) { this.talkT[N.id] = day; gift = N.gift; }
    const first = !(this.memory[N.id] && this.memory[N.id].length);
    this.say(first ? N.hello[0] : N.hello[1 + (day % Math.max(1, N.hello.length - 1))] || N.hello[0], this.replies(N), gift);
    // première prise de parole par l'IA (au clic : le consentement est demandé à ce moment-là)
    this.ai(N, null).then(r => { if (r && this.open === E && !this.typing) { this.say(r.line, r.replies, null); } }).catch(() => {});
    g.audio.page && g.audio.page();
  }
  replies(N) { return TOPICS.map(t => t.q); }
  say(line, replies, gift) {
    const u = this.ui, N = this.open && this.open.N; if (!N) return;
    this.log.push({ who: N.name, text: line });
    this.type(line);
    u.rep.innerHTML = '';
    const all = [...(replies || []).slice(0, 3), 'Au revoir'];
    all.forEach((q, i) => {
      const b = document.createElement('button'); b.className = 'np-r' + (i === all.length - 1 ? ' bye' : ''); b.textContent = q;
      b.style.setProperty('--i', i);
      b.addEventListener('click', (e) => { e.stopPropagation(); this.pick(q, i === all.length - 1); });
      u.rep.appendChild(b);
    });
    if (gift) {
      const [id, n] = gift; this.g.give(id, n);
      setTimeout(() => this.open && this.g.ui.toast(N.name + ' te donne : ' + (ITEMS[id] ? ITEMS[id].name.toLowerCase() : id) + (n > 1 ? ' × ' + n : '')), 900);
    }
  }
  async pick(q, bye) {
    const N = this.open && this.open.N; if (!N || this.busy) return;
    this.log.push({ who: 'toi', text: q });
    if (bye) { this.type(WRITTEN.bye()[Math.floor(Math.random() * 3)]); this.ui.rep.innerHTML = ''; setTimeout(() => this.close(), 1200); return; }
    this.busy = true; this.ui.rep.classList.add('wait'); this.ui.tx.textContent = '…';
    let r = null;
    try { r = await this.ai(N, q); } catch (e) { r = null; }
    if (!this.open) { this.busy = false; return; }
    if (!r) {
      const t = TOPICS.find(t => t.q === q), L = (WRITTEN[t ? t.id : 'ici'] || WRITTEN.ici)(N, this.ctx());
      r = { line: L[(this.log.length >> 1) % L.length], replies: this.replies(N) };
    }
    this.busy = false; this.ui.rep.classList.remove('wait');
    this.say(r.line, r.replies, null);
    const M = this.memory[N.id] || (this.memory[N.id] = []);
    M.push(q.slice(0, 80) + ' → ' + r.line.slice(0, 120)); if (M.length > 6) M.shift();
  }
  close() {
    if (!this.open) return;
    this.open = null; this.ui.root.classList.remove('on'); this.typing = null;
    this.g.app.input.enabled = true;
  }
  // ---------------------------------------------------------------- Claude prête sa voix (capacité « sample »)
  async sampler() {
    if (!this.sampleP) this.sampleP = (window.claude && window.claude.use ? window.claude.use('sample') : Promise.resolve(null)).catch(() => null);
    return this.sampleP;
  }
  async ai(N, q) {
    if (this.aiOff) return null;
    const sample = await Promise.race([this.sampler(), new Promise(r => setTimeout(() => r(null), 4000))]);
    if (!sample) return null;
    const c = this.ctx();
    const mem = (this.memory[N.id] || []).join(' | ');
    const convo = this.log.slice(-6).map(l => l.who + ' : ' + l.text).join('\n');
    const prompt = `Tu joues ${N.name}, ${N.role}, un personnage d'un jeu de survie réaliste en pleine nature (vallées, montagne, côte, îles tropicales). ${N.bio}
Monde : ${c.eraName}${c.future ? ' — futur choisi : ' + c.future : ''}. ${c.seasonName}, jour ${c.day}. Destin des joueurs jusqu'ici : ${c.history.join(' ; ') || 'rien encore'}. Autres personnes présentes : ${c.others.join(', ') || 'personne'}.
Souvenirs de vos échanges : ${mem || 'aucun, c’est votre première vraie conversation'}.
Conversation récente :
${convo}
${q ? 'Le joueur dit : « ' + q + ' »' : 'Le joueur s’approche et te salue.'}
Règles : réponds en français, tutoie le joueur, 1 ou 2 phrases courtes et concrètes, ton naturel et propre au personnage. Monde réaliste : aucune magie, aucun monstre, rien de fantastique. N'invente pas de mécanique de jeu.
Propose aussi 3 réponses courtes (6 mots maximum chacune) que le joueur pourrait te faire.
Réponds uniquement avec ce JSON : {"line": "...", "replies": ["...", "...", "..."]}`;
    try {
      const ctrl = new AbortController(); const to = setTimeout(() => ctrl.abort(), 14000);
      const res = await sample(prompt, { modelTier: 'quick', signal: ctrl.signal, cache: false });
      clearTimeout(to);
      const j = parseJSON(res && res.text);
      if (!j || !j.line) return null;
      this.aiOk = true;
      return { line: String(j.line).slice(0, 300), replies: (Array.isArray(j.replies) ? j.replies : []).map(s => String(s).slice(0, 60)).filter(Boolean).slice(0, 3) };
    } catch (e) {
      if (e && (e.code === 'not_granted' || e.code === 'unavailable')) this.aiOff = true;
      return null;
    }
  }
  // la voix intérieure des « Time to choose » (seulement si Claude a déjà été accepté : jamais de demande au milieu d'une cinématique)
  async narrate(o) {
    if (!this.aiOk || this.aiOff) return null;
    const sample = await this.sampler(); if (!sample) return null;
    const c = this.ctx();
    const prompt = o.phase === 'intro'
      ? `Tu es la voix intérieure d'un survivant dans un jeu réaliste en pleine nature. Moment : « ${o.jalon} ». Époque : ${c.eraName}. Choix passés : ${c.history.join(' ; ') || 'aucun'}. Choix possibles : ${o.options.join(' / ')}. Écris 2 phrases au présent, à la deuxième personne, sobres et évocatrices, qui posent la question de ce qui vient. Pas de magie. Réponds avec le texte seul.`
      : `Tu es la voix intérieure d'un survivant dans un jeu réaliste en pleine nature. Il vient de choisir : ${o.chosen.join(' + ')}${o.mixed ? ' (deux voies mêlées, choisies à deux)' : ''}. Écris 1 phrase brève, au présent, deuxième personne, qui scelle ce choix. Pas de magie. Texte seul.`;
    try {
      const res = await Promise.race([sample(prompt, { modelTier: 'quick', cache: false }), new Promise((_, rj) => setTimeout(() => rj(new Error('t')), 2600))]);
      const t = res && res.text && res.text.trim().replace(/^["«\s]+|["»\s]+$/g, '');
      return t && t.length > 8 ? t : null;
    } catch (e) { return null; }
  }
  // ---------------------------------------------------------------- texte qui s'écrit
  type(text) { this.ui.tx.textContent = ''; this.typing = { text, i: 0, acc: 0 }; }
  tick(dt) {
    const T = this.typing; if (!T) return;
    T.acc += dt * 42;
    let add = ''; while (T.acc >= 1 && T.i < T.text.length) { add += T.text[T.i++]; T.acc--; }
    if (add) this.ui.tx.textContent += add;
    if (T.i >= T.text.length) this.typing = null;
  }
  save() { return { mem: this.memory, gifts: this.talkT }; }
  load(S) { this.memory = (S && S.mem) || {}; this.talkT = (S && S.gifts) || {}; }
  reset() { for (const E of this.list.values()) E.av.dispose(); this.list.clear(); this.memory = {}; this.talkT = {}; this.close(); }
  dom() {
    const r = document.createElement('div'); r.id = 'npc';
    r.innerHTML = '<div class="np-box"><div class="np-h"><div class="np-av"></div><div><div class="np-nm"></div><div class="np-rl"></div></div><button class="np-x">✕</button></div><div class="np-tx"></div><div class="np-rep"></div></div>';
    document.body.appendChild(r);
    const q = (s) => r.querySelector(s);
    this.ui = { root: r, av: q('.np-av'), nm: q('.np-nm'), rl: q('.np-rl'), tx: q('.np-tx'), rep: q('.np-rep') };
    q('.np-x').addEventListener('click', (e) => { e.stopPropagation(); this.close(); });
    for (const ev of ['touchstart', 'touchmove', 'pointerdown']) r.addEventListener(ev, (e) => e.stopPropagation(), { passive: true });
    window.addEventListener('keydown', (e) => { if (!this.open) return; if (e.code === 'Escape') this.close(); const k = /^Digit([1-4])$/.exec(e.code); if (k) { const b = this.ui.rep.children[+k[1] - 1]; if (b) b.click(); } });
  }
  css() {
    const st = document.createElement('style');
    st.textContent = `
#npc{position:fixed;left:0;right:0;bottom:0;z-index:35;display:flex;justify-content:center;padding:0 calc(14px + var(--sar)) calc(12px + var(--sab)) calc(14px + var(--sal));pointer-events:none;opacity:0;transform:translateY(30px);transition:opacity .45s,transform .6s cubic-bezier(.2,.9,.2,1)}
#npc.on{opacity:1;transform:none;pointer-events:auto}
#npc .np-box{width:min(760px,100%);border-radius:16px;padding:14px 16px 12px;background:linear-gradient(170deg,rgba(32,29,24,.9),rgba(12,12,12,.94));box-shadow:inset 0 0 0 1px rgba(255,255,255,.07),0 20px 60px rgba(0,0,0,.5),0 0 50px -20px var(--c);position:relative;overflow:hidden}
#npc .np-box::before{content:'';position:absolute;left:0;top:0;bottom:0;width:3px;background:var(--c);box-shadow:0 0 18px var(--c)}
#npc .np-h{display:flex;align-items:center;gap:10px;margin-bottom:6px}
#npc .np-av{width:38px;height:38px;border-radius:50%;display:grid;place-items:center;font-family:var(--serif);font-size:19px;color:#fff;background:radial-gradient(circle at 35% 30%,color-mix(in srgb,var(--c) 80%,#fff),color-mix(in srgb,var(--c) 55%,#000));box-shadow:0 0 0 1px rgba(255,255,255,.2),0 0 16px -2px var(--c)}
#npc .np-nm{font-family:var(--serif);font-size:18px;color:#f4ecda}
#npc .np-rl{font-size:10px;letter-spacing:.2em;text-transform:uppercase;color:var(--c);filter:brightness(1.3)}
#npc .np-x{margin-left:auto;background:none;border:0;color:rgba(244,236,218,.6);font-size:16px;padding:8px;cursor:pointer}
#npc .np-tx{font-family:var(--serif);font-size:clamp(15px,2vw,19px);line-height:1.45;color:#f4ecda;min-height:2.9em}
#npc .np-rep{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px;transition:opacity .3s}
#npc .np-rep.wait{opacity:.35;pointer-events:none}
#npc .np-r{font:inherit;font-size:clamp(12px,1.5vw,14px);color:#f4ecda;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.14);border-radius:20px;padding:8px 13px;cursor:pointer;animation:npIn .5s cubic-bezier(.2,.9,.2,1) both;animation-delay:calc(var(--i)*.07s);transition:background .25s,border-color .25s}
#npc .np-r:hover,#npc .np-r:active{background:color-mix(in srgb,var(--c) 22%,transparent);border-color:var(--c)}
#npc .np-r.bye{color:rgba(244,236,218,.6)}
@keyframes npIn{from{opacity:0;transform:translateY(8px)}}`;
    document.head.appendChild(st);
  }
}
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function parseJSON(t) {
  if (!t) return null;
  try { return JSON.parse(t); } catch (e) { }
  const m = /\{[\s\S]*\}/.exec(t); if (!m) return null;
  try { return JSON.parse(m[0]); } catch (e) { return null; }
}
