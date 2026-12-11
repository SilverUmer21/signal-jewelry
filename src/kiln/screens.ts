// The screens around the bench: the road (level map), the cabinet, the
// lessons, the order chips and the stand-in ad. Plain DOM, no framework.

import { LEVELS, LevelSpec, Hue } from './levels';
import { CHAPTERS, PER_CHAPTER, GATE, save, starsOf, chapterStars, chapterOpen, orderOpen, nextOrder, totalStars } from './progress';

// pale, rich, deep for each enamel, close to what the board shader paints
export const HUE_CSS: Record<Hue, [string, string, string]> = {
  jade: ['#76bca6', '#24806a', '#0e4a3b'],
  turquoise: ['#86cdd0', '#2a9aa3', '#125d64'],
  ruby: ['#dc7682', '#b0283a', '#661020'],
  saffron: ['#f0c072', '#d48a25', '#86500f'],
  ivory: ['#ecebe0', '#d6d6c8', '#a3a392'],
  rose: ['#e7a0b0', '#c85a72', '#7a2a3d'],
};

export const starText = (n: number) => '★★★'.split('').map((s, i) => (i < n ? s : `<span class="off">${s}</span>`)).join('');
const WORDS = ['', 'one', 'two', 'three'];
export const shade = (n: number) => ['any', 'pale', 'rich', 'deep'][n] ?? `${n}`;

/** The main enamel of an order: the hue on most petals. */
export function mainHue(s: LevelSpec): Hue {
  const n: Partial<Record<Hue, number>> = {};
  s.hues.forEach((h) => { n[h] = (n[h] ?? 0) + 1; });
  return (Object.entries(n).sort((a, b) => b[1]! - a[1]!)[0][0]) as Hue;
}

const MARKS = [
  '<path d="M7.5 1.2 13.8 7.5 7.5 13.8 1.2 7.5Z"/>',
  '<circle cx="7.5" cy="7.5" r="5.6"/>',
  '<path d="M7.5 1.6 13.6 12.9H1.4Z"/>',
];
export const pairIndex = (s: LevelSpec, k: number) => (s.pairs ?? []).findIndex((p) => p.includes(k));

/** One chip per petal: its shade and coats, gold leaf ring, matched-pair mark. */
export function chipsHTML(s: LevelSpec) {
  const np = s.rings.length;
  let out = '';
  for (let k = 0; k < np; k++) {
    const n = s.targets ? s.targets[k] : s.pick?.fixed?.[k] ?? 0;
    const hue = HUE_CSS[s.hues[k] ?? 'jade'];
    const leaf = (s.leaf ?? []).includes(k);
    const pi = pairIndex(s, k);
    const cls = ['chip', n ? '' : 'free', leaf ? 'leaf' : ''].join(' ');
    const label = n ? `${n} ${n === 1 ? 'coat' : 'coats'}` : 'any shade';
    out += `<span class="${cls}" style="--c:${n ? hue[n - 1] : hue[0]}" title="Petal ${k + 1}: ${label}${leaf ? ', gold leaf' : ''}">${n || '?'}${pi >= 0 ? `<svg class="mk" viewBox="0 0 15 15">${MARKS[pi]}</svg>` : ''}</span>`;
  }
  return out;
}

/** The short line under the chips: only the rules the chips cannot show. */
export function askHTML(s: LevelSpec, index: number) {
  const parts: string[] = [];
  if (s.pick) parts.push(`Any <b>${s.pick.n}</b> more ${shade(s.pick.deep)}, the rest ${shade(s.pick.rest)}`);
  if (s.pairs) parts.push('Same mark, same coats');
  if (s.leaf) parts.push(`Gold leaf: leave with a gold tap`);
  if (s.total !== undefined) parts.push(`<b>${s.total}</b> coats on the whole brooch`);
  if (!parts.length && index < 4) parts.push('<span class="legend">1 pale · 2 rich · 3 deep</span>');
  return parts.join(' · ');
}

