// The first ten orders. Each one adds one idea. Rings are listed from the
// first petal to the last ('b' big, 's' small); the stone ring comes after.
// headings[k] is the direction from ring k to ring k+1, in degrees, with 0
// pointing right and 90 pointing down. Rings turn clockwise.

export type Hue = 'jade' | 'turquoise' | 'ruby' | 'saffron' | 'ivory' | 'rose';

export interface LevelSpec {
  id: string;
  name: string;
  line: string;          // the customer's order, as they would say it
  teach: string;         // the one idea this order teaches
  rings: string;         // petals, 'b' or 's'
  headings: number[];
  period: number;        // seconds per big lap
  lead: number;          // seconds from the start to the first meeting
  drain: number;         // kiln heat lost per second (0: no kiln heat yet)
  heat0?: number;        // heat at the start, 100 if left out
  targets?: number[];    // exact coats per petal
  pick?: { n: number; deep: number; rest: number; fixed?: Record<number, number> };
  gold: number;          // gold beads needed for the third star
  hues: Hue[];
  shift?: [number, number];
}

export const LEVELS: LevelSpec[] = [
  {
    id: 'first-coat', name: 'First Coat',
    line: 'A small pin for my daughter. Light colours.',
    teach: 'Tap when the rings meet to pass the spark on.',
    rings: 'bbb', headings: [300, 0, 60],
    period: 2.8, lead: 2.0, drain: 0,
    targets: [1, 1, 1], gold: 3, hues: ['jade', 'turquoise', 'jade'],
  },
  {
    id: 'one-more-lap', name: 'One More Lap',
    line: 'Make the middle petal richer than the others.',
    teach: 'Let a meeting pass and the spark rides another lap: one more coat.',
    rings: 'bbb', headings: [0, 300, 30],
    period: 2.7, lead: 2.0, drain: 0,
    targets: [1, 2, 1], gold: 3, hues: ['turquoise', 'ruby', 'turquoise'],
  },
  {
    id: 'three-shades', name: 'Three Shades',
    line: 'Pale, deep, rich, in that order. Then pale again.',
    teach: 'Three coats is the deepest shade a petal can take.',
    rings: 'bbbb', headings: [300, 0, 60, 120],
    period: 2.6, lead: 1.9, drain: 0,
    targets: [1, 3, 2, 1], gold: 4, hues: ['saffron', 'ruby', 'ruby', 'saffron'],
  },
  {
    id: 'dont-burn-it', name: 'Do Not Burn It',
    line: 'Deep jade on every petal. Not one crack.',
    teach: 'A fourth lap burns the enamel. Tap on the third meeting at the latest.',
    rings: 'bbbb', headings: [0, 300, 240, 180],
    period: 2.5, lead: 1.8, drain: 0,
    targets: [3, 3, 3, 3], gold: 4, hues: ['jade', 'jade', 'jade', 'jade'],
  },
  {
    id: 'kiln-cools', name: 'The Kiln Cools',
    line: 'Two rich petals for a wedding guest, by tonight.',
    teach: 'The kiln loses heat every second. Every extra lap costs heat.',
    rings: 'bbbbb', headings: [0, 30, 90, 150, 210],
    period: 2.5, lead: 1.8, drain: 6.4,
    targets: [1, 2, 1, 2, 1], gold: 4, hues: ['ivory', 'ruby', 'ivory', 'ruby', 'ivory'],
  },
  {
    id: 'gold-heat', name: 'Gold Keeps It Hot',
    line: 'Eid brooch. Deep at both ends, rich in the middle.',
    teach: 'A tap right on the meeting sets a gold bead and warms the kiln more.',
    rings: 'bbbbb', headings: [0, 300, 240, 180, 150],
    period: 2.4, lead: 1.7, drain: 5.4,
    targets: [3, 2, 2, 2, 3], gold: 4, hues: ['turquoise', 'saffron', 'saffron', 'saffron', 'turquoise'],
  },
  {
    id: 'little-wheels', name: 'Little Wheels',
    line: 'Rose buds, two of them deep.',
    teach: 'A small ring turns twice for every big lap, so waiting pours two coats.',
    rings: 'bsbsb', headings: [0, 300, 270, 210, 150],
    period: 2.4, lead: 1.7, drain: 6.0,
    targets: [2, 3, 1, 3, 1], gold: 4, hues: ['jade', 'rose', 'jade', 'rose', 'jade'],
  },
  {
    id: 'your-choice', name: 'Your Choice',
    line: 'Any two petals deep, the rest pale. You choose.',
    teach: 'Choose which petals to deepen. Some cost less heat than others.',
    rings: 'bsbsb', headings: [0, 60, 90, 150, 210],
    period: 2.3, lead: 1.7, drain: 8.6,
    pick: { n: 2, deep: 3, rest: 1 }, gold: 4, hues: ['ruby', 'saffron', 'ruby', 'saffron', 'ruby'],
  },
  {
    id: 'bridal-set', name: 'Bridal Set',
    line: 'Deep ruby at the start, and two more deep petals. Your pick.',
    teach: 'Some petals are fixed by the order, the rest are your call.',
    rings: 'bsbbsb', headings: [0, 300, 270, 210, 150, 150],
    period: 2.2, lead: 1.6, drain: 7.2,
    pick: { n: 2, deep: 3, rest: 1, fixed: { 0: 3 } }, gold: 5, hues: ['ruby', 'ivory', 'jade', 'jade', 'ivory', 'jade'],
  },
  {
    id: 'nawab', name: "The Nawab's Brooch",
    line: 'Every shade in the right place. He will check.',
    teach: 'Everything at once. Earn heat early, spend it on the deep petals.',
    rings: 'bsbsbsb', headings: [0, 300, 300, 240, 180, 180, 120],
    period: 2.1, lead: 1.6, drain: 7.0,
    targets: [2, 3, 1, 3, 2, 1, 3], gold: 6, hues: ['turquoise', 'ruby', 'turquoise', 'saffron', 'turquoise', 'ruby', 'turquoise'],
  },
];
