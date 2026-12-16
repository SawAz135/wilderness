// WILDERNESS — le destin.
// Tout ce que font les joueurs nourrit quatre affinités : bâtir (B), la mer (M), la nature (N), les humains (H).
// À sept grands moments de la partie, chacun unique (première maison, premier hiver, la mer, les îles, le sommet,
// la première rencontre, une année entière), le monde se fige : « Time to choose ». Les choix proposés dépendent de
// ce qu'on a vécu ; chaque choix est définitif et a des effets réels : établissements qui sortent de terre, époques
// (âge sauvage → pionniers → âge industriel → futur), personnages qui arrivent, véhicules, électricité, recettes,
// talents. À deux, chacun vote ; en cas de désaccord, les deux voies se mêlent mais avancent moins vite.
// L'hôte fait autorité : il déclenche, reçoit les votes, tranche et diffuse l'état.

export const PATHS = {
  B: { name: 'Bâtir', col: '#e0a35c', glow: [1.0, 0.62, 0.3], icon: 'B' },
  M: { name: 'La mer', col: '#4fb4dc', glow: [0.3, 0.75, 1.0], icon: 'M' },
  N: { name: 'La nature', col: '#86c96a', glow: [0.5, 0.95, 0.4], icon: 'N' },
  H: { name: 'Les humains', col: '#e48aa0', glow: [1.0, 0.5, 0.65], icon: 'H' },
};
export const ERAS = ['Âge sauvage', 'Pionniers', 'Âge industriel', 'Futur'];
const ERA_AT = [0, 1, 3, 5];                 // progrès cumulé qui ouvre chaque époque

// ------------------------------------------------------------------ les sept moments
export const JALONS = {
  maison: { title: 'La première maison', q: 'Un toit, des murs, une porte. Pour la première fois, un endroit à toi. Et maintenant ?' },
  hiver: { title: 'Le premier hiver est passé', q: 'Tu as tenu. La neige fond, les jours rallongent. Qu’as-tu appris du froid ?' },
  mer: { title: 'La mer', q: 'L’horizon s’ouvre d’un coup. Le sel, le vent, le bruit des vagues. Que va-t-elle devenir pour toi ?' },
  ile: { title: 'Les îles', q: 'Le sable est blanc, l’eau turquoise. Personne n’a jamais marqué cet endroit. Le feras-tu ?' },
  sommet: { title: 'Le sommet', q: 'Tout le territoire est à tes pieds : les vallées, les lacs, la côte, les îles. Que vois-tu pour lui ?' },
  rencontre: { title: 'L’autre', q: 'Quelqu’un est là. Un visage humain, après tout ce temps. Que fais-tu ?' },
  an: { title: 'Une année', q: 'Les quatre saisons ont tourné. Tout ce que tu as fait dessine un avenir. Lequel ?' },
};

