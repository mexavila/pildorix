// Canvas rendering for Pildorix boards and previews. Pure drawing, no game rules.

import { COLS, ROWS, B_OFFSETS, colorOf, isVirus } from './engine/constants.js';

const TAU = Math.PI * 2;

/** Glossy palette per colour (1 red, 2 yellow, 3 blue). */
export const PALETTE = {
  1: { base: '#ff4d6d', light: '#ffc2cf', dark: '#9d1239', glow: 'rgba(255,77,109,0.55)' },
  2: { base: '#ffd166', light: '#fff3c7', dark: '#a86b00', glow: 'rgba(255,209,102,0.5)' },
  3: { base: '#4cc9f0', light: '#d4f5ff', dark: '#14668a', glow: 'rgba(76,201,240,0.5)' },
};

/** Cells covered by an active pill, as plain objects (works for local and remote views). */
export function activeCellsOf(a) {
  if (!a) return [];
  const out = [];
  if (a.y >= 0) out.push({ x: a.x, y: a.y, color: a.colorA });
  if (a.orientation !== -1) {
    const [dx, dy] = B_OFFSETS[a.orientation];
    const bx = a.x + dx;
    const by = a.y + dy;
    if (bx >= 0 && bx < COLS && by >= 0 && by < ROWS) out.push({ x: bx, y: by, color: a.colorB });
  }
  return out;
}

/** Size the canvas for crisp output on high-DPI screens. Returns the 2D context. */
export function setupCanvas(canvas, w, h) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawPillHalf(ctx, px, py, cell, color, glow = 0) {
  const pal = PALETTE[color];
  const m = cell * 0.08;
  const x = px + m;
  const y = py + m;
  const s = cell - m * 2;
  if (glow > 0) {
    ctx.save();
    ctx.shadowColor = pal.glow;
    ctx.shadowBlur = 18 * glow;
  }
  const g = ctx.createLinearGradient(x, y, x, y + s);
  g.addColorStop(0, pal.light);
  g.addColorStop(0.45, pal.base);
  g.addColorStop(1, pal.dark);
  ctx.fillStyle = g;
  roundRect(ctx, x, y, s, s, cell * 0.28);
  ctx.fill();
  if (glow > 0) ctx.restore();
  // specular highlight
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  roundRect(ctx, x + s * 0.16, y + s * 0.12, s * 0.42, s * 0.18, s * 0.09);
  ctx.fill();
}

