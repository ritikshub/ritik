// The mountain. Colours come from the sky's time of day (see app.css).
const NS = 'http://www.w3.org/2000/svg';

const pine = (x, y, s, extra = '') => `<g transform="translate(${x} ${y}) scale(${s})" class="pine ${extra}">
  <rect x="-3" y="-8" width="6" height="12"/>
  <path d="M0-70 16-40H7L22-18H10L27-4H-27L-10-18H-22L-7-40H-16Z"/></g>`;

const cloud = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><g class="cloud">
  <path d="M-50 12a18 18 0 0 1 6-35 28 28 0 0 1 51-8 22 22 0 0 1 33 16 14 14 0 0 1 8 27Z"/></g></g>`;

const flag = (x, y) => `<g class="mark" data-y="${y}" transform="translate(${x} ${y})">
  <path class="pole" d="M0 0V-34"/><path class="flag" d="M1-34 22-28 1-21Z"/></g>`;

const TRAIL =
  'M520 505C620 500 720 495 745 460S640 430 620 400S720 370 715 335S615 320 625 285S700 260 680 235S630 220 650 195S668 160 662 128';

const star = (x, y) => `<circle cx="${x}" cy="${y}" r="1.6"/>`;

export function makeScene() {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 1200 600');
  svg.setAttribute('preserveAspectRatio', 'xMidYMax meet');
  svg.setAttribute('class', 'scene');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = `
    <g class="stars">${[[80, 60], [190, 30], [310, 90], [460, 40], [560, 80], [780, 35], [880, 90], [990, 45], [1110, 70], [1160, 160]].map((p) => star(...p)).join('')}</g>
    <circle class="sun" cx="400" cy="250" r="40"/>
    ${cloud(470, 190, 0.7)}${cloud(880, 120, 1)}${cloud(1060, 210, 1.2)}${cloud(150, 260, 0.8)}
    <path class="far" d="M-900 460V380L-700 250-500 390-280 260-20 460 130 215 250 390 370 250 520 460 760 420 920 205 1040 370 1110 280 1220 430 1400 250 1600 420 1800 270 2100 440V460Z"/>
    <path class="snow" d="M130 215 101 262 122 255 135 268 148 252 163 263ZM920 205 885 256 910 248 924 262 938 245 955 257Z"/>
    <path class="peak" d="M330 475 662 122 990 475Z"/>
    <path class="shade" d="M662 122 990 475H780L700 300 720 250Z"/>
    <path class="snow" d="M662 122 596 192 628 184 645 208 668 186 690 204 706 182 728 193Z"/>
    <path class="hill" d="M-900 440H-20Q200 395 420 450T800 440T1220 420L2100 440V620H-900Z"/>
    <path class="ground" d="M-900 500H-20Q300 455 620 515T1220 480L2100 500V620H-900Z"/>
    <mask id="behind" maskUnits="userSpaceOnUse" x="0" y="0" width="1200" height="600">
      <path class="reach" d="${TRAIL}" fill="none" stroke="white" stroke-width="16"/></mask>
    <path class="trail" d="${TRAIL}" fill="none"/>
    <path class="trail walked" d="${TRAIL}" fill="none" mask="url(#behind)"/>
    ${flag(620, 400)}${flag(625, 285)}${flag(650, 195)}${flag(662, 128)}
    ${pine(60, 500, 2, 'near')}${pine(150, 470, 1.3, 'near')}${pine(345, 475, 0.9)}${pine(380, 485, 1.1)}${pine(420, 472, 0.8)}
    ${pine(820, 475, 0.9)}${pine(850, 485, 1.1)}${pine(1000, 465, 0.9)}${pine(1035, 475, 1.2)}${pine(1140, 505, 1.9)}
    <g transform="translate(905 470)">
      <path class="wall" d="M-38 0V-34H38V0Z"/><path class="roof" d="M-50-32 0-70 50-32Z"/>
      <path class="wall" d="M20-52h10v-20H20Z"/><rect class="lamp" x="10" y="-24" width="14" height="14"/>
      <rect class="door" x="-22" y="-22" width="14" height="22"/></g>
    <path class="tent" d="M462 512 490 478 518 512Z"/><path class="lamp near" d="M490 490 480 512H500Z"/>
    <g class="hiker" transform="translate(520 505)"><g class="body">
      <path class="stick" d="M14-22 20 6"/>
      <path class="legs" d="M-5-10-8 6M5-10 8 6"/>
      <rect class="pack" x="-16" y="-33" width="12" height="20" rx="5"/>
      <rect class="coat" x="-9" y="-35" width="18" height="27" rx="7"/>
      <circle class="face" cx="0" cy="-43" r="8"/>
      <path class="hair" d="M-9-43a9 9 0 0 1 18 0q-9-6-18 0Z"/>
      <g transform="translate(0 -70)"><rect class="tag" x="-24" y="-11" width="48" height="22" rx="11"/>
        <text class="tagtext" text-anchor="middle" y="5"></text></g>
    </g></g>`;
  return svg;
}

function place(svg, at) {
  const trail = svg.querySelector('.trail');
  const length = trail.getTotalLength();
  const { x, y } = trail.getPointAtLength((length * at) / 100);
  svg.querySelector('.hiker').setAttribute('transform', `translate(${x} ${y})`);
  svg.querySelector('.reach').style.strokeDasharray = `${(length * at) / 100} ${length}`;
  for (const mark of svg.querySelectorAll('.mark')) {
    mark.querySelector('.flag').classList.toggle('passed', y <= Number(mark.dataset.y) + 1);
  }
  svg.at = at;
}

// Walks the climber along the trail from where they stand to `pct`.
export function climb(svg, pct) {
  if (!svg.querySelector('.trail').getTotalLength) return;
  svg.querySelector('.tagtext').textContent = `${pct}%`;
  if (svg.goal === pct) return;
  svg.goal = pct;
  cancelAnimationFrame(svg.frame);
  const from = svg.at || 0;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (still || document.hidden || from === pct) {
    svg.classList.remove('walking');
    place(svg, pct);
    return;
  }
  const took = 600 + Math.abs(pct - from) * 14;
  let began;
  svg.classList.add('walking');
  const tick = (now) => {
    began ??= now;
    const part = Math.min(1, (now - began) / took);
    place(svg, from + (pct - from) * (1 - (1 - part) ** 4));
    if (part < 1) svg.frame = requestAnimationFrame(tick);
    else svg.classList.remove('walking');
  };
  svg.frame = requestAnimationFrame(tick);
}