// ---------------------------------------------------------------- lessons
const pip = (x: number, c: string, extra = '') => `<circle cx="${x}" cy="31" r="10" fill="${c}" stroke="#c9a66b" stroke-width="1.6"/>${extra}`;
const PICS = {
  burn: `<svg viewBox="0 0 200 62">${pip(40, '#76bca6')}${pip(80, '#24806a')}${pip(120, '#0e4a3b')}
    <circle cx="160" cy="31" r="10" fill="#2a1a10" stroke="#c9a66b" stroke-width="1.6"/><path d="M153 25l5 5-3 3 6 5" stroke="#ff9a6a" stroke-width="1.6" fill="none"/>
    <text x="40" y="58" fill="#9c8058" font-size="11" text-anchor="middle" font-style="italic">1</text><text x="80" y="58" fill="#9c8058" font-size="11" text-anchor="middle" font-style="italic">2</text><text x="120" y="58" fill="#9c8058" font-size="11" text-anchor="middle" font-style="italic">3</text><text x="160" y="58" fill="#ff9a6a" font-size="11" text-anchor="middle" font-style="italic">4: burnt</text></svg>`,
  heat: `<svg viewBox="0 0 200 62"><defs><linearGradient id="lh" x1="0" x2="1"><stop offset="0" stop-color="#7a2a10"/><stop offset=".55" stop-color="#d9661f"/><stop offset="1" stop-color="#ffc463"/></linearGradient></defs>
    <rect x="20" y="24" width="160" height="12" rx="6" fill="#0b121b" stroke="#c9a66b55"/><rect x="21" y="25" width="104" height="10" rx="5" fill="url(#lh)"/>
    <text x="20" y="54" fill="#9c8058" font-size="12" font-style="italic">taps warm it</text><text x="180" y="54" fill="#9c8058" font-size="12" text-anchor="end" font-style="italic">time cools it</text></svg>`,
  gold: `<svg viewBox="0 0 200 62"><circle cx="70" cy="31" r="24" fill="none" stroke="#c9a66b" stroke-width="5"/><circle cx="130" cy="31" r="24" fill="none" stroke="#c9a66b" stroke-width="5"/>
    <circle cx="100" cy="31" r="6" fill="#ff8a5c"/><circle cx="100" cy="31" r="11" fill="none" stroke="#ff8a5c" stroke-opacity=".5"/>
    <circle cx="170" cy="14" r="6.5" fill="#0b121b" stroke="#c9a66b" stroke-width="1.4"/><circle cx="170" cy="14" r="4.6" fill="#f0cf86"/></svg>`,
  small: `<svg viewBox="0 0 200 62"><circle cx="66" cy="31" r="26" fill="none" stroke="#c9a66b" stroke-width="5"/><circle cx="128" cy="31" r="13" fill="none" stroke="#c9a66b" stroke-width="5"/>
    <text x="66" y="36" fill="#e9d7b4" font-size="15" text-anchor="middle">1 lap</text><text x="164" y="36" fill="#f0cf86" font-size="15" font-style="italic">2 laps</text></svg>`,
  choice: `<svg viewBox="0 0 200 62">${[0, 1, 2, 3, 4].map((i) => `<circle cx="${32 + i * 34}" cy="28" r="11" fill="${i === 1 || i === 3 ? '#661020' : '#dc7682'}" stroke="#c9a66b" stroke-width="1.6"/>`).join('')}
    <text x="100" y="56" fill="#9c8058" font-size="12" text-anchor="middle" font-style="italic">pick the cheap ones to deepen</text></svg>`,
  leaf: `<svg viewBox="0 0 200 62"><g transform="translate(100 31)">${[0, 1, 2, 3, 4, 5].map((i) => `<path transform="rotate(${i * 60}) translate(0 -17)" d="M0 -6 C3 -2 3 2 0 6 C-3 2 -3 -2 0 -6Z" fill="#f0cf86"/>`).join('')}
    <circle r="9.5" fill="#0b121b" stroke="#c9a66b" stroke-width="2"/><circle r="6.4" fill="#f0cf86"/></g>
    <text x="38" y="36" fill="#9c8058" font-size="12" text-anchor="middle" font-style="italic">gold tap</text><text x="162" y="36" fill="#9c8058" font-size="12" text-anchor="middle" font-style="italic">gold bead</text></svg>`,
  pairs: `<svg viewBox="0 0 200 62"><g fill="none" stroke="#f0cf86" stroke-width="2">
    <path d="M30 18 41 29 30 40 19 29Z"/><path d="M80 18 91 29 80 40 69 29Z"/><circle cx="130" cy="29" r="10"/><circle cx="175" cy="29" r="10"/></g>
    <text x="55" y="58" fill="#9c8058" font-size="12" text-anchor="middle" font-style="italic">match</text><text x="152" y="58" fill="#9c8058" font-size="12" text-anchor="middle" font-style="italic">match</text></svg>`,
  total: `<svg viewBox="0 0 200 62">${[[24, '#86cdd0', 2], [56, '#c85a72', 3], [88, '#86cdd0', 1], [120, '#2a9aa3', 2]].map(([x, c, n]) => `<circle cx="${x}" cy="29" r="11" fill="${c}" stroke="#c9a66b" stroke-width="1.6"/><text x="${x}" y="34" fill="#fff8ea" font-size="14" text-anchor="middle" font-weight="700">${n}</text>`).join('')}
    <text x="168" y="35" fill="#f0cf86" font-size="20" text-anchor="middle" font-style="italic">= 8</text></svg>`,
};

