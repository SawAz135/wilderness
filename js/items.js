// WILDERNESS — objets, recettes, sac (poids), modèles 3D des objets
import * as THREE from 'three';
import * as G from './geo.js';
import { barkTexture, woodEndTexture } from './tex.js';

export const ITEMS = {
  branche:    { name: 'Branche', w: 0.6, fuel: 20, desc: 'Bois mort ramassé au sol. Combustible rapide, matériau de base.' },
  pierre:     { name: 'Pierre', w: 0.8, desc: 'Galet dur. Sert de percuteur et à bâtir un foyer.' },
  silex:      { name: 'Silex', w: 0.3, desc: 'Se taille en éclats tranchants.' },
  fibres:     { name: 'Fibres d’ortie', w: 0.1, desc: 'Tiges d’ortie rouies. Se tressent en cordelette.' },
  cordelette: { name: 'Cordelette', w: 0.1, desc: 'Trois brins tressés. Ligature et outils.' },
  amadou:     { name: 'Amadou', w: 0.05, desc: 'Chair sèche de l’amadouvier. Prend la braise.' },
  baies:      { name: 'Myrtilles', w: 0.05, food: 45, drink: 2, desc: 'Une poignée de baies. Peu nourrissant.' },
  champignon: { name: 'Cèpe cru', w: 0.15, food: 25, sick: 0.12, cook: 'cepe', desc: 'Mieux vaut le cuire.' },
  cepe:       { name: 'Cèpe grillé', w: 0.12, food: 80, desc: 'Grillé sur la braise.' },
  poisson:    { name: 'Truite crue', w: 0.4, food: 90, sick: 0.35, cook: 'truite', spoil: 86400, desc: 'Se gâte en un jour. À cuire.' },
  truite:     { name: 'Truite grillée', w: 0.3, food: 320, spoil: 2 * 86400, desc: 'Chair rose, peau croustillante.' },
  rondin:     { name: 'Rondin', w: 11, desc: 'Section de tronc de 2,4 m. Lourd.' },
  buche:      { name: 'Bûche', w: 2.6, fuel: 95, desc: 'Bois fendu. Brûle longtemps.' },
  hache:      { name: 'Hache de pierre', w: 1.4, tool: 'hache', dur: 140, desc: 'Abattre, ébrancher, tronçonner, fendre.' },
  couteau:    { name: 'Couteau de silex', w: 0.3, tool: 'couteau', dur: 90, desc: 'Tailler, couper, préparer.' },
  archet:     { name: 'Archet à feu', w: 0.6, tool: 'archet', dur: 8, desc: 'Archet, fuseau et planchette. Avec de l’amadou, donne une braise.' },
  epieu:      { name: 'Épieu', w: 1.1, tool: 'epieu', dur: 40, desc: 'Pointe de silex. Se lance sur le gibier (sang, traque), frappe de près, pêche en eau peu profonde.' },
  torche:     { name: 'Torche', w: 0.7, tool: 'torche', burn: 90, desc: 'S’allume à un feu. Éclaire environ 1 h 30.' },
  pelle:      { name: 'Pelle en omoplate', w: 1.2, tool: 'pelle', dur: 160, desc: 'Omoplate de cerf emmanchée. Creuse vite et large dans la terre, le sable, la glaise. Impuissante sur la roche.' },
  pic:        { name: 'Pic en bois de cerf', w: 1.0, tool: 'pic', dur: 120, desc: 'Andouiller emmanché, comme dans les minières de silex de la préhistoire. Entame la roche et le sol gelé.' },
  ail:        { name: 'Ail des ours', w: 0.04, food: 30, drink: 1, desc: 'Feuilles tendres au goût d’ail, cueillies au printemps dans les sous-bois frais.' },
  morille:    { name: 'Morille crue', w: 0.05, food: 20, sick: 0.45, cook: 'morilleG', desc: 'Toxique crue ! À cuire absolument.' },
  morilleG:   { name: 'Morilles grillées', w: 0.04, food: 150, spoil: 2 * 86400, desc: 'Le meilleur champignon du printemps, une fois bien cuit.' },
  // ---- chasse et dépeçage
  viande:     { name: 'Viande crue', w: 0.5, food: 150, sick: 0.3, cook: 'viandeG', spoil: 1.5 * 86400, desc: 'Se gâte vite. À griller, ou à sécher sur une claie.' },
  viandeG:    { name: 'Viande grillée', w: 0.4, food: 430, spoil: 3 * 86400, desc: 'Grasse et chaude. Se garde trois jours.' },
  viandeS:    { name: 'Viande séchée', w: 0.18, food: 380, spoil: 45 * 86400, desc: 'Lanières séchées et fumées. Se gardent tout l’hiver.' },
  lievre:     { name: 'Lièvre', w: 2.6, spoil: 2 * 86400, desc: 'À dépecer au couteau : viande et fourrure.' },
  peauL:      { name: 'Peau de lièvre', w: 0.2, spoil: 4 * 86400, desc: 'Fourrure fine. À sécher près d’un feu avant qu’elle ne pourrisse.' },
  peauC:      { name: 'Peau de cerf', w: 2.8, spoil: 4 * 86400, desc: 'Peau fraîche et lourde. À gratter et fumer près d’un feu.' },
  cuir:       { name: 'Cuir fumé', w: 0.9, desc: 'Peau grattée, fumée, assouplie. Ne pourrit plus.' },
  fourrure:   { name: 'Fourrure', w: 0.25, desc: 'Peaux séchées et assouplies, poil compris. Chaudes.' },
  argile:     { name: 'Argile', w: 0.6, desc: 'Glaise grise des berges. Se façonne humide et durcit au feu.' },
  potCru:     { name: 'Pot cru', w: 1.0, desc: 'Monté au colombin, encore mou. Il faut le cuire près d’un feu.' },
  pot:        { name: 'Pot de terre cuite', w: 0.8, desc: 'Remplis-le à la rivière, fais bouillir l’eau au feu, arrose le potager.' },
  potEau:     { name: 'Pot d’eau', w: 2.3, cook: 'potBouilli', drink: 40, risk: 0.2, ret: 'pot', desc: 'Eau de rivière. Mieux vaut la faire bouillir.' },
  potBouilli: { name: 'Eau bouillie', w: 2.3, drink: 45, ret: 'pot', desc: 'Sûre à boire. Encore tiède.' },
  corde:      { name: 'Corde', w: 1.2, desc: 'Quatre cordelettes commises en une corde solide. Permet d’escalader les parois trop raides.' },
  raquettes:  { name: 'Raquettes', w: 1.4, desc: 'Cadres de branches ployées, laçage de tendon. On les chausse d’office dans la neige profonde.' },
  peauLoup:   { name: 'Peau de loup', w: 1.6, spoil: 4 * 86400, desc: 'Épaisse fourrure grise. À gratter et sécher près d’un feu.' },
  peauOurs:   { name: 'Peau d’ours', w: 9, spoil: 5 * 86400, desc: 'Énorme et lourde. De quoi tailler plusieurs fourrures.' },
  tendon:     { name: 'Tendons', w: 0.05, desc: 'Fil de tendon séché. Plus solide que l’ortie.' },
  os:         { name: 'Os', w: 0.3, desc: 'Os long de cerf. Se taille en poinçon.' },
  boisCerf:   { name: 'Bois de cerf', w: 0.9, desc: 'Ramure tombée ou prélevée. Dure et légère.' },
  poincon:    { name: 'Poinçon d’os', w: 0.05, tool: 'poincon', dur: 60, desc: 'Perce le cuir pour coudre au tendon.' },
  pansement:  { name: 'Pansement', w: 0.05, heal: 1, desc: 'Fibres d’ortie et mousse. Arrête un saignement.' },
  // ---- vêtements (isolation en °C ressentis, imperméabilité)
  mocassins:  { name: 'Mocassins', w: 0.5, wear: { slot: 'pieds', ins: 2.5, wp: 0.15 }, desc: 'Cuir cousu au tendon. Les pieds au sec et au chaud.' },
  jambieres:  { name: 'Jambières de cuir', w: 0.9, wear: { slot: 'jambes', ins: 3, wp: 0.25 }, desc: 'Contre la rosée, les ronces et le froid.' },
  veste:      { name: 'Veste de cuir', w: 1.6, wear: { slot: 'corps', ins: 5, wp: 0.35 }, desc: 'Coupe-vent. Le cuir fumé boit peu la pluie.' },
  pelisse:    { name: 'Pelisse d’ours', w: 3.4, wear: { slot: 'corps', ins: 9, wp: 0.3 }, desc: 'Une peau d’ours entière, cousue en manteau. Lourde, mais rien ne passe : ni le vent, ni le froid de janvier.' },
  cape:       { name: 'Cape de fourrure', w: 1.2, wear: { slot: 'dos', ins: 6, wp: 0.2 }, desc: 'Poil tourné vers l’intérieur. Chaude même humide.' },
  bonnet:     { name: 'Bonnet de fourrure', w: 0.2, wear: { slot: 'tete', ins: 2, wp: 0.1 }, desc: 'La tête perd beaucoup de chaleur.' },
  gants:      { name: 'Gants de cuir', w: 0.25, wear: { slot: 'mains', ins: 1.5, wp: 0.2 }, desc: 'Cinq doigts cousus au tendon. Les mains restent agiles et ne gèlent plus sur les outils.' },
  // ---- tout se récolte : sol, plantes, arbres, cendres
  terre:      { name: 'Terre', w: 1.2, desc: 'Une motte de terre brune. Pétrie avec de l’herbe, elle fait un torchis ; elle nourrit aussi le potager.' },
  sable:      { name: 'Sable', w: 1.1, desc: 'Sable de grève. Dégraisse l’argile des pots et sert de couche filtrante.' },
  gravier:    { name: 'Gravier', w: 1.3, desc: 'Graviers roulés par la rivière. Couche du fond d’un filtre à eau.' },
  tourbe:     { name: 'Tourbe', w: 0.9, fuel: 70, desc: 'Brique de tourbe découpée au marais. Brûle lentement, avec une fumée âcre.' },
  neige:      { name: 'Neige', w: 0.5, drink: 5, chill: 1, desc: 'Une boule de neige tassée. Fondue dans un pot près du feu, elle donne une eau pure ; croquée, elle glace.' },
  herbe:      { name: 'Herbe sèche', w: 0.08, fuel: 3, desc: 'Une brassée d’herbe. Litière, torchis, nid pour recueillir la braise.' },
  mousse:     { name: 'Mousse', w: 0.06, desc: 'Mousse spongieuse des sous-bois et des tourbières. Boit le sang : de quoi panser. Isole une litière.' },
  ecorce:     { name: 'Écorce de bouleau', w: 0.05, fuel: 6, desc: 'Brûle même humide : l’allume-feu idéal. Se roule en torche, se plie en cône de filtre.' },
  resine:     { name: 'Résine', w: 0.05, desc: 'Poix collante des résineux. Colle une tête de hache, imbibe une torche.' },
  charbon:    { name: 'Charbon de bois', w: 0.15, fuel: 40, desc: 'Reste d’un feu éteint. Brûle chaud et sans flamme ; retient les impuretés de l’eau.' },
  torchis:    { name: 'Torchis', w: 2.0, desc: 'Terre et herbe pétries. Colmate les murs et le toit d’un abri : le vent et le froid ne passent plus.' },
  litiere:    { name: 'Litière', w: 0.6, desc: 'Herbe sèche et mousse. Étalée sur un lit, elle garde la chaleur et rend le sommeil réparateur.' },
  // ---- littoral et îles
  coquillage: { name: 'Coquillage', w: 0.05, desc: 'Coque épaisse et tranchante une fois brisée. Deux font une lame de couteau.' },
  boisFlotte: { name: 'Bois flotté', w: 1.4, fuel: 55, desc: 'Branche blanchie et polie par la mer. Sèche, elle brûle bien malgré le sel.' },
  algues:     { name: 'Algues', w: 0.3, food: 35, drink: -2, desc: 'Laisse de mer comestible, salée. Enfouie, elle nourrit la terre du potager.' },
  coco:       { name: 'Noix de coco', w: 1.0, food: 330, drink: 22, desc: 'Fendue contre une pierre : du lait frais et une chair grasse.' },
  crabe:      { name: 'Crabe', w: 0.4, food: 110, sick: 0.25, cook: 'crabeC', spoil: 86400, desc: 'Attrapé sur l’estran. À griller.' },
  crabeC:     { name: 'Crabe grillé', w: 0.3, food: 240, spoil: 2 * 86400, desc: 'Chair douce sous la carapace rougie.' },
  potMer:     { name: 'Pot d’eau de mer', w: 2.3, ret: 'pot', desc: 'Imbuvable. Mise à bouillir à sec près d’un feu, elle laisse du sel.' },
  sel:        { name: 'Sel', w: 0.1, desc: 'Cristaux de sel de mer. Frotté sur la viande, il la garde des semaines.' },
  // ---- âge industriel : ce que produit le hameau, ce qu'on forge et ce qui conduit le courant
  planche:    { name: 'Planche', w: 1.6, fuel: 30, desc: 'Planche de résineux sciée droit : établis, coffres, banc de scie, pales d’éolienne.' },
  fer:        { name: 'Barre de fer', w: 1.3, desc: 'Fer battu à la forge. Têtes d’outils, pylônes, châssis.' },
  minerai:    { name: 'Minerai de fer', w: 1.6, desc: 'Roche lourde tachée de rouille, arrachée à une veine. Fondue au charbon à la forge, elle donne du fer.' },
  verre:      { name: 'Plaque de verre', w: 0.9, desc: 'Verre soufflé puis étalé. Lanternes, panneaux solaires.' },
  fil:        { name: 'Fil électrique', w: 0.35, desc: 'Fil étiré à la filière de la forge, gainé de caoutchouc. Relie générateurs, lampes et machines.' },
  filtre:     { name: 'Filtre à eau', w: 0.7, tool: 'filtre', passive: true, dur: 40, desc: 'Cône d’écorce garni de gravier, de sable et de charbon. Rend l’eau des marais et des rivières bien plus sûre, tant qu’il est dans le sac.' },
};
export const WEAR_SLOTS = ['tete', 'corps', 'dos', 'mains', 'jambes', 'pieds'];
export const SLOT_NAMES = { tete: 'Tête', corps: 'Corps', dos: 'Épaules', mains: 'Mains', jambes: 'Jambes', pieds: 'Pieds' };
export const CAPACITY = 24, MAX_LOAD = 38;

