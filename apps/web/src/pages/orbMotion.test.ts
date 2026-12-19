import { expect, it } from 'vitest';
import { advance, arrange, capacity, dragTo, type Stage, type Orb } from './orbMotion';

function fits(items: Orb[], stage: Stage) {
  return items.every(({ x, y, size }, i) => {
    const r = size / 2;
    return r >= 70 && x - r >= 20 && y - r >= 20 && x + r <= stage.width - 20 &&
      y + r <= stage.height - 20 && items.slice(0, i).every(b =>
        Math.hypot(b.x - x, b.y - y) >= r + b.size / 2 + 16);
  });
}

it('places five topics at four corners and the center on a wide stage', () => {
  const stage = { width: 900, height: 500 };
  const positions = arrange(stage, [210, 210, 180, 180, 170]);
  expect(positions[1]).toMatchObject({ x: 450, y: 250 });
  expect(positions.map(p => [Math.sign(p.x - 450), Math.sign(p.y - 250)])).toEqual([
    [-1, -1], [0, 0], [1, -1], [-1, 1], [1, 1],
  ]);
  expect(fits(positions, stage)).toBe(true);
});

it('reflects on either axis and keeps hovered bubbles stationary', () => {
  const stage = { width: 700, height: 400 };
  const orbs = arrange(stage, [160, 180]);
  const fixed = { ...orbs[1] };
  Object.assign(orbs[0], { x: 101, y: 299, vx: -10, vy: 10 });
  advance(orbs, stage, .05, [false, true]);
  expect(orbs[0]).toMatchObject({ vx: 10, vy: -10 });
  expect(orbs[1]).toEqual(fixed);
});

it('pushes a neighbor until the wall blocks the chain without tunneling', () => {
  const stage = { width: 600, height: 200 };
  const orbs = arrange(stage, [150, 150]);
  const moved = dragTo(orbs, 0, 10000, 100, stage);
  expect(moved[1].x).toBeGreaterThan(orbs[1].x);
  expect(moved[0].x).toBeLessThan(moved[1].x);
  expect(fits(moved, stage)).toBe(true);
});

it.each([[351, 409], [351, 538], [296, 182], [920, 530], [1500, 900]])(
  'keeps a full page inside %i × %i while drifting and dragging', (width, height) => {
    const stage = { width, height };
    const sizes = Array.from({ length: capacity(stage) }, (_, i) => 150 + (i % 6) * 30);
    let orbs = arrange(stage, sizes);
    expect(fits(orbs, stage)).toBe(true);
    for (let step = 0; step < 500; step++) {
      advance(orbs, stage, .05, []);
      if (step % 40 === 0) orbs = dragTo(orbs, step % orbs.length, width * Math.sin(step), height * Math.cos(step), stage);
      if (!fits(orbs, stage)) throw Error('Invalid position at step ' + step);
    }
  });

it('slides a wall-pinned neighbor instead of blocking a perpendicular drag', () => {
  const stage = { width: 351, height: 592 };
  const orbs = [[94, 103], [257, 115], [94, 286], [257, 307], [173, 475]]
    .map(([x, y]) => ({ x, y, size: 146, vx: 0, vy: 0 }));
  const moved = dragTo(orbs, 0, 94, 143, stage);
  expect(moved[0].y).toBeCloseTo(143);
  expect(moved[1].x).toBeCloseTo(257);
  expect(fits(moved, stage)).toBe(true);
});