export interface Lesson { key: string; tag: string; title: string; text: string; pic: string }
export const LESSONS: Record<string, Lesson> = {
  'dont-burn-it': { key: 'burn', tag: 'New', title: 'Three coats at most', text: 'Each lap lays one more coat. A fourth lap cracks the enamel, so leave by the third meeting.', pic: PICS.burn },
  'kiln-cools': { key: 'heat', tag: 'New', title: 'The kiln cools', text: 'The bar at the bottom is the kiln. It drops every second. Each tap warms it a little. If it runs out, the enamel stops.', pic: PICS.heat },
  'gold-heat': { key: 'gold', tag: 'New', title: 'Gold beads', text: 'Tap right as the rings touch and a gold bead drops into the cup. A gold tap warms the kiln three times as much.', pic: PICS.gold },
  'little-wheels': { key: 'small', tag: 'New', title: 'Little wheels', text: 'A small ring goes round twice in one big lap. Let one meeting pass and it takes two coats at once.', pic: PICS.small },
  'your-choice': { key: 'choice', tag: 'New', title: 'Your choice', text: 'Some orders let you pick which petals go deep. Deepen the ones that cost the least time.', pic: PICS.choice },
  'gold-leaf': { key: 'leaf', tag: 'Chapter two · The Haveli', title: 'Gold leaf', text: 'A cup ringed with gold leaves needs a gold bead. Leave that petal with a tap right on the meeting.', pic: PICS.leaf },
  'earrings': { key: 'pairs', tag: 'Chapter three · The Shahi Court', title: 'Matched pairs', text: 'Petals with the same gold mark must end with the same coats. Any shade, as long as they match.', pic: PICS.pairs },
  'by-the-coat': { key: 'total', tag: 'New', title: 'By the coat', text: 'The court pays by the coat. All the coats on the brooch must add up to the number asked. The count at the bottom keeps track.', pic: PICS.total },
};

// ---------------------------------------------------------------- the road
const ARCH_O = 'M10 150V72C10 34 72 16 125 3c53 13 115 31 115 69v78Z';
const ARCH_I = 'M19 150V74c0-32 58-48 106-60 48 12 106 28 106 60v76';
const CHAP_HUE: Hue[] = ['saffron', 'turquoise', 'ruby'];
const NUM_WORD = ['One', 'Two', 'Three'];