export const RECIPES = [
  { id: 'cordelette', out: 'cordelette', n: 1, need: { fibres: 3 }, time: 5, anim: 'twist' },
  { id: 'hache', out: 'hache', n: 1, need: { branche: 1, pierre: 1, cordelette: 1 }, time: 9, anim: 'craft' },
  { id: 'couteau', out: 'couteau', n: 1, need: { silex: 1, branche: 1, cordelette: 1 }, tools: ['pierre'], time: 8, anim: 'knap' },
  { id: 'archet', out: 'archet', n: 1, need: { branche: 2, cordelette: 1 }, tools: ['couteau'], time: 8, anim: 'craft' },
  { id: 'epieu', out: 'epieu', n: 1, need: { branche: 1, silex: 1, cordelette: 1 }, tools: ['couteau'], time: 8, anim: 'craft' },
  { id: 'torche', out: 'torche', n: 1, need: { branche: 1, fibres: 2, amadou: 1 }, time: 4, anim: 'twist' },
  { id: 'buches', out: 'buche', n: 4, need: { rondin: 1 }, tools: ['hache'], time: 7, anim: 'split' },
  { id: 'depecer', out: 'viande', n: 1, extra: { peauL: 1 }, need: { lievre: 1 }, tools: ['couteau'], time: 10, anim: 'craft' },
  { id: 'fourrure', out: 'fourrure', n: 1, need: { peauL: 2 }, tools: ['couteau'], near: 'fire', time: 14, anim: 'craft' },
  { id: 'fourrureLoup', out: 'fourrure', n: 2, need: { peauLoup: 1 }, tools: ['couteau'], near: 'fire', time: 16, anim: 'craft' },
  { id: 'fourrureOurs', out: 'fourrure', n: 5, need: { peauOurs: 1 }, tools: ['couteau'], near: 'fire', time: 34, anim: 'craft' },
  { id: 'corde', out: 'corde', n: 1, need: { cordelette: 4 }, time: 18, anim: 'craft' },
  { id: 'raquettes', out: 'raquettes', n: 1, need: { branche: 4, tendon: 2, cordelette: 2 }, tools: ['couteau'], time: 22, anim: 'craft' },
  { id: 'pot', out: 'potCru', n: 1, need: { argile: 3 }, time: 14, anim: 'craft' },
  { id: 'cuirePot', out: 'pot', n: 1, need: { potCru: 1 }, near: 'fire', time: 30, anim: 'craft' },
  { id: 'cuir', out: 'cuir', n: 2, need: { peauC: 1 }, tools: ['couteau'], near: 'fire', time: 24, anim: 'craft' },
  { id: 'poincon', out: 'poincon', n: 1, need: { os: 1 }, tools: ['pierre', 'couteau'], time: 9, anim: 'knap' },
  { id: 'pansement', out: 'pansement', n: 2, need: { fibres: 3 }, time: 5, anim: 'twist' },
  { id: 'mocassins', out: 'mocassins', n: 1, need: { cuir: 1, tendon: 1 }, tools: ['poincon'], time: 16, anim: 'craft' },
  { id: 'jambieres', out: 'jambieres', n: 1, need: { cuir: 2, tendon: 1 }, tools: ['poincon'], time: 18, anim: 'craft' },
  { id: 'veste', out: 'veste', n: 1, need: { cuir: 3, tendon: 2 }, tools: ['poincon'], time: 26, anim: 'craft' },
  { id: 'pelisse', out: 'pelisse', n: 1, need: { peauOurs: 1, tendon: 3 }, tools: ['couteau', 'poincon'], near: 'fire', time: 40, anim: 'craft' },
  { id: 'cape', out: 'cape', n: 1, need: { fourrure: 3, tendon: 1 }, tools: ['poincon'], time: 20, anim: 'craft' },
  { id: 'bonnet', out: 'bonnet', n: 1, need: { fourrure: 1, tendon: 1 }, tools: ['poincon'], time: 10, anim: 'craft' },
  { id: 'gants', out: 'gants', n: 1, need: { cuir: 1, tendon: 1 }, tools: ['poincon', 'couteau'], time: 14, anim: 'craft' },
  { id: 'torchis', out: 'torchis', n: 1, need: { terre: 2, herbe: 2 }, time: 8, anim: 'craft' },
  { id: 'litiere', out: 'litiere', n: 1, need: { herbe: 3, mousse: 2 }, time: 6, anim: 'twist' },
  { id: 'filtre', out: 'filtre', n: 1, need: { ecorce: 2, sable: 1, gravier: 1, charbon: 1, cordelette: 1 }, tools: ['couteau'], time: 12, anim: 'craft' },
  { id: 'pansementMousse', out: 'pansement', n: 2, need: { mousse: 2, fibres: 1 }, time: 4, anim: 'twist' },
  { id: 'torcheResine', out: 'torche', n: 1, need: { branche: 1, ecorce: 1, resine: 1 }, time: 4, anim: 'twist' },
  { id: 'hacheResine', out: 'hache', n: 1, need: { branche: 1, pierre: 1, resine: 1, fibres: 1 }, near: 'fire', time: 10, anim: 'craft' },
  { id: 'fondreNeige', out: 'potBouilli', n: 1, need: { neige: 3, pot: 1 }, near: 'fire', time: 15, anim: 'craft' },
  { id: 'couteauCoquillage', out: 'couteau', n: 1, need: { coquillage: 2, branche: 1, cordelette: 1 }, tools: ['pierre'], time: 8, anim: 'knap' },
  { id: 'sel', out: 'sel', n: 1, extra: { pot: 1 }, need: { potMer: 1 }, near: 'fire', time: 30, anim: 'craft' },
  { id: 'saler', out: 'viandeS', n: 2, need: { viande: 2, sel: 1 }, time: 10, anim: 'craft' },
  { id: 'potSable', out: 'potCru', n: 1, need: { argile: 2, sable: 1 }, time: 14, anim: 'craft' },
  { id: 'pelle', out: 'pelle', n: 1, need: { os: 1, branche: 1, cordelette: 1 }, tools: ['couteau'], time: 10, anim: 'craft' },
  { id: 'pic', out: 'pic', n: 1, need: { boisCerf: 1, branche: 1, cordelette: 2 }, tools: ['couteau'], time: 12, anim: 'craft' },
  // ---- âge industriel (il faut une forge au hameau)
  { id: 'fil', out: 'fil', n: 3, need: { fer: 1 }, req: 'forge', time: 12, anim: 'twist' },
  { id: 'verre', out: 'verre', n: 1, need: { sable: 3, charbon: 2 }, req: 'forge', near: 'fire', time: 24, anim: 'craft' },
  { id: 'planchesMain', out: 'planche', n: 2, need: { rondin: 1 }, tools: ['hache'], time: 26, anim: 'split' },
  { id: 'hacheFer', out: 'hache', n: 1, upgrade: 'hache', need: { fer: 2 }, tools: ['hache'], req: 'forge', time: 16, anim: 'craft' },
  { id: 'couteauFer', out: 'couteau', n: 1, upgrade: 'couteau', need: { fer: 1 }, tools: ['couteau'], req: 'forge', time: 12, anim: 'knap' },
  { id: 'piocheFer', out: 'pic', n: 1, upgrade: 'pic', need: { fer: 2 }, tools: ['pic'], req: 'forge', time: 16, anim: 'craft' },
  { id: 'fondre', out: 'fer', n: 1, need: { minerai: 2, charbon: 3 }, req: 'forge', near: 'fire', time: 30, anim: 'craft' },
];