// ------------------------------------------------------------------ les choix
// p : progrès vers les époques suivantes ; a : affinités ; tags : effets réels (lus par les établissements,
// les personnages, les véhicules, l'électricité, les recettes et les talents) ; req : condition d'apparition
const O = (o) => o;
export const OPTIONS = [
  // --- première maison
  O({ id: 'hameau', j: 'maison', path: 'B', title: 'Continuer à bâtir', sub: 'La cabane devient un hameau : atelier, réserve, palissade, chemins.', p: 1, a: { B: 12 }, tags: ['hameau', 'atelier'], gives: 'Atelier, planches, nouvelles constructions' }),
  O({ id: 'pierre', j: 'maison', path: 'B', title: 'Bâtir en pierre', sub: 'Fondations de pierre, murs épais : une maison pour cent ans.', p: 1, a: { B: 14 }, tags: ['hameau', 'carriere'], req: s => s.aff.B > 18, gives: 'Carrière, maisons de pierre, matériaux réduits' }),
  O({ id: 'appel', j: 'maison', path: 'M', title: 'Prendre la mer', sub: 'Descendre jusqu’à la côte, planter un ponton, construire une barque.', p: 1, a: { M: 12 }, tags: ['ponton', 'barque'], gives: 'Ponton, barque, pêche en mer' }),
  O({ id: 'pecheur', j: 'maison', path: 'M', title: 'Devenir pêcheur', sub: 'Filets, nasses, fumoir à poisson : vivre de l’eau.', p: 1, a: { M: 12, N: 2 }, tags: ['ponton', 'barque', 'filets'], req: s => s.flags.fish, gives: 'Filets à poisson, barque, ponton' }),
  O({ id: 'pacte', j: 'maison', path: 'N', title: 'Retourner à la nature', sub: 'Ne prendre que le nécessaire. La forêt nourrit ceux qui la respectent.', p: 0, a: { N: 14 }, tags: ['herbier', 'jardinSauvage'], gives: 'Remèdes, la faune revient, cueillette qui repousse vite' }),
  O({ id: 'chasseur', j: 'maison', path: 'N', title: 'Vivre de la chasse', sub: 'Suivre les bêtes, connaître leurs coulées, ne jamais gaspiller.', p: 0, a: { N: 12, B: 2 }, tags: ['herbier', 'pisteur'], req: s => s.flags.kill_deer || s.flags.hare, gives: 'Pistage, gibier plus abondant, fumoir' }),
  O({ id: 'signal', j: 'maison', path: 'H', title: 'Chercher d’autres humains', sub: 'Allumer un grand feu de signal sur la crête. Quelqu’un finira par venir.', p: 1, a: { H: 12 }, tags: ['signal', 'campement'], gives: 'Un premier étranger arrive, campement' }),
  O({ id: 'duo', j: 'maison', path: 'H', title: 'Fonder une famille d’élection', sub: 'Vous êtes deux : faire de cette maison un foyer ouvert.', p: 1, a: { H: 14 }, tags: ['signal', 'campement', 'accueil'], req: s => s.flags.coop, gives: 'Accueil, deux arrivants, entraide' }),
  // --- premier hiver
  O({ id: 'reserves', j: 'hiver', path: 'B', title: 'Plus jamais ça : des réserves', sub: 'Grenier, glacière, bûcher plein. Le prochain hiver ne te prendra rien.', p: 1, a: { B: 8, N: 2 }, tags: ['grenier', 'glaciere'], gives: 'Grenier et glacière : la nourriture ne se gâte plus' }),
  O({ id: 'forge', j: 'hiver', path: 'B', title: 'Le feu qui forge', sub: 'Un bas-fourneau, du minerai, du charbon : le premier fer.', p: 1, a: { B: 10 }, tags: ['forge', 'fer'], gives: 'Forge, fer, outils de fer' }),
  O({ id: 'sud', j: 'hiver', path: 'M', title: 'Partir vers le sud', sub: 'Les hivers sont doux aux îles : y fonder un second foyer.', p: 1, a: { M: 10 }, tags: ['comptoirIle', 'voilier'], gives: 'Voilier, comptoir aux îles' }),
  O({ id: 'ours', j: 'hiver', path: 'N', title: 'Apprendre de l’ours', sub: 'Vivre au rythme des saisons, dormir long, manger gras, ne plus lutter contre l’hiver.', p: 0, a: { N: 10 }, tags: ['rythme'], gives: 'Le froid mord moins, le sommeil répare plus' }),
  O({ id: 'partage', j: 'hiver', path: 'H', title: 'Partager le feu', sub: 'Accueillir les voyageurs perdus dans la neige.', p: 1, a: { H: 10 }, tags: ['refuge', 'accueil'], gives: 'Refuge, voyageurs qui restent' }),
  O({ id: 'conseil', j: 'hiver', path: 'H', title: 'Fonder un conseil', sub: 'Une grande salle, un feu au centre : on décide ensemble.', p: 1, a: { H: 8, B: 4 }, tags: ['conseil', 'accueil'], req: s => s.npcs >= 2, gives: 'Salle du conseil, nouveaux arrivants' }),
  // --- la mer
  O({ id: 'ponton', j: 'mer', path: 'M', title: 'Un ponton sur la mer', sub: 'Des pieux dans le sable, des planches, une barque amarrée.', p: 1, a: { M: 10 }, tags: ['ponton', 'barque'], req: s => !s.tags.ponton, gives: 'Ponton, barque' }),
  O({ id: 'chantier', j: 'mer', path: 'M', title: 'Un chantier naval', sub: 'Une cale, des membrures, un voilier qui prend forme.', p: 1, a: { M: 12 }, tags: ['ponton', 'chantier', 'voilier'], req: s => s.tags.ponton, gives: 'Chantier naval, voilier' }),
  O({ id: 'phare', j: 'mer', path: 'M', title: 'Allumer un phare', sub: 'Une tour sur le Rocher des Fous : les navires sauront qu’on vit ici.', p: 1, a: { M: 6, H: 6 }, tags: ['phare'], req: s => s.era >= 1, gives: 'Phare, navires marchands' }),
  O({ id: 'recif', j: 'mer', path: 'N', title: 'Protéger le récif', sub: 'Ne rien prendre au lagon : les poissons, les crabes et le corail reviendront.', p: 0, a: { N: 8, M: 4 }, tags: ['reserveMarine'], gives: 'Estran plus riche, poissons abondants' }),
  O({ id: 'salines', j: 'mer', path: 'B', title: 'Des salines', sub: 'Bassins d’argile au bord de l’eau : le soleil fait le sel.', p: 1, a: { B: 6, M: 4 }, tags: ['salines'], gives: 'Salines : du sel chaque jour' }),
  O({ id: 'bouteille', j: 'mer', path: 'H', title: 'Une bouteille à la mer', sub: 'Un message, une date, un dessin de la côte. Quelqu’un le trouvera.', p: 0, a: { H: 8, M: 2 }, tags: ['message'], gives: 'Des inconnus arrivent par la mer' }),
  O({ id: 'contemple', j: 'mer', path: 'N', title: 'Juste regarder', sub: 'S’asseoir dans le sable, écouter le ressac. Ne rien changer.', p: 0, a: { N: 6 }, tags: ['contemplation'], gives: 'Le moral remonte près de l’eau' }),
  // --- les îles
  O({ id: 'comptoir', j: 'ile', path: 'M', title: 'Fonder un comptoir', sub: 'Un entrepôt sur pilotis, des échanges d’île en île.', p: 1, a: { M: 8, H: 4 }, tags: ['comptoirIle'], gives: 'Comptoir aux îles, marchands' }),
  O({ id: 'sauvage', j: 'ile', path: 'N', title: 'Laisser l’île sauvage', sub: 'Pas une cabane, pas une trace. L’île reste aux crabes et aux oiseaux.', p: 0, a: { N: 10 }, tags: ['ileSauvage', 'reserveMarine'], gives: 'Îles plus riches, faune protégée' }),
  O({ id: 'guet', j: 'ile', path: 'B', title: 'Bâtir une tour de guet', sub: 'Voir venir les tempêtes et les navires.', p: 1, a: { B: 6, M: 4 }, tags: ['tourGuet'], gives: 'Tour de guet, alerte météo' }),
  O({ id: 'peuple', j: 'ile', path: 'H', title: 'Chercher le peuple des îles', sub: 'Des feux la nuit, sur l’île Verte. Il y a quelqu’un.', p: 1, a: { H: 10 }, tags: ['peupleIles'], gives: 'Rencontre avec les insulaires' }),
  O({ id: 'exode', j: 'ile', path: 'M', title: 'Partir au-delà de l’horizon', sub: 'Construire un navire capable de traverser l’océan. Un jour, partir.', p: 2, a: { M: 14 }, tags: ['exode', 'voilier'], req: s => s.era >= 2, gives: 'Un destin hors de la carte' }),
  // --- le sommet
  O({ id: 'silence', j: 'sommet', path: 'N', title: 'Le silence des cimes', sub: 'Un refuge de pierre sèche, là-haut. Y revenir quand le monde est trop bruyant.', p: 0, a: { N: 8 }, tags: ['refugeAltitude'], gives: 'Refuge d’altitude' }),
  O({ id: 'barrage', j: 'sommet', path: 'B', title: 'Dompter la montagne', sub: 'Un barrage sur la Claire : l’eau qui descend fera tourner les turbines.', p: 2, a: { B: 10 }, tags: ['barrage'], req: s => s.era >= 1, gives: 'Barrage hydroélectrique : électricité' }),
  O({ id: 'antenne', j: 'sommet', path: 'H', title: 'Une antenne sur le sommet', sub: 'Une voix qui porte au-delà des montagnes.', p: 1, a: { H: 8, B: 4 }, tags: ['antenne'], req: s => s.era >= 2, gives: 'Radio : d’autres communautés répondent' }),
  O({ id: 'mine', j: 'sommet', path: 'B', title: 'Ouvrir une mine', sub: 'Le minerai affleure sous la neige. Creuser.', p: 1, a: { B: 10, N: -6 }, tags: ['mine', 'fer'], gives: 'Mine : minerai de fer abondant' }),
  O({ id: 'etoiles', j: 'sommet', path: 'N', title: 'Un observatoire', sub: 'Compter les étoiles, prévoir les saisons, comprendre le ciel.', p: 1, a: { N: 4, H: 4 }, tags: ['observatoire'], req: s => s.era >= 1, gives: 'Prévisions météo exactes' }),
  // --- la rencontre
  O({ id: 'accueillir', j: 'rencontre', path: 'H', title: 'L’accueillir parmi nous', sub: 'Une place au feu, une part du repas. D’autres viendront.', p: 1, a: { H: 10 }, tags: ['accueil'], gives: 'D’autres arrivants' }),
  O({ id: 'ouvriers', j: 'rencontre', path: 'B', title: 'Lui confier un chantier', sub: 'Deux bras de plus : la cabane deviendra un village.', p: 1, a: { B: 8, H: 4 }, tags: ['ouvriers', 'hameau'], gives: 'Le village grandit plus vite' }),
  O({ id: 'equipage', j: 'rencontre', path: 'M', title: 'Partir avec son équipage', sub: 'Son bateau est à la côte. Apprendre la voile avec lui.', p: 1, a: { M: 8, H: 4 }, tags: ['equipage', 'voilier'], gives: 'Voilier, équipage' }),
  O({ id: 'solitude', j: 'rencontre', path: 'N', title: 'Lui demander de partir', sub: 'Ce territoire est à la forêt. Pas à une foule.', p: 0, a: { N: 10, H: -10 }, tags: ['solitude'], gives: 'Personne ne viendra plus' }),
  O({ id: 'commerce', j: 'rencontre', path: 'H', title: 'Commercer, sans s’attacher', sub: 'Échanger, puis chacun chez soi.', p: 1, a: { H: 6, B: 2 }, tags: ['commerce'], gives: 'Un marchand passe régulièrement' }),
];
// --- une année : le futur
export const FUTURES = {
  metropole: { name: 'La Métropole des Vallées', paths: 'B', sub: 'Tours de verre et de bois, tramway le long de la Claire, ateliers silencieux.', tags: ['metropole'] },
  flots: { name: 'La Cité des Flots', paths: 'M', sub: 'Plateformes flottantes au-dessus du lagon, fermes marines, hydroglisseurs.', tags: ['citeFlottante', 'hydroglisseur'] },
  arche: { name: 'L’Arche Verte', paths: 'N', sub: 'Éco-dômes, forêts replantées, énergie du soleil ; les bêtes sont revenues.', tags: ['ecodomes', 'solaire'] },
  federation: { name: 'La Fédération', paths: 'H', sub: 'Des villages reliés par la radio et les routes ; un conseil, un marché, des fêtes.', tags: ['federation', 'antenne'] },
  portmonde: { name: 'Port-Monde', paths: 'BM', sub: 'Un grand port, des grues, des docks : le territoire ouvert sur l’océan.', tags: ['port', 'bateauMoteur'] },
  canopee: { name: 'La Canopée', paths: 'BN', sub: 'Une ville dans les arbres : passerelles, tours végétales, éoliennes.', tags: ['canopee', 'eolienne'] },
  grandecite: { name: 'La Grande Cité', paths: 'BH', sub: 'Une vraie ville : rues, places, écoles, usines, lumières la nuit.', tags: ['grandeCite', 'quad'] },
  recifs: { name: 'Les Nomades des Récifs', paths: 'MN', sub: 'Vivre sur l’eau, de lagon en lagon ; le corail replanté.', tags: ['nomadesRecifs', 'hydroglisseur'] },
  comptoirs: { name: 'La Route des Comptoirs', paths: 'MH', sub: 'D’île en île, des comptoirs et des marins ; l’océan comme route.', tags: ['comptoirs', 'bateauMoteur'] },
  sanctuaire: { name: 'Le Sanctuaire', paths: 'NH', sub: 'Des communautés qui vivent avec la forêt, gardiennes des bêtes.', tags: ['sanctuaire', 'solaire'] },
  ermite: { name: 'Rester sauvage', paths: 'N', sub: 'Refuser le futur. Le feu, la cabane, les saisons — pour toujours.', tags: ['ermite'], wild: true },
  horizon: { name: 'Au-delà de l’horizon', paths: 'M', sub: 'Le grand navire est prêt. La carte s’arrête ici ; pas vous.', tags: ['horizon', 'bateauMoteur'] },
};
// les talents que donnent les affinités (effets continus, lus par le jeu)
export const TALENTS = [
  { k: 'B', at: 25, id: 'bucheron', name: 'Bûcheron', desc: 'La hache mord plus profond.' },
  { k: 'B', at: 50, id: 'architecte', name: 'Architecte', desc: 'Les constructions coûtent moins de matériaux.' },
  { k: 'M', at: 25, id: 'nageur', name: 'Nageur', desc: 'Nage plus rapide, moins de fatigue dans l’eau.' },
  { k: 'M', at: 50, id: 'marin', name: 'Marin', desc: 'Les bateaux vont plus vite ; la mer nourrit mieux.' },
  { k: 'N', at: 25, id: 'cueilleur', name: 'Cueilleur', desc: 'Les plantes repoussent deux fois plus vite.' },
  { k: 'N', at: 50, id: 'ami', name: 'Ami des bêtes', desc: 'Les animaux fuient moins ; les prédateurs hésitent.' },
  { k: 'H', at: 25, id: 'conteur', name: 'Conteur', desc: 'Les inconnus te font confiance plus vite.' },
  { k: 'H', at: 50, id: 'meneur', name: 'Meneur', desc: 'Les échanges te sont plus favorables.' },
];