export function buildMap(inner: HTMLElement, onPick: (i: number) => void) {
  const W = Math.min(window.innerWidth, 440);
  const cx = W / 2, amp = Math.min(W * 0.25, 100), STEP = 92, HEAD = 168, GAP = 64;
  const pts: { x: number; y: number }[] = [];
  const cur = nextOrder();
  let html = '', y = 24, roadPts: { x: number; y: number; i: number }[] = [];
  CHAPTERS.forEach((ch, c) => {
    const open = chapterOpen(c);
    const hue = HUE_CSS[CHAP_HUE[c]];
    html += `<div class="chap ${open ? '' : 'locked'}" style="top:${y}px;--c:${hue[1]}">
      <svg class="arch" viewBox="0 0 250 150"><path class="o" d="${ARCH_O}"/><path class="i" d="${ARCH_I}"/><circle class="k" cx="125" cy="-5" r="4.5"/></svg>
      <div class="txt"><div class="num">Chapter ${NUM_WORD[c]}</div><div class="nm">${ch.name}</div><div class="pl">${ch.place}</div>
      <div class="sc">${chapterStars(c)} of ${PER_CHAPTER * 3} ★</div></div></div>`;
    roadPts.push({ x: cx, y: y + 150, i: -1 });
    y += HEAD;
    if (!open && c > 0) {
      const have = chapterStars(c - 1), done = starsOf(c * PER_CHAPTER - 1) > 0;
      const why = done ? `Opens with <b>${GATE} ★</b> from ${CHAPTERS[c - 1].name}. You have <b>${have}</b>.` : `Finish ${CHAPTERS[c - 1].name} and earn <b>${GATE} ★</b> there to open it.`;
      html += `<div class="gate" style="top:${y}px">${why}</div>`;
      y += GAP;
    }
    for (let j = 0; j < PER_CHAPTER; j++) {
      const i = c * PER_CHAPTER + j;
      const s = LEVELS[i];
      if (!s) break;
      const x = cx + amp * Math.sin(j * 1.05 + c * 0.9 + 0.5);
      y += j === 0 ? 30 : STEP;
      const st = starsOf(i), isOpen = orderOpen(i);
      const h = HUE_CSS[mainHue(s)];
      const side = x <= cx ? 'l' : 'r';
      const cls = ['node', side, st ? 'done' : '', isOpen ? '' : 'locked', i === cur && isOpen ? 'cur' : ''].join(' ');
      html += `<button type="button" class="${cls}" data-i="${i}" style="left:${x}px;top:${y}px;--c:${h[1]};--d:${h[2]}" ${isOpen ? '' : 'disabled'} aria-label="Order ${i + 1}, ${s.name}${st ? `, ${st} stars` : ''}">
        <span class="disc"></span><span class="face">${i + 1}</span>${isOpen ? `<span class="st">${starText(st)}</span>` : ''}<span class="nm">${s.name}</span></button>`;
      pts.push({ x, y }); roadPts.push({ x, y, i });
    }
    y += 70;
  });
  const total = y + 40;
  // a smooth road through every node, drawn as a beaded gold wire
  const path = (ps: { x: number; y: number }[]) => {
    if (ps.length < 2) return '';
    let d = `M${ps[0].x.toFixed(1)} ${ps[0].y.toFixed(1)}`;
    for (let k = 0; k < ps.length - 1; k++) {
      const p0 = ps[Math.max(0, k - 1)], p1 = ps[k], p2 = ps[k + 1], p3 = ps[Math.min(ps.length - 1, k + 2)];
      const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
      const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
      d += `C${c1.x.toFixed(1)} ${c1.y.toFixed(1)} ${c2.x.toFixed(1)} ${c2.y.toFixed(1)} ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }
    return d;
  };
  const all = path(roadPts);
  const doneTo = roadPts.findIndex((p) => p.i === cur);
  const done = path(roadPts.slice(0, Math.max(1, doneTo + 1)));
  const lamps = `<defs><radialGradient id="lampG"><stop offset="0" stop-color="#ffcf8a" stop-opacity=".16"/><stop offset="1" stop-color="#ffcf8a" stop-opacity="0"/></radialGradient></defs>`
    + pts.filter((_, i) => starsOf(i) > 0).map((p) => `<circle cx="${p.x}" cy="${p.y}" r="54" fill="url(#lampG)"/>`).join('');
  inner.style.height = `${total}px`;
  inner.innerHTML = `<svg class="road" width="${W}" height="${total}" viewBox="0 0 ${W} ${total}">${lamps}<path class="groove" d="${all}"/><path class="wire" d="${all}"/><path class="wire done" d="${done}"/></svg>${html}`;
  inner.querySelectorAll<HTMLButtonElement>('.node').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); onPick(+b.dataset.i!); }));
  return { curY: pts[cur]?.y ?? 0, stars: totalStars() };
}

// ---------------------------------------------------------------- the cabinet
export function buildCabinet(inner: HTMLElement, onOpen: (i: number) => void) {
  let made = 0, html = '';
  CHAPTERS.forEach((ch, c) => {
    const rows = ['', ''];
    let got = 0;
    for (let j = 0; j < PER_CHAPTER; j++) {
      const i = c * PER_CHAPTER + j;
      const s = LEVELS[i];
      if (!s) break;
      const img = save.thumbs[s.id], st = starsOf(i);
      if (st) { made++; got++; }
      rows[j < PER_CHAPTER / 2 ? 0 : 1] += img
        ? `<button type="button" class="slot made" data-i="${i}" aria-label="${s.name}"><img src="${img}" alt=""><span class="st">${starText(st)}</span></button>`
        : st ? `<button type="button" class="slot empty" data-i="${i}" aria-label="${s.name}"><span class="num">${i + 1}</span><span class="st">${starText(st)}</span></button>`
          : `<div class="slot empty"><span class="num">${i + 1}</span></div>`;
    }
    html += `<div class="shelf"><div class="hd"><span class="n">${ch.name}</span><span class="c">${got} of ${PER_CHAPTER}</span></div>${rows.map((r) => `<div class="row">${r}</div>`).join('')}</div>`;
  });
  const note = made === 0 ? 'Every brooch you finish is kept here.' : made === LEVELS.length ? 'Every order, made by hand.' : 'Tap a brooch to look closer.';
  inner.innerHTML = `<div class="cabnote">${note}</div>${html}`;
  inner.querySelectorAll<HTMLButtonElement>('button.slot').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); onOpen(+b.dataset.i!); }));
  return made;
}

// ---------------------------------------------------------------- stand-in ad
/** Shows the stand-in for an ad and calls done when it is closed. */
export function showAd(kind: 'reward' | 'break', done: () => void) {
  const ad = document.getElementById('ad')!, close = document.getElementById('adClose') as HTMLButtonElement;
  const count = document.getElementById('adCount')!, arc = document.getElementById('adArc')!;
  document.getElementById('adTag')!.textContent = kind === 'reward' ? 'Advert · stokes the fire' : 'Advert';
  document.getElementById('adText')!.textContent = kind === 'reward'
    ? 'A rewarded video from the ad network plays here. Stay to the end to stoke the kiln.'
    : 'A short ad from the ad network plays here, between orders.';
  const secs = kind === 'reward' ? 5 : 4;
  const t0 = performance.now();
  close.disabled = true;
  ad.hidden = false;
  const tick = () => {
    const left = Math.max(0, secs - (performance.now() - t0) / 1000);
    count.textContent = left > 0 ? String(Math.ceil(left)) : '';
    arc.style.strokeDashoffset = String(94.25 * (1 - left / secs));
    if (left > 0) requestAnimationFrame(tick);
    else close.disabled = false;
  };
  tick();
  close.onclick = (e) => { e.stopPropagation(); ad.hidden = true; close.onclick = null; done(); };
}

export const plural = (n: number, w: string) => `${n === 1 ? 'one' : n < 4 ? WORDS[n] : n} ${w}${n === 1 ? '' : 's'}`;
