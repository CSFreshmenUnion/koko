import { currentTheme } from '../appearance';

const colors = ['#ff5151','#ff982e','#ffe600','#00ff88','#00e5ff','#6298ff','#b477ff','#ff64ca'];

export function orbEffect(node: HTMLElement, burst: boolean) {
  const rainbow = currentTheme() === 'dopagaki';
  if ((!burst && !rainbow) || document.hidden || document.documentElement.dataset.effects === 'off' ||
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || !node.animate) return;
  if (!burst) {
    const now = performance.now();
    if (now - Number(node.dataset.lastRipple ?? -1000) < 850) return;
    node.dataset.lastRipple = String(now);
  }
  const ring = document.createElement('span');
  ring.className = 'orb-effect';
  ring.setAttribute('aria-hidden', 'true');
  node.append(ring);
  const animation = ring.animate([
    { transform: 'scale(.8)', opacity: .8 }, { transform: 'scale(1.18)', opacity: 0 },
  ], { duration: burst ? 540 : 700, easing: 'ease-out' });
  animation.onfinish = () => ring.remove();
  if (!burst) return;
  const radius = node.offsetWidth / 2 + 12;
  colors.forEach((color, i) => {
    const drop = document.createElement('i');
    const angle = i * 45 + 15;
    if (rainbow) drop.style.background = color;
    ring.append(drop);
    drop.animate([
      { transform: 'rotate(' + angle + 'deg) translateY(-24px)' },
      { transform: 'rotate(' + angle + 'deg) translateY(-' + radius + 'px)' },
    ], { duration: 490, easing: 'ease-out', fill: 'forwards' });
  });
}