// ce que rapportent les gestes du quotidien (clé de « milestone » ou action répétée)
const ACT = {
  build: { B: 1.5 }, fell: { B: 1.2, N: -0.4 }, craft: { B: 0.5 }, rondin: { B: 0.3 }, dig: { B: 0.2, N: 0.1 },
  fish: { M: 1.2 }, sea: { M: 0.6 }, shore: { M: 0.5 }, swimSea: { M: 0.25 }, sail: { M: 0.3 },
  pick: { N: 0.35 }, hunt: { N: 1 }, plant: { N: 0.8 }, explore: { N: 0.4 }, sleepOut: { N: 0.3 },
  talk: { H: 1 }, trade: { H: 1.5 }, coop: { H: 0.15 }, gift: { H: 2 },
};
const ITEM_PATH = {
  rondin: 'B', buche: 'B', planche: 'B', pierre: 'B', argile: 'B', fer: 'B', minerai: 'B', terre: 'B', gravier: 'B',
  poisson: 'M', crabe: 'M', coquillage: 'M', algues: 'M', sel: 'M', boisFlotte: 'M', coco: 'M',
  baies: 'N', champignon: 'N', amadou: 'N', fibres: 'N', viande: 'N', peau: 'N', mousse: 'N', ecorce: 'N', resine: 'N', herbe: 'N',
};

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export class Destiny {
  constructor(game) {
    this.g = game;
    this.reset();
    this.listeners = [];
  }
  reset() {
    this.aff = { B: 0, M: 0, N: 0, H: 0 };
    this.tags = {};               // tag → instant (temps de jeu, s) où il est apparu
    this.eraAt = [0, 0, 0, 0];    // instant d'entrée dans chaque époque
    this.spots = {};              // jalon → lieu où il a été atteint (les établissements s'y installent)
    this.done = {};               // jalon → { opt, opt2 (si destin mêlé), t }
    this.progress = 0; this.era = 0; this.future = null;
    this.home = null;             // centre du foyer (première maison)
    this.history = [];            // récit : { j, title, path, t }
    this.pending = [];            // jalons en attente (un seul « Time to choose » à la fois)
    this.npcs = 0;
    this.talents = {};
    this.dirty = true;
  }
  // ---------------------------------------------------------------- état lu par le reste du jeu
  has(tag) { return !!this.tags[tag]; }
  talent(id) { return !!this.talents[id]; }
  dominant() { return Object.entries(this.aff).sort((a, b) => b[1] - a[1])[0][0]; }
  view() { return { aff: this.aff, tags: this.tags, era: this.era, flags: this.g.flags || {}, npcs: this.npcs, done: this.done }; }
  on(fn) { this.listeners.push(fn); }
  emit(ev, data) { for (const f of this.listeners) f(ev, data); }

  // ---------------------------------------------------------------- les gestes nourrissent les affinités
  act(kind, n = 1) {
    const A = ACT[kind]; if (!A) return;
    for (const k in A) this.addAff(k, A[k] * n, true);
  }
  item(id, n = 1) { const k = ITEM_PATH[id]; if (k) this.addAff(k, 0.15 * n, true); }
  addAff(k, v, fromAct) {
    const g = this.g;
    if (fromAct && g.net && g.net.mode !== 'solo' && !g.net.hosting) { this.queue = (this.queue || 0) + 1; (this._q || (this._q = {}))[k] = ((this._q || {})[k] || 0) + v; return; }
    this.aff[k] = Math.max(-40, Math.min(200, this.aff[k] + v));
    this.dirty = true;
    this.checkTalents();
  }
  checkTalents() {
    for (const T of TALENTS) if (!this.talents[T.id] && this.aff[T.k] >= T.at) {
      this.talents[T.id] = 1;
      this.emit('talent', T);
    }
  }

  // ---------------------------------------------------------------- les moments de choix
  // un jalon est atteint (sur n'importe quel poste) ; l'hôte (ou le joueur seul) ouvre le « Time to choose »
  reach(j, at) {
    if (!JALONS[j] || this.done[j] || this.pending.includes(j)) return;
    const g = this.g;
    const p = at || (g.player && g.player.pos);
    if (g.net && g.net.mode !== 'solo' && !g.net.hosting) { g.net.emit(['dreach', j, p ? [Math.round(p.x), Math.round(p.z)] : null]); return; }
    if (p && !this.spots[j]) this.spots[j] = { x: Math.round(p.x), z: Math.round(p.z) };
    this.pending.push(j);
    this.dirty = true;
  }
  // options proposées pour un jalon : la meilleure variante par voie, ordonnées selon les affinités ;
  // pour l'année, les futurs qui correspondent le mieux à ce qui a été vécu
  optionsFor(j) {
    const s = this.view();
    if (j === 'an') return this.futureOptions();
    const byPath = {};
    for (const o of OPTIONS) {
      if (o.j !== j || (o.req && !o.req(s))) continue;
      const score = (this.aff[o.path] || 0) + (o.tags.some(t => !this.tags[t]) ? 4 : -10) + Object.values(o.a).reduce((a, b) => a + b, 0) * 0.1 + this.hash(o.id) * 3;
      if (!byPath[o.path] || byPath[o.path].score < score) byPath[o.path] = { o, score };
    }
    return Object.values(byPath).sort((a, b) => b.score - a.score).slice(0, 4).map(x => x.o.id);
  }
  hash(s) { let h = 2166136261; for (const c of s + (this.g.seed || 0)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return ((h >>> 0) % 1000) / 1000; }
  futureOptions() {
    const A = this.aff, list = [];
    for (const [id, F] of Object.entries(FUTURES)) {
      if (id === 'horizon' && !this.tags.exode) continue;
      if (id === 'ermite') continue;
      const ks = F.paths.split('');
      let score = ks.reduce((a, k) => a + A[k], 0) / ks.length - (ks.length === 1 ? 0 : 4);
      if (ks.length === 2) score -= Math.abs(A[ks[0]] - A[ks[1]]) * 0.35;      // un futur mêlé demande deux voies équilibrées
      for (const t of F.tags) if (this.tags[t]) score += 3;
      if (id === 'horizon') score += 30;
      list.push({ id: 'F_' + id, score });
    }
    list.sort((a, b) => b.score - a.score);
    const out = list.slice(0, 3).map(x => x.id);
    out.push('F_ermite');                                         // on peut toujours refuser le futur
    return out;
  }
  option(id) {
    if (id && id.startsWith('F_')) {
      const k = id.slice(2), F = FUTURES[k];
      return F && { id, j: 'an', path: F.paths[0], paths: F.paths, title: F.name, sub: F.sub, p: F.wild ? 0 : 3, a: Object.fromEntries(F.paths.split('').map(c => [c, 10])), tags: F.tags, future: k, gives: F.wild ? 'Le monde reste tel qu’il est' : 'Le futur : ' + F.name };
    }
    return OPTIONS.find(o => o.id === id);
  }
  // l'hôte tranche : même choix → effet plein ; choix différents → destin mêlé (les deux, à 60 %)
  resolve(j, votes) {
    const ids = [...new Set(votes.filter(Boolean))];
    if (!ids.length) return null;
    const mixed = ids.length > 1;
    const res = { j, opts: ids.slice(0, 2), mixed };
    for (const id of res.opts) this.apply(id, mixed ? 0.6 : 1);
    this.done[j] = { opt: res.opts[0], opt2: mixed ? res.opts[1] : null, t: Math.round(this.g.time || 0) };
    this.history.push({ j, title: res.opts.map(id => this.option(id).title).join(' + '), path: res.opts.map(id => this.option(id).path).join(''), mixed });
    this.pending = this.pending.filter(x => x !== j);
    this.updateEra();
    this.dirty = true;
    return res;
  }
  apply(id, k) {
    const o = this.option(id); if (!o) return;
    for (const p in o.a) this.addAff(p, o.a[p] * k);
    const now = Math.round(this.g.time || 1);
    for (const t of o.tags) if (!this.tags[t]) this.tags[t] = now;
    this.progress += o.p * k;
    if (o.future) this.future = o.future;
    if (o.tags.includes('signal') || o.tags.includes('accueil') || o.tags.includes('refuge') || o.tags.includes('peupleIles') || o.tags.includes('equipage') || o.tags.includes('commerce') || o.tags.includes('message')) this.emit('people', o);
    this.emit('applied', o);
  }
  updateEra() {
    let e = 0; for (let i = 0; i < ERA_AT.length; i++) if (this.progress >= ERA_AT[i] - 1e-6) e = i;
    if (this.future === 'ermite') e = Math.min(e, 1);
    if (this.future && this.future !== 'ermite') e = 3;
    if (e > this.era) {
      const from = this.era; this.era = e;
      // le futur n'a pas été choisi : il se dessine de lui-même à partir des affinités
      const now = Math.round(this.g.time || 1);
      for (let k = from + 1; k <= e; k++) this.eraAt[k] = now;
      if (e === 3 && !this.future) { this.future = this.futureOptions()[0].slice(2); for (const t of FUTURES[this.future].tags) if (!this.tags[t]) this.tags[t] = now; }
      this.emit('era', { from, to: e });
    }
  }
  futureName() { return this.future ? FUTURES[this.future].name : null; }
  // ---------------------------------------------------------------- récit (narrateur, écrans de choix)
  story() {
    const P = PATHS, top = Object.entries(this.aff).sort((a, b) => b[1] - a[1]);
    return {
      era: ERAS[this.era], future: this.futureName(),
      lean: top[0][1] > 5 ? P[top[0][0]].name : null,
      history: this.history.map(h => h.title),
    };
  }
  // ---------------------------------------------------------------- sauvegarde et réseau
  save() {
    return { aff: this.aff, tags: this.tags, done: this.done, progress: this.progress, era: this.era, eraAt: this.eraAt, future: this.future, home: this.home, spots: this.spots, history: this.history, pending: this.pending, talents: this.talents, npcs: this.npcs };
  }
  load(S) {
    this.reset();
    if (!S) return;
    Object.assign(this.aff, S.aff || {});
    this.tags = S.tags || {}; this.done = S.done || {}; this.progress = S.progress || 0; this.era = S.era || 0;
    this.future = S.future || null; this.home = S.home || null; this.history = S.history || []; this.pending = (S.pending || []).filter(j => !this.done[j]);
    this.talents = S.talents || {}; this.npcs = S.npcs || 0;
    this.eraAt = S.eraAt || [0, 0, 0, 0]; this.spots = S.spots || {};
    this.emit('loaded');
  }
  // l'invité envoie ses gains d'affinité par paquets ; l'hôte diffuse l'état complet quand il change
  netTick(dt) {
    const g = this.g; if (!g.net || g.net.mode === 'solo') return;
    this._nt = (this._nt || 0) - dt;
    if (this._nt > 0) return;
    this._nt = 2;
    if (!g.net.hosting) { if (this._q) { g.net.emit(['daff', this._q]); this._q = null; } return; }
    if (this.dirty) { this.dirty = false; g.net.emit(['dstate', this.save()]); }
  }
  onNet(e) {
    const [t] = e;
    if (t === 'daff') { if (this.g.net.hosting) for (const k in e[1]) this.addAff(k, e[1][k]); return true; }
    if (t === 'dstate') { if (!this.g.net.hosting) { const era0 = this.era, fut0 = this.future, t0 = { ...this.tags }; this.load(e[1]); this.emit('synced', { era0, fut0, tags0: t0 }); } return true; }
    if (t === 'dreach') { if (this.g.net.hosting) this.reach(e[1], e[2] ? { x: e[2][0], z: e[2][1] } : null); return true; }
    return false;
  }
}