export class Inventory {
  constructor() { this.slots = []; this.onChange = null; }
  count(id) { let n = 0; for (const s of this.slots) if (s.id === id) n += s.n; return n; }
  weight() { let w = 0; for (const s of this.slots) w += ITEMS[s.id].w * s.n; return w; }
  canCarry(id, n = 1) { return this.weight() + ITEMS[id].w * n <= MAX_LOAD; }
  add(id, n = 1, t = 0) {
    const it = ITEMS[id];
    if (it.tool) { for (let i = 0; i < n; i++) this.slots.push({ id, n: 1, dur: it.dur, t }); }
    else {
      const s = this.slots.find(s => s.id === id && (!it.spoil || Math.abs(s.t - t) < 3600));
      if (s) s.n += n; else this.slots.push({ id, n, t });
    }
    this.onChange && this.onChange();
  }
  remove(id, n = 1) {
    for (let i = this.slots.length - 1; i >= 0 && n > 0; i--) {
      const s = this.slots[i]; if (s.id !== id) continue;
      const k = Math.min(n, s.n); s.n -= k; n -= k;
      if (s.n <= 0) this.slots.splice(i, 1);
    }
    this.onChange && this.onChange();
    return n === 0;
  }
  removeSlot(s) { const i = this.slots.indexOf(s); if (i >= 0) this.slots.splice(i, 1); this.onChange && this.onChange(); }
  has(need) { for (const k in need) if (this.count(k) < need[k]) return false; return true; }
  tool(kind) { return this.slots.find(s => ITEMS[s.id].tool === kind); }
  // denrées périssables
  spoil(time) {
    let lost = 0;
    for (let i = this.slots.length - 1; i >= 0; i--) {
      const s = this.slots[i], sp = ITEMS[s.id].spoil;
      if (sp && time - s.t > sp) { lost += s.n; this.slots.splice(i, 1); }
    }
    if (lost) this.onChange && this.onChange();
    return lost;
  }
  toJSON() { return this.slots.map(s => ({ ...s })); }
  load(a) { this.slots = (a || []).filter(s => ITEMS[s.id]); this.onChange && this.onChange(); }
}

