// WILDERNESS — sauvegarde en ligne, privée à chaque joueur (capacité « db » de claude.ai).
// Le stockage local reste la copie de travail (synchrone, immédiate) ; le nuage en garde un double
// qui survit au vidage du navigateur et suit le joueur d'un appareil à l'autre.
// Hors de claude.ai (ou déconnecté), tout se replie silencieusement sur le stockage local.

const timeout = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r(null), ms))]);
const MIN_GAP = 45000;          // au plus une écriture toutes les 45 s, sauf écriture forcée (fermeture, mise en veille)
const MAX_LEN = 900000;         // garde-fou de taille d'un document

export const Cloud = {
  db: null, uid: null, docs: {}, ready: null, state: 'off',
  lastWrite: {}, busy: {}, pending: {}, timer: {}, known: {}, locked: {},
  init() {
    if (this.ready) return this.ready;
    this.ready = (async () => {
      try {
        const C = window.claude;
        if (!C || typeof C.use !== 'function') return false;
        this.state = 'connecting';
        const [user, db] = await Promise.all([timeout(C.use('user'), 20000), timeout(C.use('db'), 20000)]);
        if (!user || !db) { this.state = 'off'; return false; }
        const id = await timeout(user.id(), 10000);
        if (!id) { this.state = 'off'; return false; }
        this.db = db; this.uid = String(id);
        for (const k of ['save', 'guest']) { const r = await this.read(k); if (r) this.docs[k] = r; }
        this.state = 'on';
        return true;
      } catch (e) { this.state = 'off'; return false; }
    })();
    return this.ready;
  },
  // Lecture d'un document. « known » n'est vrai que si le serveur a répondu (un délai dépassé ne prouve pas l'absence).
  async read(k) {
    try {
      const snap = await timeout(this.db.collection('data/users/' + this.uid).doc(k).get(), 10000);
      if (!snap || (snap.metadata && snap.metadata.fromCache && !snap.exists)) return null;
      this.known[k] = true;
      if (snap.exists) { const d = snap.data(); if (d && typeof d.json === 'string') return { at: +d.at || 0, json: d.json }; }
      return false;
    } catch (e) { return null; }
  },
  // Copie dans le stockage local la sauvegarde en ligne si elle est plus récente. Renvoie true si quelque chose a changé.
  adopt(key, localKey) {
    const d = this.docs[key]; if (!d) return false;
    let localAt = 0;
    try { const l = JSON.parse(localStorage.getItem(localKey)); localAt = (l && +l.at) || 0; } catch (e) { }
    if (d.at <= localAt) return false;
    try { localStorage.setItem(localKey, d.json); return true; } catch (e) { return false; }
  },
  // Lecture directe (quand le stockage local est indisponible)
  get(key) { return this.docs[key] ? this.docs[key].json : null; },
  write(key, json, at, force) {
    if (this.state !== 'on' || !json || json.length > MAX_LEN) return;
    this.docs[key] = { at, json };
    const gap = Date.now() - (this.lastWrite[key] || 0);
    if (force || gap >= MIN_GAP) { clearTimeout(this.timer[key]); this.timer[key] = null; this.flush(key); }
    else if (!this.timer[key]) this.timer[key] = setTimeout(() => { this.timer[key] = null; this.flush(key); }, MIN_GAP - gap);
  },
  async flush(key) {
    if (this.busy[key]) { this.pending[key] = true; return; }
    const d = this.docs[key]; if (!d || this.locked[key]) return;
    this.busy[key] = true; this.pending[key] = false; this.lastWrite[key] = Date.now();
    if (!this.known[key]) {
      // la lecture du départ n'a pas abouti : relire avant d'écrire, pour ne jamais écraser une partie
      // enregistrée depuis un autre appareil qu'on n'aurait pas pu proposer au menu
      const r = await this.read(key);
      if (r === null) { this.busy[key] = false; return; }
      if (r) { this.locked[key] = true; this.busy[key] = false; if (this.onLocked) this.onLocked(key); return; }
    }
    const cur = this.docs[key];   // la version la plus récente (une sauvegarde a pu arriver pendant la relecture)
    try { await timeout(this.db.collection('data/users/' + this.uid).doc(key).set({ at: cur.at, json: cur.json }), 15000); } catch (e) { }
    this.busy[key] = false;
    if (this.pending[key]) this.flush(key);
  },
};
