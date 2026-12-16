// WILDERNESS — textures procédurales dessinées au canevas (feuillages, écorces, sol, interface)
import * as THREE from 'three';
import { mulberry32 } from './noise.js';

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
const hsl = (h, s, l, a = 1) => `hsla(${h},${s}%,${l}%,${a})`;

function needleSpray(ctx, ox, oy, S, R, opt) {
  // rameau de conifère : axe principal + rameaux secondaires couverts d'aiguilles
  const { hue = 118, sat = 34, light = 24, dens = 1, tuft = false } = opt;
  const twig = (x0, y0, ang, len, w, depth) => {
    const steps = Math.floor(len / 5);
    let x = x0, y = y0;
    ctx.strokeStyle = hsl(28, 30, 18, 0.95); ctx.lineWidth = w; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y);
    const pts = [];
    for (let i = 0; i < steps; i++) {
      ang += (R() - 0.5) * 0.06;
      x += Math.cos(ang) * 5; y += Math.sin(ang) * 5; ctx.lineTo(x, y); pts.push([x, y, ang, i / steps]);
    }
    ctx.stroke();
    for (const [px, py, a, t] of pts) {
      const nl = (tuft ? 16 : 22) * (1 - t * 0.45) * (0.8 + R() * 0.4) * (depth ? 0.8 : 1);
      if (tuft) {
        if (R() < 0.55 * dens) {
          const n = 9 + (R() * 6 | 0);
          for (let k = 0; k < n; k++) {
            const b = R() * Math.PI * 2;
            ctx.strokeStyle = hsl(hue + R() * 14 - 7, sat + R() * 10, light + R() * 16, 0.95);
            ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + Math.cos(b) * nl * 0.7, py + Math.sin(b) * nl * 0.7); ctx.stroke();
          }
        }
      } else {
        for (const sd of [-1, 1]) for (let r = 0; r < 2 * dens; r++) {
          const b = a + sd * (0.75 + R() * 0.55);
          ctx.strokeStyle = hsl(hue + R() * 16 - 8, sat + R() * 12, light + R() * 14 - (r ? 5 : 0), 1);
          ctx.lineWidth = 2.2 + R(); ctx.beginPath(); ctx.moveTo(px, py);
          ctx.lineTo(px + Math.cos(b) * nl, py + Math.sin(b) * nl); ctx.stroke();
        }
      }
      if (depth < 1 && R() < 0.09 && t < 0.8) twig(px, py, a + (R() < 0.5 ? -1 : 1) * (0.5 + R() * 0.4), len * (1 - t) * 0.55, w * 0.6, depth + 1);
    }
  };
  ctx.save(); ctx.translate(ox, oy);
  twig(12, S / 2, -0.04, S - 40, 5, 0);
  ctx.restore();
}