// ---------------------------------------------------------------- modèles
let _mats = null;
// Bois de manche : frêne / noisetier écorcé, fil du bois, noeuds, patine sombre là où la main serre
function woodGrainTexture() {
  const W = 64, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#6f5236'); g.addColorStop(0.35, '#9b7a55'); g.addColorStop(1, '#a8875f');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  let sd = 9; const R = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 70; i++) {
    let px = R() * W; x.strokeStyle = `rgba(${60 + R() * 40},${40 + R() * 25},${20 + R() * 15},${0.18 + R() * 0.25})`; x.lineWidth = 0.6 + R() * 1.4;
    x.beginPath(); x.moveTo(px, 0); for (let y = 0; y <= H; y += 16) { px += (R() - 0.5) * 2.2; x.lineTo(px, y); } x.stroke();
  }
  for (let i = 0; i < 3; i++) {
    const kx = R() * W, ky = 140 + R() * (H - 200);
    const k = x.createRadialGradient(kx, ky, 0, kx, ky, 7); k.addColorStop(0, 'rgba(50,30,15,.85)'); k.addColorStop(1, 'rgba(50,30,15,0)');
    x.fillStyle = k; x.beginPath(); x.ellipse(kx, ky, 4, 9, 0, 0, 7); x.fill();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t;
}
// Manche légèrement cintré, plus épais sous la tête
function haft(len, r0, r1, bend, mat) {
  const geo = new THREE.CylinderGeometry(r1, r0, len, 9, 12);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const t = p.getY(i) / len + 0.5; p.setX(i, p.getX(i) + Math.sin(t * Math.PI) * bend); }
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, mat);
}
// Ligature d'ortie enroulée en spirale (et croisée sur la tête)
function lashing(r, h, turns, mat, cross) {
  const pts = [];
  for (let i = 0; i <= turns * 16; i++) { const a = i / 16 * Math.PI * 2, y = (i / (turns * 16) - 0.5) * h; pts.push(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r)); }
  const g = new THREE.Group();
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), turns * 16, 0.0045, 5, false), mat));
  if (cross) for (const sgn of [-1, 1]) {
    const c = [new THREE.Vector3(-cross, -h * 0.4, sgn * r * 1.1), new THREE.Vector3(0, 0, sgn * r * 1.5), new THREE.Vector3(cross, h * 0.4, sgn * r * 1.1)];
    g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(c), 8, 0.004, 5, false), mat));
  }
  return g;
}
function mats() {
  if (_mats) return _mats;
  const bark = barkTexture('pine'); bark.repeat.set(1, 1);
  _mats = {
    wood: new THREE.MeshLambertMaterial({ map: woodGrainTexture() }),
    bark: new THREE.MeshLambertMaterial({ map: bark, color: 0xbbaa99 }),
    end: new THREE.MeshLambertMaterial({ map: woodEndTexture() }),
    split: new THREE.MeshLambertMaterial({ color: 0xc9a06c }),
    stone: new THREE.MeshLambertMaterial({ vertexColors: true, color: 0xa39d92 }),
    axeStone: new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x6f6b64, roughness: 0.55, metalness: 0.0 }),
    flint: new THREE.MeshStandardMaterial({ color: 0x2a2826, roughness: 0.25, metalness: 0.05 }),
    cord: new THREE.MeshLambertMaterial({ color: 0x8b7a55 }),
    fibre: new THREE.MeshLambertMaterial({ color: 0x6f7d3a }),
    berry: new THREE.MeshStandardMaterial({ color: 0x28214d, roughness: 0.35 }),
    fish: new THREE.MeshStandardMaterial({ color: 0x8a9386, roughness: 0.35, metalness: 0.2 }),
    fishC: new THREE.MeshLambertMaterial({ color: 0x8a5a2e }),
    cap: new THREE.MeshLambertMaterial({ color: 0x7a4a22 }),
    stem: new THREE.MeshLambertMaterial({ color: 0xe6dcc0 }),
    amadou: new THREE.MeshLambertMaterial({ color: 0x8a6e52 }),
    tar: new THREE.MeshLambertMaterial({ color: 0x2b2017 }),
    meat: new THREE.MeshStandardMaterial({ color: 0x8e2a22, roughness: 0.45 }),
    fat: new THREE.MeshStandardMaterial({ color: 0xe8d6c4, roughness: 0.6 }),
    meatG: new THREE.MeshStandardMaterial({ color: 0x5a2c16, roughness: 0.55 }),
    meatS: new THREE.MeshStandardMaterial({ color: 0x3a1c12, roughness: 0.8 }),
    fur: new THREE.MeshStandardMaterial({ color: 0x8a7a64, roughness: 1 }),
    furD: new THREE.MeshStandardMaterial({ color: 0x6a5a48, roughness: 1 }),
    rope: new THREE.MeshStandardMaterial({ color: 0x9a8560, roughness: 1 }),
    clay: new THREE.MeshStandardMaterial({ color: 0x8a7a6a, roughness: 0.6, side: THREE.DoubleSide }),
    terra: new THREE.MeshStandardMaterial({ color: 0xa4583a, roughness: 0.85, side: THREE.DoubleSide }),
    water: new THREE.MeshStandardMaterial({ color: 0x3a5560, roughness: 0.1, metalness: 0.1 }),
    wolfFur: new THREE.MeshStandardMaterial({ color: 0x77706a, roughness: 1, side: THREE.DoubleSide }),
    bearFur: new THREE.MeshStandardMaterial({ color: 0x4e3524, roughness: 1, side: THREE.DoubleSide }),
    hide: new THREE.MeshStandardMaterial({ color: 0x8a5d3c, roughness: 0.9, side: THREE.DoubleSide }),
    hideIn: new THREE.MeshStandardMaterial({ color: 0xd9b9a0, roughness: 0.8, side: THREE.DoubleSide }),
    leather: new THREE.MeshStandardMaterial({ color: 0x9c6b3e, roughness: 0.75, side: THREE.DoubleSide }),
    bone: new THREE.MeshStandardMaterial({ color: 0xe6dcc6, roughness: 0.6 }),
    sinew: new THREE.MeshStandardMaterial({ color: 0xcfb58a, roughness: 0.5 }),
    linen: new THREE.MeshLambertMaterial({ color: 0xb7b08e }),
    soil: new THREE.MeshStandardMaterial({ color: 0x4a3626, roughness: 1 }),
    soilD: new THREE.MeshStandardMaterial({ color: 0x33251a, roughness: 1 }),
    sand: new THREE.MeshStandardMaterial({ color: 0xcdb98e, roughness: 1 }),
    gravel: new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x8d877c, roughness: 0.8 }),
    peat: new THREE.MeshStandardMaterial({ color: 0x2e2418, roughness: 0.95 }),
    snow: new THREE.MeshStandardMaterial({ color: 0xf2f5f8, roughness: 0.55, emissive: 0x0b0d12 }),
    grass: new THREE.MeshStandardMaterial({ color: 0x9c9a52, roughness: 0.9, side: THREE.DoubleSide }),
    moss: new THREE.MeshStandardMaterial({ color: 0x4f6a2a, roughness: 1 }),
    birch: new THREE.MeshStandardMaterial({ color: 0xeee8dc, roughness: 0.7, side: THREE.DoubleSide }),
    birchIn: new THREE.MeshStandardMaterial({ color: 0xc9935a, roughness: 0.8, side: THREE.DoubleSide }),
    resin: new THREE.MeshStandardMaterial({ color: 0xc98a1a, roughness: 0.15, metalness: 0.05, transparent: true, opacity: 0.88, emissive: 0x2a1400 }),
    coal: new THREE.MeshStandardMaterial({ color: 0x18171a, roughness: 0.45, metalness: 0.2 }),
    vc: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }),
    vcD: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, side: THREE.DoubleSide }),
    crabC: new THREE.MeshStandardMaterial({ color: 0xc8401e, roughness: 0.5 }),
    salt: new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.3 }),
    iron: new THREE.MeshStandardMaterial({ color: 0x4d4b48, roughness: 0.5, metalness: 0.85 }),
    ironEdge: new THREE.MeshStandardMaterial({ color: 0x6d6a66, roughness: 0.35, metalness: 0.9 }),
    pane: new THREE.MeshStandardMaterial({ color: 0xc8e0d8, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.45, side: THREE.DoubleSide }),
    copper: new THREE.MeshStandardMaterial({ color: 0xc27a42, roughness: 0.3, metalness: 0.95 }),
    sheath: new THREE.MeshStandardMaterial({ color: 0x1b1b1d, roughness: 0.75 }),
  };
  return _mats;
}
function cyl(r0, r1, h, seg, mat) { const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, h, seg), mat); return m; }