function drawVirus(ctx, px, py, cell, color, t, i, flash) {
  const pal = PALETTE[color];
  const r = cell * 0.36;
  const bob = Math.sin(t * 0.004 + i * 1.7) * cell * 0.04;
  const cx = px + cell / 2;
  const cy = py + cell / 2 + bob;

  // spiky halo: a soft ring of 6 nubs
  ctx.save();
  ctx.fillStyle = pal.base;
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * TAU + t * 0.0006;
    const nx = cx + Math.cos(a) * r * 0.92;
    const ny = cy + Math.sin(a) * r * 0.92;
    ctx.beginPath();
    ctx.arc(nx, ny, r * 0.2, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  // body
  ctx.save();
  ctx.shadowColor = pal.glow;
  ctx.shadowBlur = 12;
  const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
  g.addColorStop(0, pal.light);
  g.addColorStop(0.5, pal.base);
  g.addColorStop(1, pal.dark);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, TAU);
  ctx.fill();
  ctx.restore();

  // face: blinking eyes that look slightly forward
  const blink = Math.sin(t * 0.0013 + i * 2.3) > 0.985 ? 0.12 : 1;
  for (const side of [-1, 1]) {
    const ex = cx + side * r * 0.36;
    const ey = cy - r * 0.12;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(ex, ey, r * 0.22, r * 0.25 * blink, 0, 0, TAU);
    ctx.fill();
    if (blink > 0.5) {
      ctx.fillStyle = '#0b0d1f';
      ctx.beginPath();
      ctx.arc(ex + r * 0.05, ey + r * 0.03, r * 0.1, 0, TAU);
      ctx.fill();
    }
  }
  // smile
  ctx.strokeStyle = 'rgba(11,13,31,0.85)';
  ctx.lineWidth = Math.max(1.2, cell * 0.04);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx, cy + r * 0.2, r * 0.3, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  if (flash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${flash * 0.7})`;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, TAU);
    ctx.fill();
  }
}

/**
 * Draw a full bottle.
 * view: { grid, active, clearing?: number[], particles?, floaters?, flash? }
 */
export function drawBoard(ctx, W, H, view, { cell, pad, t }) {
  ctx.save();
  ctx.clearRect(0, 0, W, H);

  // bottle body
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, 'rgba(26,32,70,0.95)');
  bg.addColorStop(1, 'rgba(7,9,24,0.98)');
  ctx.fillStyle = bg;
  roundRect(ctx, 2, 2, W - 4, H - 4, 18);
  ctx.fill();

  // soft vertical sheen
  const sheen = ctx.createLinearGradient(0, 0, W, 0);
  sheen.addColorStop(0, 'rgba(255,255,255,0.05)');
  sheen.addColorStop(0.2, 'rgba(255,255,255,0)');
  sheen.addColorStop(0.85, 'rgba(255,255,255,0)');
  sheen.addColorStop(1, 'rgba(255,255,255,0.05)');
  ctx.fillStyle = sheen;
  roundRect(ctx, 2, 2, W - 4, H - 4, 18);
  ctx.fill();

  // grid
  ctx.strokeStyle = 'rgba(255,255,255,0.045)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= COLS; x++) {
    ctx.moveTo(pad + x * cell + 0.5, pad);
    ctx.lineTo(pad + x * cell + 0.5, pad + ROWS * cell);
  }
  for (let y = 0; y <= ROWS; y++) {
    ctx.moveTo(pad, pad + y * cell + 0.5);
    ctx.lineTo(pad + COLS * cell, pad + y * cell + 0.5);
  }
  ctx.stroke();

  const clearing = new Set(view.clearing || []);
  const grid = view.grid;
  for (let i = 0; i < COLS * ROWS; i++) {
    const v = grid[i];
    if (!v) continue;
    const x = i % COLS;
    const y = (i - x) / COLS;
    const px = pad + x * cell;
    const py = pad + y * cell;
    const flash = clearing.has(i) ? 0.5 + 0.5 * Math.sin(t * 0.03) : 0;
    if (isVirus(v)) {
      drawVirus(ctx, px, py, cell, colorOf(v), t, i, flash);
    } else {
      drawPillHalf(ctx, px, py, cell, v, flash > 0 ? 1 : 0);
      if (flash > 0) {
        ctx.fillStyle = `rgba(255,255,255,${flash * 0.6})`;
        roundRect(ctx, px + cell * 0.08, py + cell * 0.08, cell * 0.84, cell * 0.28);
        ctx.fill();
      }
    }
  }

  // active pill, drawn on top with a glow
  for (const c of activeCellsOf(view.active)) {
    drawPillHalf(ctx, pad + c.x * cell, pad + c.y * cell, cell, c.color, 1);
  }

  // particles from cleared cells
  for (const p of view.particles || []) {
    const a = Math.max(0, p.life / p.maxLife);
    ctx.globalAlpha = a;
    ctx.fillStyle = PALETTE[p.color].base;
    ctx.beginPath();
    ctx.arc(pad + p.x * cell, pad + p.y * cell, p.size * (0.6 + a * 0.4), 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // floating score / chain text
  for (const f of view.floaters || []) {
    const k = Math.max(0, f.life / f.maxLife);
    const rise = (1 - k) * 26;
    ctx.globalAlpha = k;
    ctx.fillStyle = f.big ? '#ffd166' : '#ffffff';
    ctx.font = `800 ${f.big ? 18 : 13}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(0,0,0,0.7)';
    ctx.shadowBlur = 6;
    ctx.fillText(f.text, pad + f.x * cell + cell / 2, pad + f.y * cell - rise);
  }
  ctx.globalAlpha = 1;
  ctx.shadowBlur = 0;

  // flash on big clears
  if (view.flash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${view.flash * 0.12})`;
    roundRect(ctx, 2, 2, W - 4, H - 4, 18);
    ctx.fill();
  }

  // bottle outline
  ctx.strokeStyle = 'rgba(124,92,255,0.55)';
  ctx.lineWidth = 2;
  roundRect(ctx, 2, 2, W - 4, H - 4, 18);
  ctx.stroke();
  ctx.restore();
}

/** Draws the next pill in a 96x96 preview. */
export function drawNext(ctx, pill) {
  ctx.clearRect(0, 0, 96, 96);
  if (!pill) return;
  const cell = 34;
  const x0 = 96 / 2 - cell;
  const y0 = 96 / 2 - cell / 2;
  drawPillHalf(ctx, x0, y0, cell, pill.colorA, 0.6);
  drawPillHalf(ctx, x0 + cell, y0, cell, pill.colorB, 0.6);
}
