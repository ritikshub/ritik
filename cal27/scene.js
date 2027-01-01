// The mountain. Colours come from the sky's time of day (see app.css).
const NS = 'http://www.w3.org/2000/svg';

const pine = (x, y, s, extra = '') => `<g transform="translate(${x} ${y}) scale(${s})" class="pine ${extra}">
  <rect x="-3" y="-8" width="6" height="12"/>
  <path d="M0-70 16-40H7L22-18H10L27-4H-27L-10-18H-22L-7-40H-16Z"/></g>`;

const cloud = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><g class="cloud">
  <path d="M-50 12a18 18 0 0 1 6-35 28 28 0 0 1 51-8 22 22 0 0 1 33 16 14 14 0 0 1 8 27Z"/></g></g>`;

const flag = (x, y, extra = '') => `<g class="mark ${extra}" data-y="${y}" transform="translate(${x} ${y})">
  <path class="pole" d="M0 0V-34"/><path class="flag" d="M1-34 22-28 1-21Z"/></g>`;

const TRAIL =
  'M520 505C620 500 720 495 745 460S640 430 620 400S720 370 715 335S615 320 625 285S700 260 680 235S630 220 650 195S668 160 662 128';

const star = (x, y) => `<circle cx="${x}" cy="${y}" r="1.6"/>`;

// The climber, standing with feet at 0,0. Arms and props are added per scene.
const person = (legs = 'M-5-12-9 6M5-12 9 6') => `
  <path class="legs" d="${legs}"/>
  <rect class="coat" x="-9" y="-37" width="18" height="27" rx="7"/>
  <circle class="face" cx="0" cy="-45" r="8"/>
  <path class="hair" d="M-9-45a9 9 0 0 1 18 0q-9-6-18 0Z"/>`;

const VIGNETTES = {
  goals: () => `<g transform="translate(770 186)">
    <path class="rock" d="M-40 12Q0-30 70 12Z"/>
    <g transform="translate(24 -12)"><path class="pole" d="M0 4V-70"/><path class="flag passed wave" d="M1-70 40-58 1-46Z"/></g>
    <g transform="translate(-4 -12) scale(1.1)">${person()}<path class="arm" d="M6-30 24-38"/></g></g>`,
  fitness: () => `<g transform="translate(780 188) scale(1.25)">
    ${person('M-6-12-14 6M6-12 14 6')}
    <g class="press"><path class="arm" d="M-7-31-19-44-18-62M7-31 19-44 18-62"/>
      <path class="pole" d="M-38-62H38"/>
      <rect class="plate" x="-46" y="-76" width="9" height="28" rx="3"/><rect class="plate" x="37" y="-76" width="9" height="28" rx="3"/></g></g>`,
  books: () => `${pine(742, 196, 1.5)}<g transform="translate(776 186) scale(1.2)">
    <path class="legs" d="M2-8 20-14 30 4"/>
    <rect class="coat" x="-9" y="-33" width="18" height="28" rx="7"/>
    <circle class="face" cx="3" cy="-40" r="8"/><path class="hair" d="M-6-40a9 9 0 0 1 18-3q-10-5-12 7Z"/>
    <path class="page" d="M10-24 22-29V-15L10-10ZM22-29 34-24V-10L22-15Z"/><path class="arm" d="M2-22 14-13"/></g>
    <path class="tent" d="M830 196 862 146 894 196Z"/><path class="lamp" d="M862 166 850 196H874Z"/>`,
  calendar: () => `<g transform="translate(790 194)">
    <path class="post" d="M0 6V-84"/>
    <path class="board" d="M-44-84H30L44-73 30-62H-44Z"/><path class="board" d="M44-54H-30L-44-43-30-32H44Z"/>
    <path class="ink" d="M-32-73H18M-22-43H32"/></g>
    <g transform="translate(724 196) scale(1.1)">${person()}<path class="arm" d="M6-30 18-44"/></g>`,
  year: (month) => Array.from({ length: 12 }, (_, i) => {
    const x = 440 + i * 42;
    const y = 190 - Math.round(Math.sin(i / 1.7) * 14);
    return `<g transform="translate(${x} ${y})"><path class="pole" d="M0 6V-26"/><path class="flag ${i < month ? 'passed' : ''}" d="M1-26 18-20 1-14Z"/></g>`;
  }).join(''),
};

export function makeBanner() {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 1200 220');
  svg.setAttribute('preserveAspectRatio', 'xMidYMax slice');
  svg.setAttribute('class', 'scene banner');
  svg.setAttribute('aria-hidden', 'true');
  return svg;
}

// `month` is how many months of 2027 have started; only the year scene uses it.
export function setBanner(svg, page, month) {
  const key = `${page}:${month}`;
  if (svg.shown === key || !VIGNETTES[page]) return;
  svg.shown = key;
  svg.innerHTML = `
    <g class="stars">${[[310, 40], [520, 22], [640, 60], [930, 30], [1090, 52]].map((p) => star(...p)).join('')}</g>
    <circle class="sun" cx="960" cy="74" r="24"/>
    ${cloud(520, 70, 0.55)}${cloud(1080, 96, 0.7)}
    <path class="far" d="M0 190 150 92 262 164 400 70 560 184 690 112 800 170 940 60 1080 176 1200 108V220H0Z"/>
    <path class="snow" d="M400 70 370 98 388 93 399 105 412 92 432 102ZM940 60 906 92 926 86 939 100 954 85 978 93Z"/>
    <path class="hill" d="M0 182Q220 140 470 186T900 178T1200 168V220H0Z"/>
    <path class="ground" d="M0 204Q300 176 640 204T1200 196V220H0Z"/>
    ${page === 'year' || page === 'calendar' ? '' : pine(352, 200, 0.7) + pine(380, 206, 0.9)}${pine(970, 198, 0.75)}${pine(1004, 206, 1)}
    ${VIGNETTES[page](month)}`;
}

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
    ${flag(620, 400)}${flag(625, 285)}${flag(650, 195)}${flag(662, 128, 'top')}
    <g class="burst">${[[610, 100], [628, 62], [662, 48], [712, 70], [728, 112], [596, 140], [722, 148]].map((p) => star(...p)).join('')}</g>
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
  // At the summit the climber stands beside the flag, not on it.
  svg.querySelector('.hiker').setAttribute('transform', `translate(${at > 99.5 ? x - 24 : x} ${y})`);
  svg.querySelector('.reach').style.strokeDasharray = `${(length * at) / 100} ${length}`;
  for (const mark of svg.querySelectorAll('.mark')) {
    mark.querySelector('.flag').classList.toggle('passed', y <= Number(mark.dataset.y) + 1);
  }
  svg.classList.toggle('summit', at > 99.5);
  svg.at = at;
}

// Walks the climber along the trail from where they stand to `pct`.
export function climb(svg, pct) {
  if (!svg.querySelector('.trail').getTotalLength) return;
  svg.querySelector('.tagtext').textContent = pct === 100 ? 'Top!' : `${pct}%`;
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
