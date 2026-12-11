// Everything the game remembers between visits, in one localStorage key.
// Stars per order, a small picture of each finished brooch for the cabinet,
// which lessons were shown, the ad counter, the settings and Remove ads.

import { LEVELS } from './levels';

export const CHAPTERS = [
  { name: 'The Bazaar', place: 'Anarkali, by lamplight', first: 0, idea: 'Laps, coats and the kiln' },
  { name: 'The Haveli', place: 'An old house with carved windows', first: 10, idea: 'Gold leaf' },
  { name: 'The Shahi Court', place: 'The hall of audience', first: 20, idea: 'Matched pairs and coat totals' },
];
export const PER_CHAPTER = 10;
export const GATE = 15;           // stars needed from the chapter before to open the next one
export const AD_EVERY = 2;        // a between-orders ad every 2 finished orders, from chapter 2 on

const KEY = 'sj-kiln-save';
const OLD_KEY = 'sj-kiln-stars';

interface SaveData {
  stars: Record<string, number>;
  thumbs: Record<string, string>;
  lessons: string[];
  wins: number;            // finished orders from chapter 2 on, for the ad cadence
  sound: boolean;
  haptics: boolean;
  noAds: boolean;           // bought Remove ads: no between-orders ads
}

function load(): SaveData {
  const base: SaveData = { stars: {}, thumbs: {}, lessons: [], wins: 0, sound: true, haptics: true, noAds: false };
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...base, ...JSON.parse(raw) };
    const old = localStorage.getItem(OLD_KEY);   // stars from the ten-order sketch
    if (old) base.stars = JSON.parse(old);
  } catch { /* private mode or bad data: start fresh */ }
  return base;
}

export const save = load();

export function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(save)); }
  catch {
    // pictures are the big part; drop them before giving up
    try { save.thumbs = {}; localStorage.setItem(KEY, JSON.stringify(save)); } catch { /* full */ }
  }
}

export const starsOf = (i: number) => save.stars[LEVELS[i].id] ?? 0;
export const chapterOf = (i: number) => Math.floor(i / PER_CHAPTER);
export function chapterStars(c: number) {
  let n = 0;
  for (let i = c * PER_CHAPTER; i < (c + 1) * PER_CHAPTER && i < LEVELS.length; i++) n += starsOf(i);
  return n;
}
export const totalStars = () => LEVELS.reduce((n, _, i) => n + starsOf(i), 0);

/** A chapter opens when the one before has GATE stars and its last order is done. */
export function chapterOpen(c: number): boolean {
  if (c === 0) return true;
  return chapterOpen(c - 1) && starsOf(c * PER_CHAPTER - 1) > 0 && chapterStars(c - 1) >= GATE;
}

/** Orders open one after another, inside an open chapter. */
export function orderOpen(i: number) {
  if (i === 0) return true;
  const c = chapterOf(i);
  if (!chapterOpen(c)) return false;
  return i % PER_CHAPTER === 0 ? true : starsOf(i - 1) > 0;
}

/** The order the Continue button starts: the first open one without stars, else the last open one. */
export function nextOrder() {
  let last = 0;
  for (let i = 0; i < LEVELS.length; i++) {
    if (!orderOpen(i)) break;
    if (starsOf(i) === 0) return i;
    last = i;
  }
  return last;
}

/** Records a finished order. Returns true the first time it is finished. */
export function recordWin(i: number, stars: number) {
  const id = LEVELS[i].id;
  const first = !save.stars[id];
  if ((save.stars[id] ?? 0) < stars) save.stars[id] = stars;
  if (chapterOf(i) >= 1) save.wins += 1;
  persist();
  return first;
}

export function setThumb(i: number, url: string) {
  save.thumbs[LEVELS[i].id] = url;
  persist();
}

export function lessonSeen(id: string) { return save.lessons.includes(id); }
export function markLesson(id: string) { if (!lessonSeen(id)) { save.lessons.push(id); persist(); } }

export function resetProgress() {
  save.stars = {}; save.thumbs = {}; save.lessons = []; save.wins = 0;
  persist();
  try { localStorage.removeItem(OLD_KEY); } catch { /* nothing */ }
}