function leafCluster(ctx, ox, oy, S, R, opt) {
  const { hue = 95, sat = 40, light = 30, n = 120, lw = 30, lh = 15, shape = 0 } = opt;
  ctx.save(); ctx.translate(ox + S / 2, oy + S / 2);
  // ramilles
  ctx.strokeStyle = hsl(30, 25, 20, 0.9);
  for (let i = 0; i < 9; i++) {
    const a = R() * Math.PI * 2; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(Math.cos(a + 0.3) * S * 0.2, Math.sin(a + 0.3) * S * 0.2, Math.cos(a) * S * 0.38, Math.sin(a) * S * 0.38); ctx.stroke();
  }
  for (let i = 0; i < n; i++) {
    const a = R() * Math.PI * 2, r = Math.sqrt(R()) * S * 0.4;
    const x = Math.cos(a) * r, y = Math.sin(a) * r;
    const sc = 0.7 + R() * 0.6, rot = a + (R() - 0.5) * 1.6;
    const l = light + (r / (S * 0.4)) * 10 + R() * 10 - 5;
    ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.scale(sc, sc);
    const g = ctx.createLinearGradient(0, -lh, 0, lh);
    g.addColorStop(0, hsl(hue + R() * 16 - 8, sat + R() * 10, l + 8)); g.addColorStop(1, hsl(hue + R() * 10 - 5, sat, l - 6));
    ctx.fillStyle = g; ctx.beginPath();
    if (shape === 0) { ctx.moveTo(-lw, 0); ctx.bezierCurveTo(-lw * 0.4, -lh, lw * 0.5, -lh, lw, 0); ctx.bezierCurveTo(lw * 0.5, lh, -lw * 0.4, lh, -lw, 0); }
    else { ctx.moveTo(-lw * 0.7, 0); ctx.lineTo(0, -lh); ctx.lineTo(lw, 0); ctx.lineTo(0, lh); ctx.closePath(); }
    ctx.fill();
    ctx.strokeStyle = hsl(hue, sat - 10, l - 12, 0.6); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-lw, 0); ctx.lineTo(lw * 0.9, 0); ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

// Atlas 2x2 : 0 sapin, 1 feuillu, 2 mélèze, 3 bouleau
export function foliageAtlas(renderer) {
  const S = 512, c = canvas(S * 2, S * 2), ctx = c.getContext('2d');
  const R = mulberry32(99);
  needleSpray(ctx, 0, 0, S, R, { hue: 128, sat: 30, light: 21, dens: 1.5 });
  leafCluster(ctx, S, 0, S, R, { hue: 92, sat: 42, light: 28, n: 150, lw: 30, lh: 14 });
  needleSpray(ctx, 0, S, S, R, { hue: 96, sat: 42, light: 34, dens: 1.2, tuft: true });
  leafCluster(ctx, S, S, S, R, { hue: 80, sat: 48, light: 35, n: 170, lw: 18, lh: 13, shape: 1 });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

export function barkTexture(kind) {
  const W = 256, H = 512, c = canvas(W, H), ctx = c.getContext('2d');
  const R = mulberry32(kind === 'birch' ? 7 : kind === 'pine' ? 3 : 5);
  if (kind === 'birch') {
    // écorce blanche crayeuse, lenticelles horizontales, cicatrices en chevron ; bas du tronc noirci et fissuré
    const g0 = ctx.createLinearGradient(0, 0, 0, H);
    g0.addColorStop(0, '#e6e2d8'); g0.addColorStop(0.78, '#dcd6c9'); g0.addColorStop(1, '#bdb5a6');
    ctx.fillStyle = g0; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 900; i++) { ctx.fillStyle = hsl(36 + R() * 10, 10, 78 + R() * 16, 0.45); const x = R() * W, y = R() * H, w = 2 + R() * 10; ctx.fillRect(x, y, w, 1 + R() * 2); ctx.fillRect(x - W, y, w, 1 + R() * 2); }
    // lenticelles : traits fins horizontaux, plus denses en bas
    for (let i = 0; i < 170; i++) {
      const y = Math.pow(R(), 0.8) * H, x = R() * W, w = 5 + R() * 34, h = 1 + R() * 2.2;
      ctx.fillStyle = hsl(22, 12, 8 + R() * 16, 0.55 + R() * 0.35);
      ctx.beginPath(); ctx.ellipse(x, H - y, w / 2, h / 2, 0, 0, 7); ctx.fill();
      ctx.beginPath(); ctx.ellipse(x - W, H - y, w / 2, h / 2, 0, 0, 7); ctx.fill();
    }
    // cicatrices de branches en chevron (« yeux » du bouleau), asymétriques
    for (let i = 0; i < 6; i++) {
      const x = R() * W, y = 40 + R() * (H * 0.62), w = 14 + R() * 22, h = 5 + R() * 6;
      ctx.strokeStyle = hsl(20, 10, 10, 0.85); ctx.lineWidth = 2 + R() * 2.5; ctx.lineCap = 'round';
      for (const ox of [0, -W]) {
        ctx.beginPath(); ctx.moveTo(x + ox - w, y + h * (0.6 + R())); ctx.quadraticCurveTo(x + ox - w * 0.3, y - h * 0.2, x + ox, y);
        ctx.quadraticCurveTo(x + ox + w * 0.35, y - h * 0.1, x + ox + w * (0.8 + R() * 0.4), y + h * (0.5 + R())); ctx.stroke();
      }
    }
    // pied : écorce noire épaisse, plaques fissurées qui remontent en flammèches
    for (let i = 0; i < 110; i++) {
      const x = R() * W, reach = 30 + Math.pow(R(), 1.6) * 150, w = 5 + R() * 18;
      ctx.fillStyle = hsl(24, 10, 9 + R() * 14, 0.75 + R() * 0.2);
      for (const ox of [0, -W]) {
        ctx.beginPath(); ctx.moveTo(x + ox - w / 2, H); ctx.lineTo(x + ox - w * 0.3, H - reach * 0.6);
        ctx.lineTo(x + ox + (R() - 0.5) * 6, H - reach); ctx.lineTo(x + ox + w * 0.3, H - reach * 0.55); ctx.lineTo(x + ox + w / 2, H); ctx.fill();
      }
    }
    ctx.strokeStyle = 'rgba(200,190,170,0.35)';
    for (let i = 0; i < 40; i++) { const x = R() * W, y = H - R() * 70; ctx.lineWidth = 1 + R(); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (R() - 0.5) * 6, y - 10 - R() * 25); ctx.stroke(); }
  } else if (kind === 'oak') {
    // hêtre : écorce lisse gris argent, marbrée, bourrelets horizontaux, « yeux » des branches tombées, traînées d'algues vertes
    ctx.fillStyle = hsl(40, 5, 50); ctx.fillRect(0, 0, W, H);
    const blob = (x, y, r, col) => { for (const ox of [0, -W, W]) { const g = ctx.createRadialGradient(x + ox, y, 0, x + ox, y, r); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(x + ox - r, y - r, r * 2, r * 2); } };
    for (let i = 0; i < 420; i++) { const l = R() < 0.5 ? 34 + R() * 10 : 58 + R() * 12; blob(R() * W, R() * H, 8 + R() * 34, hsl(36 + R() * 14, 6 + R() * 5, l, 0.16 + R() * 0.12)); }
    for (let i = 0; i < 160; i++) {
      const x = R() * W, y = R() * H, w = 8 + R() * 40;
      ctx.strokeStyle = hsl(30, 8, 26 + R() * 12, 0.25 + R() * 0.25); ctx.lineWidth = 0.8 + R() * 1.2;
      for (const ox of [0, -W]) { ctx.beginPath(); ctx.moveTo(x + ox, y); ctx.quadraticCurveTo(x + ox + w / 2, y + (R() - 0.5) * 3, x + ox + w, y + (R() - 0.5) * 2); ctx.stroke(); }
    }
    for (let i = 0; i < 5; i++) {
      const x = R() * W, y = 30 + R() * (H - 60), w = 16 + R() * 20;
      ctx.strokeStyle = hsl(30, 10, 20, 0.7); ctx.lineWidth = 2.5; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(x - w, y + 8); ctx.quadraticCurveTo(x, y - 9, x + w, y + 8); ctx.stroke();
      blob(x, y + 6, 9, hsl(30, 10, 22, 0.55));
    }
    // algues et lichens verts, côté exposé à l'humidité
    for (let i = 0; i < 160; i++) { const x = (R() < 0.7 ? R() * W * 0.35 : R() * W), y = R() * H; blob(x, y, 6 + R() * 22, hsl(78 + R() * 20, 30 + R() * 15, 36 + R() * 12, 0.18 + R() * 0.16)); }
  } else {
    const base = kind === 'pine' ? [22, 22, 24] : [30, 12, 30];
    ctx.fillStyle = hsl(base[0], base[1], base[2]); ctx.fillRect(0, 0, W, H);
    // plaques et fissures verticales
    for (let i = 0; i < 260; i++) {
      const x = R() * W, y = R() * H, w = 6 + R() * 22, h = 20 + R() * 70;
      ctx.fillStyle = hsl(base[0] + R() * 10 - 5, base[1], base[2] + R() * 18 - 6, 0.8);
      ctx.fillRect(x, y, w, h); ctx.fillRect(x - W, y, w, h);
    }
    ctx.strokeStyle = 'rgba(10,8,6,0.85)';
    for (let i = 0; i < 46; i++) {
      let x = R() * W, y = -10; ctx.lineWidth = 1 + R() * 3; ctx.beginPath(); ctx.moveTo(x, y);
      while (y < H + 10) { x += (R() - 0.5) * 8; y += 10 + R() * 20; ctx.lineTo(x, y); }
      ctx.stroke();
    }
    // lichens
    for (let i = 0; i < 60; i++) { ctx.fillStyle = hsl(80 + R() * 30, 25, 45 + R() * 10, 0.35); ctx.beginPath(); ctx.arc(R() * W, R() * H, 2 + R() * 7, 0, 7); ctx.fill(); }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// Bois coupé (section de rondin)
export function woodEndTexture() {
  const S = 256, c = canvas(S, S), ctx = c.getContext('2d');
  ctx.fillStyle = '#c9a473'; ctx.fillRect(0, 0, S, S);
  for (let r = 120; r > 4; r -= 4 + Math.random() * 5) {
    ctx.strokeStyle = `rgba(120,80,40,${0.25 + Math.random() * 0.3})`; ctx.lineWidth = 1 + Math.random() * 1.5;
    ctx.beginPath(); ctx.arc(S / 2 + Math.random() * 2, S / 2 + Math.random() * 2, r, 0, 7); ctx.stroke();
  }
  ctx.strokeStyle = '#4a3020'; ctx.lineWidth = 10; ctx.beginPath(); ctx.arc(S / 2, S / 2, 124, 0, 7); ctx.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// Flamme / fumée / étincelle (sprites doux)
export function softSprite(kind) {
  const S = 128, c = canvas(S, S), ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  if (kind === 'smoke') { g.addColorStop(0, 'rgba(255,255,255,0.55)'); g.addColorStop(0.5, 'rgba(255,255,255,0.22)'); g.addColorStop(1, 'rgba(255,255,255,0)'); }
  else { g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.25, 'rgba(255,255,255,0.75)'); g.addColorStop(1, 'rgba(255,255,255,0)'); }
  ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
  if (kind === 'smoke') {
    const R = mulberry32(4);
    for (let i = 0; i < 30; i++) {
      const x = S / 2 + (R() - 0.5) * S * 0.5, y = S / 2 + (R() - 0.5) * S * 0.5, r = 10 + R() * 22;
      const g2 = ctx.createRadialGradient(x, y, 0, x, y, r); g2.addColorStop(0, 'rgba(255,255,255,0.12)'); g2.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g2; ctx.fillRect(0, 0, S, S);
    }
  }
  const t = new THREE.CanvasTexture(c); return t;
}

// ------------------------------------------------------------------ couvert au sol : touffes d'herbe (gauche) et fronde de fougère (droite)
// Atlas 1024×512. Un petit carré blanc opaque (coin haut droit) sert aux fleurs (couleur par sommet).
export function groundCoverAtlas(renderer) {
  const c = canvas(1024, 512), x = c.getContext('2d');
  const R = mulberry32(4242);
  // --- herbe : touffe en éventail. Les brins naissent d'une souche étroite (pas de bande opaque au sol)
  const blades = [];
  for (let i = 0; i < 110; i++) {
    const g = (R() + R() + R() - 1.5) / 1.5;                  // ~gaussienne
    const x0 = 256 + g * 62, out = (x0 - 256) / 62;
    const h = (170 + R() * 320) * (1 - Math.abs(out) * 0.25);
    blades.push({ x0, h, lean: out * (60 + R() * 120) + (R() - 0.5) * 70, w: 3.5 + R() * 5.5, dry: R() < 0.14, z: R(), bend: 0.2 + R() * 0.5 });
  }
  blades.sort((a, b) => a.z - b.z);
  for (const b of blades) {
    const tipX = b.x0 + b.lean, tipY = 512 - b.h;
    const cx = b.x0 + b.lean * b.bend, cy = 512 - b.h * 0.62;
    const gr = x.createLinearGradient(0, 512, 0, tipY);
    const hue = b.dry ? 44 + R() * 8 : 70 + R() * 24, sat = b.dry ? 28 + R() * 12 : 32 + R() * 18;
    const lb = 14 + b.z * 9, lt = b.dry ? 56 + R() * 12 : 40 + b.z * 16 + R() * 8;
    gr.addColorStop(0, hsl(hue - 6, sat - 6, lb)); gr.addColorStop(0.3, hsl(hue, sat, (lb + lt) * 0.48)); gr.addColorStop(1, hsl(hue - 3, sat - 4, lt));
    x.fillStyle = gr; x.beginPath();
    x.moveTo(b.x0 - b.w / 2, 512);
    x.quadraticCurveTo(cx - b.w * 0.45, cy, tipX, tipY);
    x.quadraticCurveTo(cx + b.w * 0.45, cy, b.x0 + b.w / 2, 512);
    x.closePath(); x.fill();
    x.strokeStyle = hsl(hue, sat - 8, lt + 12, 0.3); x.lineWidth = 0.8;
    x.beginPath(); x.moveTo(b.x0, 512); x.quadraticCurveTo(cx, cy, tipX, tipY); x.stroke();
  }
  // quelques épillets
  for (let i = 0; i < 7; i++) {
    const px = 256 + (R() - 0.5) * 120, h = 300 + R() * 170, lean = (px - 256) * 1.4 + (R() - 0.5) * 50;
    x.strokeStyle = hsl(55, 25, 40); x.lineWidth = 1.5; x.beginPath(); x.moveTo(px, 512); x.quadraticCurveTo(px + lean * 0.3, 512 - h * 0.6, px + lean, 512 - h); x.stroke();
    for (let k = 0; k < 9; k++) {
      const t = 0.78 + k * 0.026, ex = px + lean * t * t, ey = 512 - h * t;
      x.fillStyle = hsl(48, 30, 44 + R() * 10); x.beginPath(); x.ellipse(ex + (k % 2 ? 3 : -3), ey, 2.2, 5.5, (k % 2 ? 0.5 : -0.5), 0, 7); x.fill();
    }
  }
  // --- fougère : rachis clair, pennes lancéolées pleines à marge crénelée (pinnules soudées), nervures fines
  x.save(); x.translate(512, 0);
  const N = 24, top = 14, bot = 506;
  const rach = (t) => [256 + Math.sin(t * 2.4) * 10, bot - t * (bot - top)];
  for (let i = 1; i < N; i++) {
    const t = i / N, [rx, ry] = rach(t);
    const Lp = 232 * Math.sin(Math.PI * (0.1 + 0.9 * t)) * (1 - 0.3 * t) * (0.92 + R() * 0.12);
    for (const sd of [-1, 1]) {
      const ang = -Math.PI / 2 + sd * (1.05 - t * 0.35);
      const dx = Math.cos(ang), dy = Math.sin(ang), nx = -dy, ny = dx;
      const M = Math.max(3, Math.round(Lp / 15));
      const W = Math.min(12.5, Lp * 0.075 + 3.5);
      const hue = 80 + R() * 10, sat = 34 + R() * 8, l0 = 24 + R() * 6;
      const pts = [];
      const K = M * 6;
      for (let k = 0; k <= K; k++) {
        const s = k / K, cr = 0.7 + 0.3 * Math.abs(Math.sin(Math.PI * s * M + 0.4));
        const hw = W * Math.pow(1 - s, 0.75) * cr * (s < 0.06 ? 0.55 + s * 7.5 : 1);
        pts.push([s, hw]);
      }
      const gr = x.createLinearGradient(rx, ry, rx + dx * Lp, ry + dy * Lp);
      gr.addColorStop(0, hsl(hue - 4, sat - 4, l0)); gr.addColorStop(1, hsl(hue + 4, sat, l0 + 12));
      x.fillStyle = gr; x.beginPath();
      for (const [s, hw] of pts) x.lineTo(rx + dx * Lp * s + nx * hw, ry + dy * Lp * s + ny * hw);
      for (let k = pts.length - 1; k >= 0; k--) { const [s, hw] = pts[k]; x.lineTo(rx + dx * Lp * s - nx * hw * 0.92, ry + dy * Lp * s - ny * hw * 0.92); }
      x.closePath(); x.fill();
      // face éclairée : moitié supérieure un peu plus claire
      x.fillStyle = hsl(hue + 2, sat, l0 + 9, 0.35); x.beginPath(); x.moveTo(rx, ry);
      for (const [s, hw] of pts) x.lineTo(rx + dx * Lp * s + nx * hw * 0.9, ry + dy * Lp * s + ny * hw * 0.9);
      x.closePath(); x.fill();
      // nervures secondaires
      x.strokeStyle = hsl(hue - 10, sat - 10, l0 + 22, 0.22); x.lineWidth = 0.7;
      for (let k = 0; k < M; k++) {
        const s = (k + 0.5) / M, hw = W * Math.pow(1 - s, 0.75) * 0.8, px = rx + dx * Lp * s, py = ry + dy * Lp * s;
        x.beginPath(); x.moveTo(px - nx * hw, py - ny * hw + 0); x.lineTo(px + dx * 3, py + dy * 3); x.lineTo(px + nx * hw, py + ny * hw); x.stroke();
      }
      x.strokeStyle = hsl(68, 30, 44, 0.55); x.lineWidth = 1.3 * (1 - t * 0.5);
      x.beginPath(); x.moveTo(rx, ry); x.lineTo(rx + dx * Lp * 0.95, ry + dy * Lp * 0.95); x.stroke();
    }
  }
  x.strokeStyle = hsl(58, 28, 36); x.lineWidth = 5.5; x.lineCap = 'round'; x.beginPath();
  for (let i = 0; i <= 30; i++) { const [rx, ry] = rach(i / 30); i ? x.lineTo(rx, ry) : x.moveTo(rx, ry); }
  x.stroke();
  x.strokeStyle = hsl(62, 30, 52, 0.5); x.lineWidth = 1.5; x.beginPath();
  for (let i = 0; i <= 30; i++) { const [rx, ry] = rach(i / 30); i ? x.lineTo(rx - 1.2, ry) : x.moveTo(rx - 1.2, ry); }
  x.stroke();
  x.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