export function itemModel(id) {
  const M = mats(), g = new THREE.Group();
  const add = (m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m; };
  switch (id) {
    case 'hache': {
      add(haft(0.62, 0.019, 0.024, 0.018, M.wood), 0, 0.31, 0);
      // tête : éclat de pierre taillé en coin, tranchant vers l'avant (+x)
      const head = new THREE.Mesh(G.pebble(12).scale(11.1, 11.1, 11.1), M.axeStone); head.scale.set(0.115, 0.06, 0.042);
      add(head, 0.065, 0.56, 0, 0, 0, -0.18);
      const edge = new THREE.Mesh(G.pebble(31).scale(11.1, 11.1, 11.1), M.axeStone); edge.scale.set(0.05, 0.05, 0.018);
      add(edge, 0.135, 0.55, 0, 0, 0, -0.3);
      const L = lashing(0.027, 0.075, 7, M.cord, 0.05); L.position.set(0.0, 0.555, 0); g.add(L);
      const L2 = lashing(0.022, 0.03, 3, M.cord); L2.position.set(0, 0.47, 0); g.add(L2);
      break;
    }
    case 'couteau': {
      add(cyl(0.017, 0.015, 0.11, 7, M.wood), 0, 0.055, 0);
      for (let i = 0; i < 3; i++) add(new THREE.Mesh(new THREE.TorusGeometry(0.019, 0.006, 5, 10), M.cord), 0, 0.03 + i * 0.03, 0, Math.PI / 2, 0, 0);
      const bl = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.14, 4), M.flint); bl.scale.set(1, 1, 0.3);
      add(bl, 0, 0.18, 0);
      break;
    }
    case 'epieu': {
      add(cyl(0.02, 0.016, 1.8, 7, M.wood), 0, 0.9, 0);
      const pt = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.16, 4), M.flint); pt.scale.set(1, 1, 0.35);
      add(pt, 0, 1.86, 0);
      for (let i = 0; i < 3; i++) add(new THREE.Mesh(new THREE.TorusGeometry(0.021, 0.006, 5, 10), M.cord), 0, 1.77 + i * 0.018, 0, Math.PI / 2, 0, 0);
      break;
    }
    case 'torche': {
      add(cyl(0.02, 0.017, 0.55, 7, M.wood), 0, 0.27, 0);
      add(cyl(0.045, 0.035, 0.14, 8, M.tar), 0, 0.55, 0);
      break;
    }
    case 'archet': {
      const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-0.32, 0, 0), new THREE.Vector3(0, 0.09, 0), new THREE.Vector3(0.32, 0, 0));
      add(new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.012, 5), M.wood));
      add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(-0.32, 0, 0), new THREE.Vector3(0.32, 0, 0)), 1, 0.003, 4), M.cord));
      break;
    }
    case 'branche': add(new THREE.Mesh(G.stick(), new THREE.MeshLambertMaterial({ vertexColors: true }))); break;
    case 'pierre': add(new THREE.Mesh(G.pebble(5).scale(1.4, 1.4, 1.4), M.stone)); break;
    case 'silex': { const m = new THREE.Mesh(G.pebble(9).scale(1.1, 1.1, 1.1), M.flint); add(m); break; }
    case 'fibres': for (let i = 0; i < 7; i++) add(cyl(0.004, 0.003, 0.42, 3, M.fibre), (i - 3) * 0.01, 0.0, 0, 0, 0, Math.PI / 2 + (i - 3) * 0.04); break;
    case 'cordelette': for (let i = 0; i < 3; i++) add(new THREE.Mesh(new THREE.TorusGeometry(0.05 - i * 0.004, 0.006, 5, 18), M.cord), 0, i * 0.012, 0, Math.PI / 2, 0, 0); break;
    case 'amadou': add(new THREE.Mesh(G.bracket(), M.amadou)); break;
    case 'baies': for (let i = 0; i < 9; i++) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), M.berry); add(b, Math.cos(i * 2.4) * 0.025 * Math.sqrt(i), (i % 3) * 0.008, Math.sin(i * 2.4) * 0.025 * Math.sqrt(i)); } break;
    case 'champignon': case 'cepe': {
      add(cyl(0.015, 0.012, 0.07, 8, M.stem), 0, 0.035, 0);
      const c = new THREE.Mesh(new THREE.SphereGeometry(0.045, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), id === 'cepe' ? M.fishC : M.cap); c.scale.y = 0.65; add(c, 0, 0.065, 0);
      break;
    }
    case 'poisson': case 'truite': {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), id === 'truite' ? M.fishC : M.fish); b.scale.set(3.2, 1, 0.6); add(b);
      const t = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.07, 4), id === 'truite' ? M.fishC : M.fish); t.scale.set(1, 1, 0.2); add(t, -0.19, 0, 0, 0, 0, Math.PI / 2);
      break;
    }
    case 'rondin': {
      add(new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.14, 2.4, 10), [M.bark, M.end, M.end]), 0, 0, 0, 0, 0, Math.PI / 2);
      break;
    }
    case 'buche': {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.45, 8, 1, false, 0, Math.PI), [M.bark, M.end, M.end]);
      add(c, 0, 0, 0, 0, 0, Math.PI / 2);
      const f = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.15), M.split); add(f, 0, 0, 0, Math.PI / 2, 0, 0);
      break;
    }
    case 'viande': case 'viandeG': {
      const m = id === 'viande' ? M.meat : M.meatG;
      const b = new THREE.Mesh(G.pebble(17).scale(1.6, 0.7, 1.1), m); add(b);
      if (id === 'viande') { const f = new THREE.Mesh(G.pebble(18).scale(1.5, 0.35, 0.35), M.fat); add(f, 0.01, 0.025, 0.06); }
      break;
    }
    case 'viandeS': for (let i = 0; i < 4; i++) { const st = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.012, 0.035), M.meatS); add(st, 0, i * 0.012, (i - 1.5) * 0.04, 0, (i - 1.5) * 0.12, (i % 2) * 0.1); } break;
    case 'lievre': {
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), M.fur); b.scale.set(0.8, 0.75, 1.7); add(b);
      const h = new THREE.Mesh(new THREE.SphereGeometry(0.065, 10, 8), M.fur); h.scale.set(0.9, 0.85, 1.3); add(h, 0, 0.02, -0.25);
      for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), M.furD); e.scale.set(0.5, 0.35, 2.8); add(e, sx * 0.025, 0.04, -0.12, 0.1, 0, 0); }
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), M.furD); l.scale.set(0.6, 0.5, 2.4); add(l, 0, -0.05, 0.25);
      break;
    }
    case 'peauL': case 'fourrure': case 'peauC': case 'cuir': case 'peauLoup': case 'peauOurs': {
      const big = id === 'peauC' || id === 'peauLoup' || id === 'peauOurs', sz = id === 'peauOurs' ? 0.8 : big ? 0.55 : id === 'cuir' ? 0.3 : 0.18;
      const geo = new THREE.CircleGeometry(sz, 14); const p = geo.attributes.position;
      for (let i = 1; i < p.count; i++) { const a = Math.atan2(p.getY(i), p.getX(i)); const k = 1 + 0.18 * Math.sin(a * 4 + 1) + 0.1 * Math.sin(a * 7); p.setX(i, p.getX(i) * k * 1.25); p.setY(i, p.getY(i) * k); p.setZ(i, Math.sin(a * 3) * sz * 0.06); }
      geo.computeVertexNormals();
      const mat = id === 'cuir' ? M.leather : id === 'peauC' ? M.hide : id === 'peauLoup' ? M.wolfFur : id === 'peauOurs' ? M.bearFur : M.fur;
      add(new THREE.Mesh(geo, mat), 0, 0, 0, -Math.PI / 2, 0, 0);
      if (id !== 'cuir' && id !== 'fourrure') add(new THREE.Mesh(geo, M.hideIn), 0, -0.004, 0, Math.PI / 2, 0, 0);
      if (id === 'cuir') { const f = new THREE.Mesh(geo, M.leather); f.scale.set(0.9, 0.5, 1); add(f, 0, 0.02, -0.05, -Math.PI / 2 + 0.3, 0, 0); }
      break;
    }
    case 'corde': { const t = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.022, 6, 22), M.rope); add(t, 0, 0, 0, Math.PI / 2, 0, 0); const t2 = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.02, 6, 22), M.rope); add(t2, 0, 0.03, 0, Math.PI / 2 - 0.2, 0, 0.3); break; }
    case 'raquettes': for (const sx of [-1, 1]) {
      const fr = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.012, 5, 18), M.wood); fr.scale.set(0.65, 1.4, 1); add(fr, sx * 0.1, 0, 0, Math.PI / 2, 0, 0);
      for (let i = -2; i <= 2; i++) { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.15, 3), M.sinew); add(l, sx * 0.1, 0.005, i * 0.05, 0, 0, Math.PI / 2); }
    } break;
    case 'argile': { const m = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), M.clay); m.scale.set(1.2, 0.6, 1); add(m); break; }
    case 'potCru': case 'pot': case 'potEau': case 'potBouilli': case 'potMer': {
      // pot tourné au colombin : profil de révolution, col évasé
      const pr = [[0.0, 0], [0.07, 0.0], [0.1, 0.04], [0.115, 0.1], [0.1, 0.16], [0.075, 0.2], [0.085, 0.23], [0.08, 0.235]].map(([r, y]) => new THREE.Vector2(r, y));
      const m = new THREE.Mesh(new THREE.LatheGeometry(pr, 18), id === 'potCru' ? M.clay : M.terra); add(m, 0, -0.11, 0);
      if (id === 'potEau' || id === 'potBouilli' || id === 'potMer') { const w = new THREE.Mesh(new THREE.CircleGeometry(0.074, 16), M.water); add(w, 0, 0.105, 0, -Math.PI / 2, 0, 0); }
      break;
    }
    case 'tendon': for (let i = 0; i < 6; i++) add(cyl(0.003, 0.002, 0.32, 3, M.sinew), (i - 2.5) * 0.007, 0, 0, 0, 0, Math.PI / 2 + (i - 2.5) * 0.05); break;
    case 'os': {
      add(cyl(0.016, 0.014, 0.26, 7, M.bone), 0, 0, 0, 0, 0, Math.PI / 2);
      for (const sx of [-1, 1]) for (const dz of [-1, 1]) { const k = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 6), M.bone); add(k, sx * 0.13, 0, dz * 0.014); }
      break;
    }
    case 'boisCerf': {
      const seg = (len, r, x, y, z, rz) => add(cyl(r, r * 0.6, len, 6, M.bone), x, y, z, 0, 0, rz);
      seg(0.5, 0.025, 0, 0.25, 0, 0.15); seg(0.18, 0.015, 0.06, 0.12, 0, -0.9); seg(0.16, 0.013, -0.02, 0.32, 0, 0.9); seg(0.14, 0.012, 0.05, 0.42, 0, -0.7);
      break;
    }
    case 'poincon': { const c = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.16, 6), M.bone); add(c, 0, 0.08, 0); add(cyl(0.014, 0.012, 0.05, 6, M.bone), 0, -0.01, 0); break; }
    case 'pansement': { add(cyl(0.035, 0.035, 0.07, 12, M.linen), 0, 0, 0, 0, 0, Math.PI / 2); add(new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.12), M.linen), 0, -0.02, 0.06, -1.2, 0, 0); break; }
    case 'mocassins': for (const sx of [-1, 1]) {
      const f = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8), M.leather); f.scale.set(0.85, 0.6, 2.0); add(f, sx * 0.07, 0, 0);
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.08, 10, 1, true), M.leather); add(c, sx * 0.07, 0.05, 0.05);
    } break;
    case 'jambieres': for (const sx of [-1, 1]) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.45, 10, 1, true), M.leather); add(c, sx * 0.08, 0, 0); } break;
    case 'veste': {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.42, 12, 1, true), M.leather); add(b);
      for (const sx of [-1, 1]) { const a = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.36, 8, 1, true), M.leather); add(a, sx * 0.23, 0.02, 0, 0, 0, sx * 0.35); }
      const f = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.02, 6, 12), M.fur); add(f, 0, 0.21, 0, Math.PI / 2, 0, 0);
      break;
    }
    case 'pelisse': {
      // manteau ample, poil dehors, col épais et manches larges
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.26, 0.5, 14, 3, true), M.bearFur); add(b);
      const i2 = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.25, 0.48, 14, 1, true), M.hideIn); add(i2);
      for (const sx of [-1, 1]) { const a = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.065, 0.38, 9, 1, true), M.bearFur); add(a, sx * 0.27, 0.02, 0, 0, 0, sx * 0.38); }
      const col = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.045, 8, 16), M.bearFur); add(col, 0, 0.25, 0, Math.PI / 2, 0, 0);
      for (let i = 0; i < 3; i++) add(cyl(0.012, 0.012, 0.03, 6, M.bone), 0, 0.12 - i * 0.12, 0.2, Math.PI / 2, 0, 0);
      break;
    }
    case 'cape': {
      const geo = new THREE.CylinderGeometry(0.12, 0.32, 0.5, 14, 4, true, -Math.PI * 0.75, Math.PI * 1.5);
      add(new THREE.Mesh(geo, M.fur)); const i2 = new THREE.Mesh(geo, M.hideIn); i2.scale.setScalar(0.97); add(i2);
      break;
    }
    case 'bonnet': { const c = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), M.fur); add(c); add(new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.02, 6, 14), M.furD), 0, 0.005, 0, Math.PI / 2, 0, 0); break; }
    case 'gants': {
      // paire de gants : paume, quatre doigts serrés, pouce, revers
      for (const sx of [-1, 1]) {
        const p = new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), M.leather); p.scale.set(0.9, 0.35, 1.0); add(p, sx * 0.065, 0, 0);
        for (let i = 0; i < 4; i++) { const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.009, 0.05, 3, 8), M.leather); add(f, sx * 0.065 + (i - 1.5) * 0.019, 0, -0.07 - (i === 1 || i === 2 ? 0.006 : 0), Math.PI / 2, 0, 0); }
        const t = new THREE.Mesh(new THREE.CapsuleGeometry(0.01, 0.035, 3, 8), M.leather); add(t, sx * 0.065 - sx * 0.045, 0, -0.02, Math.PI / 2, 0, sx * 0.7);
        const c = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.046, 0.04, 12, 1, true), M.leather); add(c, sx * 0.065, 0, 0.05, Math.PI / 2, 0, 0);
      }
      break;
    }
    case 'terre': case 'tourbe': {
      // motte : bloc irrégulier, racines qui dépassent
      const m = new THREE.Mesh(G.pebble(id === 'tourbe' ? 41 : 23).scale(1.5, id === 'tourbe' ? 0.9 : 1.1, 1.3), id === 'tourbe' ? M.peat : M.soil); add(m);
      if (id === 'tourbe') m.scale.set(1.25, 0.8, 0.9);
      for (let i = 0; i < 4; i++) add(cyl(0.0025, 0.0012, 0.06, 3, id === 'tourbe' ? M.moss : M.fibre), Math.cos(i * 1.7) * 0.03, -0.02 + i * 0.012, Math.sin(i * 1.7) * 0.03, 0.4 + i, i, 1.2);
      break;
    }
    case 'sable': { const m = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.06, 14, 2), M.sand); add(m, 0, 0.0, 0); const b = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 6, 0, 6.29, 0, 1.2), M.sand); b.scale.y = 0.45; add(b, 0, -0.02, 0); break; }
    case 'gravier': for (let i = 0; i < 9; i++) { const p = new THREE.Mesh(G.pebble(60 + i).scale(0.5, 0.5, 0.5), M.gravel); p.scale.multiplyScalar(0.8 + 0.4 * ((i * 7) % 5) / 4); add(p, Math.cos(i * 2.4) * 0.022 * Math.sqrt(i), (i % 3) * 0.009, Math.sin(i * 2.4) * 0.022 * Math.sqrt(i), i, i * 2, 0); } break;
    case 'neige': { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.06, 2), M.snow); m.scale.set(1, 0.9, 1.05); add(m); break; }
    case 'herbe': case 'litiere': {
      // brassée de tiges sèches, liée au milieu ; la litière y mêle de la mousse
      for (let i = 0; i < 16; i++) add(cyl(0.0035, 0.0012, 0.3, 3, M.grass), (i % 4 - 1.5) * 0.008, 0, (Math.floor(i / 4) - 1.5) * 0.008, Math.sin(i * 1.3) * 0.18, 0, Math.PI / 2 + Math.cos(i * 2.1) * 0.15);
      add(new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.004, 4, 10), M.cord), 0, 0, 0, 0, Math.PI / 2, 0);
      if (id === 'litiere') for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(G.pebble(70 + i).scale(0.9, 0.5, 0.9), M.moss); add(m, (i - 1) * 0.06, 0.025, 0.01); }
      break;
    }
    case 'mousse': { for (let i = 0; i < 5; i++) { const m = new THREE.Mesh(G.pebble(80 + i).scale(0.9, 0.55, 0.9), M.moss); add(m, Math.cos(i * 1.26) * 0.025 * (i ? 1 : 0), 0.005 * (i % 2), Math.sin(i * 1.26) * 0.025 * (i ? 1 : 0)); } add(new THREE.Mesh(G.pebble(88).scale(1.4, 0.4, 1.4), M.soilD), 0, -0.02, 0); break; }
    case 'ecorce': {
      // bande d'écorce enroulée : blanche dehors, cannelle dedans
      const geo = new THREE.CylinderGeometry(0.03, 0.032, 0.16, 14, 1, true, 0, Math.PI * 1.6);
      add(new THREE.Mesh(geo, M.birch), 0, 0, 0, 0, 0, Math.PI / 2);
      const gi = new THREE.CylinderGeometry(0.028, 0.03, 0.158, 14, 1, true, 0, Math.PI * 1.6); add(new THREE.Mesh(gi, M.birchIn), 0, 0, 0, 0, 0, Math.PI / 2);
      for (let i = 0; i < 5; i++) add(new THREE.Mesh(new THREE.BoxGeometry(0.003, 0.002, 0.012), M.tar), -0.06 + i * 0.03, 0.031, (i % 2) * 0.006);
      break;
    }
    case 'resine': { const m = new THREE.Mesh(G.pebble(91).scale(0.75, 0.65, 0.75), M.resin); add(m); const d = new THREE.Mesh(new THREE.SphereGeometry(0.012, 8, 6), M.resin); d.scale.y = 1.6; add(d, 0.02, -0.025, 0.01); break; }
    case 'charbon': for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.05), M.coal); add(m, (i % 2 - 0.5) * 0.045, Math.floor(i / 2) * 0.025, (i % 3 - 1) * 0.02, i * 0.4, i * 1.1, i * 0.7); } break;
    case 'torchis': {
      const m = new THREE.Mesh(G.pebble(95).scale(1.7, 1.2, 1.7), M.soil); add(m);
      for (let i = 0; i < 10; i++) add(cyl(0.002, 0.001, 0.09, 3, M.grass), Math.cos(i * 2.2) * 0.04, Math.sin(i * 1.4) * 0.02, Math.sin(i * 2.2) * 0.04, i, i * 0.7, Math.PI / 2);
      break;
    }
    case 'coquillage': add(new THREE.Mesh(G.shell(), M.vc)).scale.setScalar(1.3); break;
    case 'boisFlotte': add(new THREE.Mesh(G.driftwood(), M.vc)).scale.setScalar(0.5); break;
    case 'algues': add(new THREE.Mesh(G.seaweed(), M.vcD)); break;
    case 'coco': add(new THREE.Mesh(G.coconut(), M.vc), 0, -0.1, 0); break;
    case 'crabe': add(new THREE.Mesh(G.crab(), M.vc)).scale.setScalar(1.4); break;
    case 'crabeC': { const m = add(new THREE.Mesh(G.crab(), M.vc)); m.scale.setScalar(1.4); m.material = M.crabC; break; }
    case 'planche': { const b = add(new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.022, 0.12), M.wood), 0, 0.011, 0); b.castShadow = true; add(new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.022, 0.12), M.wood), 0.02, 0.034, 0.01, 0, 0.06, 0); break; }
    case 'pelle': {
      add(haft(0.95, 0.018, 0.022, 0.016, M.wood), 0, 0.47, 0);
      // omoplate : lame plate triangulaire, bord épaissi, col qui s'emmanche
      const bl = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 8), M.bone); bl.scale.set(0.95, 1.25, 0.12); add(bl, 0, 1.06, 0);
      const sp = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.2, 0.03), M.bone); add(sp, 0.02, 1.06, 0.01, 0, 0, 0.08);
      const L = lashing(0.024, 0.07, 6, M.cord, 0.04); L.position.set(0, 0.93, 0); g.add(L);
      break;
    }
    case 'pic': {
      add(haft(0.72, 0.019, 0.023, 0.017, M.wood), 0, 0.36, 0);
      // andouiller : merrain court fixé en travers, pointe recourbée vers l'avant
      const seg = (len, r, x, y, z, rz) => add(cyl(r, r * 0.55, len, 7, M.bone), x, y, z, 0, 0, rz);
      seg(0.2, 0.026, 0.07, 0.7, 0, -1.35); seg(0.12, 0.018, 0.19, 0.66, 0, -1.9); seg(0.08, 0.026, -0.05, 0.72, 0, 1.3);
      const L = lashing(0.027, 0.07, 7, M.cord, 0.05); L.position.set(0, 0.69, 0); g.add(L);
      break;
    }
    case 'minerai': {
      const m = new THREE.Mesh(G.pebble(17).scale(1.6, 1.3, 1.5), M.stone); add(m);
      for (let i = 0; i < 5; i++) { const r = new THREE.Mesh(G.pebble(30 + i).scale(0.55, 0.4, 0.5), M.terra); add(r, Math.cos(i * 2.3) * 0.03, 0.02 + (i % 2) * 0.012, Math.sin(i * 2.3) * 0.03); }
      break;
    }
    case 'ail': for (let i = 0; i < 4; i++) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 6), M.fibre); l.scale.set(0.35, 0.05, 1.6); add(l, (i - 1.5) * 0.018, i * 0.005, 0, 0, (i - 1.5) * 0.25, 0); } break;
    case 'morille': case 'morilleG': {
      add(cyl(0.013, 0.012, 0.04, 8, M.stem), 0, 0.02, 0);
      const c = new THREE.Mesh(new THREE.ConeGeometry(0.024, 0.07, 10, 4), id === 'morilleG' ? M.meatG : M.amadou); add(c, 0, 0.075, 0);
      break;
    }
    case 'fer': for (let i = 0; i < 3; i++) { add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.034, 0.034), i % 2 ? M.ironEdge : M.iron), (i - 1) * 0.008, 0.017 + (i === 2 ? 0.034 : 0), (i === 2 ? 0 : (i - 0.5) * 0.04), 0, i === 2 ? 0.12 : 0, 0); } break;
    case 'verre': { add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.006, 0.22), M.pane), 0, 0.004, 0); for (const z of [-0.11, 0.11]) add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.008, 0.004), M.pane), 0, 0.004, z); break; }
    case 'fil': { for (let i = 0; i < 4; i++) add(new THREE.Mesh(new THREE.TorusGeometry(0.065 - i * 0.002, 0.009, 6, 20), M.sheath), 0, 0.01 + i * 0.016, 0, Math.PI / 2, 0, i * 0.4); add(new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.08, 6), M.copper), 0.07, 0.06, 0, 0, 0, 0.9); break; }
    case 'sel': for (let i = 0; i < 6; i++) add(new THREE.Mesh(new THREE.OctahedronGeometry(0.018, 0), M.salt), Math.cos(i * 2.4) * 0.02 * Math.sqrt(i), (i % 2) * 0.012, Math.sin(i * 2.4) * 0.02 * Math.sqrt(i), i, i * 0.7, 0); break;
    case 'filtre': {
      // cône d'écorce : strates visibles de gravier, sable, charbon
      const c = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.17, 16, 1, true), M.birch); add(c, 0, 0, 0, Math.PI, 0, 0);
      const ci = new THREE.Mesh(new THREE.ConeGeometry(0.066, 0.165, 16, 1, true), M.birchIn); add(ci, 0, 0, 0, Math.PI, 0, 0);
      add(new THREE.Mesh(new THREE.CircleGeometry(0.064, 14), M.gravel), 0, 0.08, 0, -Math.PI / 2, 0, 0);
      add(new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.004, 4, 16), M.cord), 0, 0.075, 0, Math.PI / 2, 0, 0);
      break;
    }
    default: add(new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), M.wood));
  }
  return g;
}

