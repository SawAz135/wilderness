// WILDERNESS — jeu à deux. Sur claude.ai : capacité « room » (salle nommée par le code de partie, état partagé
// uniquement par la présence : position, gestes, journal d'évènements numérotés, envoi du monde par morceaux).
// Ailleurs : repli PeerJS (WebRTC direct entre les deux appareils). Même protocole dans les deux cas.
const enc = new TextEncoder();
const size = (o) => enc.encode(JSON.stringify(o)).length;
const ascii = (s) => s.replace(/[\u0080-￿]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
export const CODE_ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function newCode() { let s = ''; for (let i = 0; i < 4; i++) s += CODE_ABC[Math.floor(Math.random() * CODE_ABC.length)]; return s; }

class RoomTransport {
  constructor(ns) { this.ns = ns; this.r = null; this.me = null; this.onPeer = null; this.onLeave = null; }
  async open(name) {
    this.r = await this.ns.join(name);
    this.r.onPeers((ch) => {
      for (const p of ch.peers) if (p.isMe && p.sameTab) this.me = p.peer;
      for (const p of [...ch.joined, ...ch.updated]) if (!(p.isMe && p.sameTab) && p.kind === 'viewer') this.onPeer && this.onPeer(p.peer, p.presence, p.guest);
      for (const p of ch.left) if (!(p.isMe && p.sameTab)) this.onLeave && this.onLeave(p.peer);
    }, (e) => { this.dead = e.code; });
    return true;
  }
  send(state) { if (this.r) this.r.presence(state).catch(() => {}); }
  connected() { return this.r ? this.r.connected() : false; }
  close() { if (this.r) this.r.leave().catch(() => {}); this.r = null; }
}

class PeerTransport {
  constructor() { this.peer = null; this.conns = new Map(); this.me = null; this.onPeer = null; this.onLeave = null; }
  async lib() {
    if (window.Peer) return true;
    await new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
    return !!window.Peer;
  }
  async open(name, hosting) {
    await this.lib();
    const id = 'wilderness-' + name;
    return new Promise((res, rej) => {
      const P = hosting ? new window.Peer(id) : new window.Peer();
      this.peer = P;
      const to = setTimeout(() => rej(new Error('délai dépassé')), 15000);
      P.on('open', (myId) => {
        this.me = myId;
        if (hosting) { clearTimeout(to); res(true); }
        else {
          const c = P.connect(id, { reliable: true });
          c.on('open', () => { clearTimeout(to); this.wire(c); res(true); });
          c.on('error', (e) => { clearTimeout(to); rej(e); });
        }
      });
      P.on('connection', (c) => c.on('open', () => this.wire(c)));
      P.on('error', (e) => { clearTimeout(to); rej(e); });
    });
  }
  wire(c) {
    this.conns.set(c.peer, c);
    c.on('data', (d) => { if (d && typeof d === 'object') this.onPeer && this.onPeer(c.peer, d, false); });
    c.on('close', () => { this.conns.delete(c.peer); this.onLeave && this.onLeave(c.peer); });
  }
  send(state) { for (const c of this.conns.values()) if (c.open) c.send(state); }
  connected() { return this.conns.size > 0 || !!(this.peer && this.peer.open); }
  close() { if (this.peer) this.peer.destroy(); this.peer = null; }
}

export class Net {
  constructor(game) {
    this.g = game; this.mode = 'solo'; this.t = null; this.code = null; this.hosting = false;
    this.peers = new Map();   // label -> {pres, seen, avatar, last}
    this.log = []; this.seq = 0; this.born = Date.now();
    this.snap = null; this.need = null; this.parts = null; this.sendTimer = 0; this.status = '';
    this.roomNs = undefined;
  }
  async probeRoom() {
    if (this.roomNs !== undefined) return this.roomNs;
    if (!(window.claude && typeof window.claude.use === 'function')) { this.roomNs = null; return null; }
    try { this.roomNs = await Promise.race([window.claude.use('room'), new Promise(r => setTimeout(() => r(null), 12000))]); }
    catch (e) { this.roomNs = null; }
    return this.roomNs;
  }
  async start(code, hosting) {
    this.code = code.toUpperCase(); this.hosting = hosting;
    const name = 'wild-' + this.code.toLowerCase();
    const ns = await this.probeRoom();
    try {
      if (ns) { this.t = new RoomTransport(ns); await this.t.open(name); this.mode = 'room'; }
      else { this.t = new PeerTransport(); await this.t.open(name, hosting); this.mode = 'p2p'; }
    } catch (e) {
      this.t = null; this.mode = 'solo';
      throw new Error(ns ? 'La salle de jeu n’a pas pu s’ouvrir.' : 'Connexion directe impossible depuis cette page.');
    }
    this.t.onPeer = (label, pres, guest) => this.onPresence(label, pres, guest);
    this.t.onLeave = (label) => this.leave(label);
    if (!hosting) this.waitingHost = true;
    return this.mode;
  }
  stop() { if (this.t) this.t.close(); this.t = null; this.mode = 'solo'; for (const l of [...this.peers.keys()]) this.leave(l); }
  // ------------------------------------------------------------------ évènements du monde
  emit(ev) {
    if (this.mode === 'solo') return;
    this.seq++;
    this.log.push([this.seq, ...ev]);
    if (this.log.length > 40) this.log.shift();
    this.sendTimer = 0; // envoi immédiat
  }
  // ------------------------------------------------------------------ réception
  onPresence(label, pres, guest) {
    if (!pres || pres.v !== 1 || !Array.isArray(pres.p)) return;
    let P = this.peers.get(label);
    if (!P) {
      P = { label, seen: 0, buf: [], guest };
      this.peers.set(label, P);
      this.g.onPeerJoin(P, pres);
    }
    P.pres = pres; P.last = performance.now();
    P.buf.push({ t: performance.now(), p: pres.p });
    if (P.buf.length > 12) P.buf.shift();
    // demande du monde : le nouvel arrivant attend un hôte
    if (this.waitingHost && pres.host && !this.parts) {
      this.need = { from: label, k: 0 }; this.parts = {}; this.hostLabel = label;
      this.g.ui && this.g.ui.toast('Réception du monde de ton partenaire…');
    }
    // morceaux du monde reçus
    if (this.parts && pres.sn && pres.sn.to === this.t.me && label === this.hostLabel) {
      const { k, n, d } = pres.sn;
      if (Array.isArray(d)) d.forEach((s, i) => { if (typeof s === 'string') this.parts[k + i] = s; });
      let next = 0; while (this.parts[next] !== undefined) next++;
      if (next >= n) {
        let json = ''; for (let i = 0; i < n; i++) json += this.parts[i];
        try { this.g.loadShared(JSON.parse(json), pres); } catch (e) { console.warn('monde illisible', e); }
        this.parts = null; this.need = null; this.waitingHost = false;
        P.seen = pres.ev && pres.ev.length ? pres.ev[pres.ev.length - 1][0] : 0;
        if (pres.snSeq !== undefined) P.seen = pres.snSeq;
      } else this.need = { from: label, k: next };
      this.sendTimer = 0;
    }
    // un partenaire demande le monde
    if (pres.need && pres.need.from === this.t.me && this.hosting) {
      if (!this.snap || performance.now() - this.snap.at > 20000 || this.snap.to !== label) {
        const s = ascii(JSON.stringify(this.g.sharedState()));
        const parts = []; for (let i = 0; i < s.length; i += 700) parts.push(s.slice(i, i + 700));
        this.snap = { at: performance.now(), to: label, parts, seq: this.seq };
      }
      this.snapReq = { to: label, k: pres.need.k | 0 };
      this.sendTimer = 0;
    } else if (this.snapReq && this.snapReq.to === label && !pres.need) this.snapReq = null;
    // journal d'évènements (après le monde)
    if (!this.waitingHost && Array.isArray(pres.ev)) {
      for (const e of pres.ev) {
        if (!Array.isArray(e) || typeof e[0] !== 'number') continue;
        if (e[0] > P.seen) { P.seen = e[0]; try { this.g.applyRemote(e.slice(1), P); } catch (err) { console.warn(err); } }
      }
    }
    // l'hôte donne l'heure du monde
    if (pres.host && typeof pres.gt === 'number' && !this.hosting) this.g.syncTime(pres.gt + (pres.at ? 0 : 0));
  }
  leave(label) {
    const P = this.peers.get(label); if (!P) return;
    this.peers.delete(label); this.g.onPeerLeave(P);
  }
  // ------------------------------------------------------------------ émission (≈ 12 fois par seconde)
  update(dt, me) {
    if (this.mode === 'solo' || !this.t) return;
    this.sendTimer -= dt;
    // départ des partenaires silencieux (repli PeerJS)
    for (const [l, P] of this.peers) if (performance.now() - P.last > 15000 && this.mode === 'p2p') this.leave(l);
    if (this.sendTimer > 0) return;
    this.sendTimer = 1 / 12;
    const st = {
      v: 1, nm: me.name, c: me.color, host: this.hosting, born: this.born, at: Date.now(),
      p: me.p, a: me.a, gt: this.hosting ? Math.round(this.g.time) : undefined,
      ev: this.log.slice(-40), need: this.need || null, sn: null,
    };
    if (this.snapReq && this.snap) {
      const k = this.snapReq.k;
      st.sn = { to: this.snapReq.to, k, n: this.snap.parts.length, d: this.snap.parts.slice(k, k + 3) };
      st.snSeq = this.snap.seq;
      st.ev = this.log.slice(-8).filter(e => e[0] > this.snap.seq);
    }
    while (size(st) > 3900 && st.ev.length) st.ev.shift();
    while (size(st) > 3900 && st.sn && st.sn.d.length > 1) st.sn.d.pop();
    if (st.gt === undefined) delete st.gt;
    this.t.send(st);
  }
  interp(P, delay = 0.12) {
    // position interpolée avec un léger retard pour la fluidité
    const b = P.buf, t = performance.now() - delay * 1000;
    if (!b.length) return null;
    if (b.length === 1 || t <= b[0].t) return b[0].p;
    for (let i = b.length - 1; i > 0; i--) {
      if (b[i - 1].t <= t) {
        const a = b[i - 1], c = b[i], k = Math.min(1, (t - a.t) / Math.max(1, c.t - a.t));
        const yaw = a.p[3] + (((c.p[3] - a.p[3] + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * k;
        return [a.p[0] + (c.p[0] - a.p[0]) * k, a.p[1] + (c.p[1] - a.p[1]) * k, a.p[2] + (c.p[2] - a.p[2]) * k, yaw, a.p[4] + (c.p[4] - a.p[4]) * k];
      }
    }
    return b[b.length - 1].p;
  }
}
