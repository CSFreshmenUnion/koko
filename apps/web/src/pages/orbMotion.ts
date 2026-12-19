// Positions are centers in the stage's local coordinate system, in CSS pixels.
const edge = 21;
const gap = 17;
const minimum = 140;
export type Stage = { width: number; height: number };
export type Orb = { x: number; y: number; size: number; vx: number; vy: number };

const span = (length: number) => length - 2 * edge + gap;
export function capacity({ width, height }: Stage) {
  return Math.max(1, Math.floor(span(width) / (minimum + gap))) *
    Math.max(1, Math.floor(span(height) / (minimum + gap)));
}

export function arrange(stage: Stage, sizes: number[]): Orb[] {
  const w = span(stage.width), h = span(stage.height);
  let cols = 1, cell = 0;
  for (let c = 1; c <= sizes.length; c++) {
    const size = Math.min(w / c, h / Math.ceil(sizes.length / c));
    if (size > cell) { cols = c; cell = size; }
  }
  const rowHeight = h / Math.ceil(sizes.length / cols);
  const five = sizes.length === 5 && w >= 3 * (minimum + gap) && h >= 2 * (minimum + gap);
  if (five) cell = Math.min(w / 3, h / 2);
  return sizes.map((preferred, i) => {
    const row = Math.floor(i / cols);
    const colWidth = w / Math.min(cols, sizes.length - row * cols);
    const size = Math.min(cell - gap, preferred, 270);
    const start = edge - gap / 2;
    const angle = .64 + i * 2.4;
    const speed = 9 + i % 6;
    return {
      x: five ? stage.width / 2 + [-1, 0, 1, -1, 1][i] * w / 3 : start + (i % cols + .5) * colWidth,
      y: five ? stage.height / 2 + [-1, 0, -1, 1, 1][i] * h / 4
        : start + (row + .5) * rowHeight + (i % 2 ? 1 : -1) * (rowHeight - size - gap) * .28,
      vx: speed * Math.cos(angle), vy: speed * Math.sin(angle), size,
    };
  });
}

function bound(orb: Orb, stage: Stage) {
  const r = orb.size / 2 + edge;
  orb.x = Math.max(r, Math.min(stage.width - r, orb.x));
  orb.y = Math.max(r, Math.min(stage.height - r, orb.y));
}

function distance(a: Orb, b: Orb) {
  return (a.size + b.size) / 2 + gap;
}

// A neighbor pinned against a wall slides along it when the drag runs parallel to that wall.
// Dragging toward the wall still stops, so a blocked topic stays blocked.
function slide(a: Orb, b: Orb, limit: number, stage: Stage, [mx, my]: number[]) {
  const dx = b.x - a.x, dy = b.y - a.y;
  if (Math.hypot(dx, dy) >= limit - .001) return;
  const r = b.size / 2 + edge;
  const pinnedX = b.x <= r + .001 || b.x >= stage.width - r - .001;
  const pinnedY = b.y <= r + .001 || b.y >= stage.height - r - .001;
  if (pinnedX && Math.abs(mx) < Math.abs(my) && Math.abs(dx) < limit) b.y = a.y + (dy < 0 ? -1 : 1) * Math.sqrt(limit ** 2 - dx ** 2);
  else if (pinnedY && Math.abs(my) < Math.abs(mx) && Math.abs(dy) < limit) b.x = a.x + (dx < 0 ? -1 : 1) * Math.sqrt(limit ** 2 - dy ** 2);
  bound(b, stage);
}

// Reject the entire step if a chain of pushed neighbors runs into a wall.
function push(orbs: Orb[], i: number, stage: Stage, locked: Set<number>, motion: number[]): boolean {
  const a = orbs[i];
  locked.add(i);
  for (let j = 0; j < orbs.length; j++) {
    if (j === i) continue;
    const b = orbs[j];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    const limit = distance(a, b);
    if (d >= limit - .001) continue;
    if (locked.has(j) || d === 0) return false;
    b.x = a.x + (b.x - a.x) * limit / d;
    b.y = a.y + (b.y - a.y) * limit / d;
    bound(b, stage);
    slide(a, b, limit, stage, motion);
    if (!push(orbs, j, stage, locked, motion)) return false;
  }
  return true;
}

export function dragTo(orbs: Orb[], i: number, x: number, y: number, stage: Stage) {
  const start = orbs[i];
  const target = { ...start, x, y };
  bound(target, stage);
  const dx = target.x - start.x, dy = target.y - start.y;
  // Small steps prevent a fast pointer from jumping through another bubble.
  const steps = Math.ceil(Math.hypot(dx, dy) / 3);
  for (let k = 1; k <= steps; k++) {
    const next = orbs.map(o => ({ ...o }));
    next[i].x = start.x + dx * k / steps;
    next[i].y = start.y + dy * k / steps;
    if (!push(next, i, stage, new Set(), [dx, dy])) break;
    orbs = next;
  }
  return orbs;
}

export function advance(orbs: Orb[], stage: Stage, seconds: number, fixed: boolean[], contact?: (i: number) => void) {
  for (const [i, a] of orbs.entries()) {
    if (fixed[i]) continue;
    const x = a.x, y = a.y;
    a.x += a.vx * seconds;
    a.y += a.vy * seconds;
    const r = a.size / 2 + edge;
    if (a.x < r || a.x > stage.width - r) a.vx *= -1;
    if (a.y < r || a.y > stage.height - r) a.vy *= -1;
    bound(a, stage);
    for (const [j, b] of orbs.entries()) {
      if (i === j || Math.hypot(a.x - b.x, a.y - b.y) >= distance(a, b) - .001) continue;
      a.x = x;
      a.y = y;
      const d = Math.hypot(x - b.x, y - b.y);
      const nx = (x - b.x) / d, ny = (y - b.y) / d;
      const dot = a.vx * nx + a.vy * ny;
      if (dot < 0) { a.vx -= 2 * dot * nx; a.vy -= 2 * dot * ny; }
      contact?.(i);
      contact?.(j);
      break;
    }
  }
}
