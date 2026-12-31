// Confetti, flying points, fireworks and the season's weather.
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const INKS = ['var(--pink)', 'var(--lime)', 'var(--blue)', 'var(--tang)', 'var(--yolk)'];
const pick = (list) => list[Math.floor(Math.random() * list.length)];

// Where the last tap or key press happened, so the party starts there.
let spot = { x: innerWidth / 2, y: innerHeight / 2 };
addEventListener('pointerdown', (e) => (spot = { x: e.clientX, y: e.clientY }), true);
addEventListener('keydown', () => {
  const box = document.activeElement?.getBoundingClientRect();
  if (box?.width) spot = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}, true);

function bit(cls, x, y, frames, timing) {
  const el = document.createElement('i');
  el.className = cls;
  el.setAttribute('aria-hidden', 'true');
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  document.body.append(el);
  el.animate(frames, { fill: 'both', ...timing }).onfinish = () => el.remove();
  return el;
}

function burst(x, y, count, reach) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const far = reach * (0.35 + Math.random() * 0.65);
    const dx = Math.cos(angle) * far;
    const dy = Math.sin(angle) * far;
    const spin = (Math.random() - 0.5) * 900;
    const el = bit(pick(['confetti', 'confetti round', 'confetti strip']), x, y, [
      { transform: 'translate(0, 0) rotate(0deg) scale(1)', opacity: 1 },
      { transform: `translate(${dx}px, ${dy}px) rotate(${spin * 0.6}deg) scale(1.1)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${dx * 1.15}px, ${dy + 130}px) rotate(${spin}deg) scale(0.4)`, opacity: 0 },
    ], { duration: 900 + Math.random() * 600, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
    el.style.background = pick(INKS);
  }
}

export function celebrate(text = '+10') {
  if (still()) return;
  burst(spot.x, spot.y, 34, 150);
  bit('floater', spot.x, spot.y, [
    { transform: 'translate(-50%, -50%) scale(0.4) rotate(-12deg)', opacity: 0 },
    { transform: 'translate(-50%, -190%) scale(1.25) rotate(6deg)', opacity: 1, offset: 0.35 },
    { transform: 'translate(-50%, -320%) scale(1) rotate(-4deg)', opacity: 0 },
  ], { duration: 1200, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }).textContent = text;
}

export function summit() {
  if (still()) return;
  for (let i = 0; i < 7; i++) {
    setTimeout(() => burst(innerWidth * (0.12 + Math.random() * 0.76), innerHeight * (0.1 + Math.random() * 0.55), 46, 230), i * 260);
  }
  bit('stamp', innerWidth / 2, innerHeight / 2, [
    { transform: 'translate(-50%, -50%) scale(3) rotate(8deg)', opacity: 0 },
    { transform: 'translate(-50%, -50%) scale(1) rotate(-7deg)', opacity: 1, offset: 0.14 },
    { transform: 'translate(-50%, -50%) scale(1.04) rotate(-7deg)', opacity: 1, offset: 0.82 },
    { transform: 'translate(-50%, -60%) scale(0.8) rotate(-7deg)', opacity: 0 },
  ], { duration: 2600, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }).textContent = 'SUMMIT!';
}

const SEASONS = ['snow', 'snow', 'petals', 'petals', 'none', 'none', 'rain', 'rain', 'rain', 'leaves', 'leaves', 'snow'];

export function weather(month) {
  const sky = document.createElement('div');
  sky.className = `weather ${SEASONS[month]}`;
  sky.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 34; i++) {
    const drop = document.createElement('i');
    drop.style.cssText = `left:${Math.random() * 100}%;--size:${0.5 + Math.random()};`
      + `animation-duration:${4 + Math.random() * 6}s;animation-delay:${-Math.random() * 10}s`;
    sky.append(drop);
  }
  return sky;
}