// Vignettes 3D des objets, rendues une fois au démarrage
export function renderIcons(renderer) {
  const S = 128, out = {};
  const rt = new THREE.WebGLRenderTarget(S, S, { samples: 4 });
  rt.texture.colorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xfff4e0, 0x404858, 1.6));
  const d = new THREE.DirectionalLight(0xffffff, 2.4); d.position.set(1, 2, 1.5); scene.add(d);
  const cam = new THREE.PerspectiveCamera(30, 1, 0.01, 20);
  const buf = new Uint8Array(S * S * 4);
  const cv = document.createElement('canvas'); cv.width = cv.height = S;
  const ctx = cv.getContext('2d'), img = ctx.createImageData(S, S);
  const prevClear = renderer.getClearAlpha(), prevCol = renderer.getClearColor(new THREE.Color());
  renderer.setClearColor(0x000000, 0);
  const tm = renderer.toneMapping; renderer.toneMapping = THREE.ACESFilmicToneMapping;
  for (const id of Object.keys(ITEMS)) {
    const m = itemModel(id);
    const pivot = new THREE.Group(); pivot.add(m); scene.add(pivot);
    const box = new THREE.Box3().setFromObject(m), c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
    m.position.sub(c);
    pivot.rotation.set(0.5, -0.7, 0.25);
    const r = Math.max(sz.x, sz.y, sz.z) * 0.62;
    cam.position.set(0, 0, r / Math.tan(15 * Math.PI / 180) * 1.05); cam.lookAt(0, 0, 0);
    renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam);
    renderer.readRenderTargetPixels(rt, 0, 0, S, S, buf);
    for (let y = 0; y < S; y++) img.data.set(buf.subarray((S - 1 - y) * S * 4, (S - y) * S * 4), y * S * 4);
    ctx.clearRect(0, 0, S, S); ctx.putImageData(img, 0, 0);
    out[id] = cv.toDataURL('image/png');
    scene.remove(pivot);
  }
  renderer.setRenderTarget(null);
  renderer.setClearColor(prevCol, prevClear); renderer.toneMapping = tm;
  rt.dispose();
  return out;
}
