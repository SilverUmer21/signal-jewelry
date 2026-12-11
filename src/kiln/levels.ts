// Thirty orders in three chapters. Each one adds one idea. Rings are listed from the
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
  targets?: number[];    // exact coats per petal, 0 for any shade
  leaf?: number[];       // gold leaf petals: the spark must leave them with a gold tap
  pairs?: [number, number][];  // matched pairs: both petals end with the same coats
  total?: number;        // the coats on the whole brooch must add up to this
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
    targets: [1, 2, 1], gold: 3, hues: ['jade', 'jade', 'jade'],
  },
  {
    id: 'three-shades', name: 'Three Shades',
    line: 'Pale, deep, rich, in that order. Then pale again.',
    teach: 'Three coats is the deepest shade a petal can take.',
    rings: 'bbbb', headings: [300, 0, 60, 120],
    period: 2.6, lead: 1.9, drain: 0,
    targets: [1, 3, 2, 1], gold: 4, hues: ['ruby', 'ruby', 'ruby', 'ruby'],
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
    targets: [1, 2, 1, 2, 1], gold: 4, hues: ['turquoise', 'ruby', 'turquoise', 'ruby', 'turquoise'],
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
    pick: { n: 2, deep: 3, rest: 1, fixed: { 0: 3 } }, gold: 5, hues: ['ruby', 'saffron', 'jade', 'jade', 'saffron', 'jade'],
  },
  {
    id: 'nawab', name: "The Nawab's Brooch",
    line: 'Every shade in the right place. He will check.',
    teach: 'Everything at once. Earn heat early, spend it on the deep petals.',
    rings: 'bsbsbsb', headings: [0, 300, 300, 240, 180, 180, 120],
    period: 2.1, lead: 1.6, drain: 7.0,
    targets: [2, 3, 1, 3, 2, 1, 3], gold: 6, hues: ['turquoise', 'ruby', 'turquoise', 'saffron', 'turquoise', 'ruby', 'turquoise'],
  },
  // ------------------------------------------------ chapter 2: the haveli (gold leaf)
  {
    id: 'gold-leaf', name: 'Gold Leaf',
    line: 'Gild the second petal for my mother. Gold, mind you.',
    teach: 'A gold leaf petal must be left with a gold tap, right as the rings touch.',
    rings: 'bbbb', headings: [30, 90, 150, 240],
    period: 2.6, lead: 1.9, drain: 0,
    targets: [1, 2, 1, 1], leaf: [1], gold: 4, hues: ['turquoise', 'saffron', 'turquoise', 'turquoise'],
  },
  {
    id: 'leaf-on-deep', name: 'Leaf on the Deep',
    line: 'One deep petal in the middle, with gold leaf on it.',
    teach: 'Wait for the coats first, then leave with a gold tap.',
    rings: 'bbbbb', headings: [270, 0, 0, 90, 150],
    period: 2.5, lead: 1.8, drain: 4.4,
    targets: [1, 2, 3, 2, 1], leaf: [2], gold: 4, hues: ['jade', 'jade', 'ruby', 'jade', 'jade'],
  },
  {
    id: 'twin-leaves', name: 'Twin Leaves',
    line: 'Two gilt petals, one at each end of the spray.',
    teach: 'Gold taps warm the kiln. Leaf petals pay you back in heat.',
    rings: 'bsbbs', headings: [90, 150, 210, 240, 330],
    period: 2.5, lead: 1.8, drain: 5.3,
    targets: [2, 1, 3, 1, 3], leaf: [0, 3], gold: 4, hues: ['saffron', 'turquoise', 'ruby', 'saffron', 'turquoise'],
  },
  {
    id: 'small-leaf', name: 'Small Leaf',
    line: 'Gild the little wheels, and make them deep.',
    teach: 'A small ring meets twice as often. Count its laps.',
    rings: 'bsbsb', headings: [120, 180, 210, 300, 330],
    period: 2.4, lead: 1.8, drain: 6.7,
    targets: [1, 3, 2, 3, 1], leaf: [1, 3], gold: 4, hues: ['jade', 'rose', 'jade', 'rose', 'jade'],
  },
  {
    id: 'jharokha', name: 'Jharokha',
    line: 'Like my window: two deep panes, the rest pale. Gild the third.',
    teach: 'Your pick again, with gold leaf on top.',
    rings: 'bsbbsb', headings: [0, 30, 90, 120, 180, 270],
    period: 2.4, lead: 1.8, drain: 7.2,
    pick: { n: 2, deep: 3, rest: 1 }, leaf: [2], gold: 5, hues: ['turquoise', 'ruby', 'saffron', 'turquoise', 'ruby', 'turquoise'],
  },
  {
    id: 'lamp-oil', name: 'Lamp Oil',
    line: 'Four gilt lamps, two of them rich. It must glow.',
    teach: 'Lots of leaf means lots of gold taps. That keeps the fire high.',
    rings: 'bbbbbb', headings: [60, 120, 150, 210, 300, 270],
    period: 2.3, lead: 1.7, drain: 8.2,
    targets: [1, 2, 1, 1, 2, 1], leaf: [0, 1, 3, 4], gold: 5, hues: ['saffron', 'ruby', 'saffron', 'saffron', 'ruby', 'saffron'],
  },
  {
    id: 'basant', name: 'Basant',
    line: 'For the kite festival. Rich first, gold on the second, two more deep.',
    teach: 'Fixed petals, free petals and gold leaf in one order.',
    rings: 'bsbsbs', headings: [120, 210, 180, 270, 300, 30],
    period: 2.3, lead: 1.7, drain: 7.4,
    pick: { n: 2, deep: 3, rest: 1, fixed: { 0: 2 } }, leaf: [1], gold: 5, hues: ['saffron', 'jade', 'saffron', 'jade', 'saffron', 'jade'],
  },
  {
    id: 'mehndi-night', name: 'Mehndi Night',
    line: 'Deep green in the middle and at the end. Gild both ends.',
    teach: 'The last tap sets the stone. It can be a gold one too.',
    rings: 'bbsbb', headings: [60, 150, 120, 210, 300],
    period: 2.25, lead: 1.7, drain: 6.4,
    targets: [2, 1, 3, 1, 3], leaf: [0, 4], gold: 4, hues: ['jade', 'saffron', 'jade', 'saffron', 'jade'],
  },
  {
    id: 'fountain', name: 'Courtyard Fountain',
    line: 'Three deep, three pale, and gold leaf at the start and the middle.',
    teach: 'Find the three cheapest petals to deepen.',
    rings: 'bsbsbs', headings: [150, 240, 210, 300, 330, 60],
    period: 2.2, lead: 1.7, drain: 8.7,
    pick: { n: 3, deep: 3, rest: 1 }, leaf: [0, 3], gold: 5, hues: ['turquoise', 'jade', 'turquoise', 'jade', 'turquoise', 'jade'],
  },
  {
    id: 'begum', name: "The Begum's Locket",
    line: 'Every petal as I say, and the gold where I say. Do not keep me waiting.',
    teach: 'Everything from the haveli at once.',
    rings: 'bsbsbsb', headings: [90, 30, 30, 330, 270, 270, 210],
    period: 2.15, lead: 1.6, drain: 7.4,
    targets: [2, 3, 1, 1, 3, 3, 2], leaf: [0, 3, 6], gold: 6, hues: ['ruby', 'saffron', 'ruby', 'saffron', 'ruby', 'saffron', 'ruby'],
  },
  // ------------------------------------------------ chapter 3: the shahi court (matched pairs)
  {
    id: 'earrings', name: 'Matched Earrings',
    line: 'Petals with the same mark must match. Make the first one rich.',
    teach: 'Matching marks mean matching coats. Any shade, as long as they are the same.',
    rings: 'bbbb', headings: [120, 180, 240, 330],
    period: 2.6, lead: 1.9, drain: 0,
    targets: [2, 0, 0, 0], pairs: [[0, 3], [1, 2]], gold: 4, hues: ['ruby', 'turquoise', 'turquoise', 'ruby'],
  },
  {
    id: 'mirror', name: 'Mirror Image',
    line: 'The left side must mirror the right. Deep on the outside.',
    teach: 'Read the marks before the spark moves.',
    rings: 'bsbsb', headings: [300, 0, 30, 120, 150],
    period: 2.5, lead: 1.8, drain: 4.1,
    targets: [3, 0, 2, 0, 0], pairs: [[0, 4], [1, 3]], gold: 4, hues: ['jade', 'rose', 'saffron', 'rose', 'jade'],
  },
  {
    id: 'by-the-coat', name: 'By the Coat',
    line: 'I pay for eight coats of enamel. Not seven, not nine.',
    teach: 'Count the coats. Small rings give two for one wait.',
    rings: 'bsbb', headings: [90, 180, 210, 300],
    period: 2.5, lead: 1.8, drain: 5.9,
    targets: [0, 0, 0, 0], total: 8, gold: 4, hues: ['turquoise', 'ruby', 'turquoise', 'turquoise'],
  },
  {
    id: 'set-of-four', name: 'Set of Four',
    line: 'Two matched pairs, a pale middle, nine coats in all.',
    teach: 'More than one way works. One of them is cheaper.',
    rings: 'bsbbs', headings: [0, 60, 120, 150, 240],
    period: 2.4, lead: 1.8, drain: 7.4,
    targets: [0, 0, 1, 0, 0], pairs: [[0, 3], [1, 4]], total: 9, gold: 4, hues: ['saffron', 'jade', 'ruby', 'saffron', 'jade'],
  },
  {
    id: 'court-jeweller', name: 'Court Jeweller',
    line: 'Gild the deep middle. Match the pairs. Eleven coats.',
    teach: 'Pairs, totals and gold leaf together.',
    rings: 'bbsbb', headings: [240, 330, 300, 30, 120],
    period: 2.4, lead: 1.8, drain: 4.8,
    targets: [0, 0, 3, 0, 0], pairs: [[0, 4], [1, 3]], leaf: [2], total: 11, gold: 4, hues: ['turquoise', 'saffron', 'ruby', 'saffron', 'turquoise'],
  },
  {
    id: 'two-sets', name: 'Two Sets',
    line: 'Three matched pairs for the twins. Twelve coats.',
    teach: 'Some pairs cost more to deepen than others.',
    rings: 'bsbsbs', headings: [300, 30, 0, 90, 120, 210],
    period: 2.35, lead: 1.7, drain: 5.9,
    targets: [0, 0, 0, 0, 0, 0], pairs: [[0, 2], [1, 5], [3, 4]], total: 12, gold: 5, hues: ['rose', 'jade', 'rose', 'saffron', 'saffron', 'jade'],
  },
  {
    id: 'diwan', name: 'Diwan-e-Khas',
    line: 'Thirteen coats for the hall of audience. Gild the first and fourth.',
    teach: 'A big total. Spend your waits where they pour the most.',
    rings: 'bsbbsb', headings: [300, 330, 30, 60, 120, 210],
    period: 2.3, lead: 1.7, drain: 5.8,
    targets: [0, 0, 0, 0, 0, 0], leaf: [0, 3], total: 13, gold: 5, hues: ['ruby', 'turquoise', 'ruby', 'ruby', 'turquoise', 'ruby'],
  },
  {
    id: 'peacock', name: 'The Peacock Fan',
    line: 'A fan that folds in half and matches. Twelve coats, gold in the middle.',
    teach: 'Every petal has a partner.',
    rings: 'bbbbbb', headings: [240, 300, 330, 30, 120, 90],
    period: 2.25, lead: 1.7, drain: 5.2,
    targets: [0, 0, 0, 0, 0, 0], pairs: [[0, 5], [1, 4], [2, 3]], leaf: [2, 3], total: 12, gold: 5, hues: ['turquoise', 'jade', 'saffron', 'saffron', 'jade', 'turquoise'],
  },
  {
    id: 'vizier', name: "The Vizier's Test",
    line: 'He wants to see if you can count. Match, gild, and give him thirteen.',
    teach: 'Plan the whole brooch before the first tap.',
    rings: 'bbsbbsb', headings: [120, 90, 30, 0, 330, 270, 240],
    period: 2.2, lead: 1.7, drain: 8.6,
    targets: [0, 0, 0, 1, 0, 0, 0], pairs: [[0, 6], [1, 4], [2, 5]], leaf: [3], total: 13, gold: 6, hues: ['jade', 'ruby', 'saffron', 'turquoise', 'ruby', 'saffron', 'jade'],
  },
  {
    id: 'shahi', name: 'The Shahi Brooch',
    line: 'For the emperor. Pairs, gold and fifteen coats. Nothing less.',
    teach: 'The last order. Everything you have learned.',
    rings: 'bsbsbsb', headings: [180, 120, 120, 60, 0, 0, 300],
    period: 2.15, lead: 1.6, drain: 8.2,
    targets: [0, 0, 0, 0, 0, 0, 0], pairs: [[0, 6], [1, 5], [2, 4]], leaf: [3], total: 15, gold: 6, hues: ['ruby', 'saffron', 'turquoise', 'jade', 'turquoise', 'saffron', 'ruby'],
  },
];
