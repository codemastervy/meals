/**
 * Reading ingredient lines ("2 1/2 cups plain flour, sifted"), scaling them, merging them into one shopping
 * list, and sorting that list into supermarket aisles.
 */

export interface Ingredient {
  qty: number | null;
  unit: string | null;
  name: string;
  /** What was written after a comma or in brackets ("sifted", "or 400 g tin"). Not used for merging. */
  note: string;
}

const UNITS: Record<string, string> = {
  g: 'g', gram: 'g', grams: 'g', gm: 'g',
  kg: 'kg', kgs: 'kg', kilo: 'kg', kilos: 'kg', kilogram: 'kg', kilograms: 'kg',
  ml: 'ml', millilitre: 'ml', millilitres: 'ml', milliliter: 'ml', milliliters: 'ml',
  l: 'l', litre: 'l', litres: 'l', liter: 'l', liters: 'l',
  tsp: 'tsp', teaspoon: 'tsp', teaspoons: 'tsp',
  tbsp: 'tbsp', tablespoon: 'tbsp', tablespoons: 'tbsp', tbs: 'tbsp',
  cup: 'cup', cups: 'cup',
  can: 'can', cans: 'can', tin: 'can', tins: 'can',
  pack: 'pack', packs: 'pack', packet: 'pack', packets: 'pack',
  clove: 'clove', cloves: 'clove',
  bunch: 'bunch', bunches: 'bunch',
  slice: 'slice', slices: 'slice',
  pinch: 'pinch', handful: 'handful', handfuls: 'handful',
  head: 'head', heads: 'head', stalk: 'stalk', stalks: 'stalk', sprig: 'sprig', sprigs: 'sprig', piece: 'piece', pieces: 'piece',
};

const FRACTIONS: Record<string, number> = { '½': 0.5, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 0.25, '¾': 0.75, '⅛': 0.125 };

function readQty(s: string): [number | null, string] {
  const t = s.replace(/^(\d+),(\d{1,2})(?!\d)/, '$1.$2').replace(/([½⅓⅔¼¾⅛])/g, ' $1 ').replace(/\s+/g, ' ').trim();
  const range = '(?:\\s*(?:-|–|to)\\s*\\d+(?:[./]\\d+)?)?\\s*';
  const forms: [RegExp, (m: RegExpMatchArray) => number][] = [
    [new RegExp(`^(\\d+) (\\d+)/(\\d+)${range}`), (m) => Number(m[1]) + Number(m[2]) / Number(m[3])], // 1 1/2
    [new RegExp(`^(\\d+)/(\\d+)${range}`), (m) => Number(m[1]) / Number(m[2])], // 1/2
    [new RegExp(`^(\\d+) ([½⅓⅔¼¾⅛])${range}`), (m) => Number(m[1]) + FRACTIONS[m[2]!]!], // 1 ½
    [new RegExp(`^([½⅓⅔¼¾⅛])${range}`), (m) => FRACTIONS[m[1]!]!], // ½
    [new RegExp(`^(\\d+(?:\\.\\d+)?)${range}`), (m) => Number(m[1])], // 2, 2.5, 2-3
  ];
  for (const [re, val] of forms) {
    const m = t.match(re);
    if (m && Number.isFinite(val(m))) return [val(m), t.slice(m[0].length)];
  }
  return [null, s.trim()];
}

/** "2 cups plain flour, sifted" -> { qty: 2, unit: 'cup', name: 'plain flour', note: 'sifted' }. */
export function parseIngredient(line: string): Ingredient {
  const clean = line.replace(/^[-*•\s]+/, '').trim();
  // "2 x 400g cans tomatoes" is 800 g of tomatoes
  const multi = clean.match(/^(\d+)\s*[x×]\s*(\d.*)$/i);
  if (multi) {
    const each = parseIngredient(multi[2]!);
    if (each.qty !== null) return { ...each, qty: each.qty * Number(multi[1]), note: [`${multi[1]} × ${multi[2]!.match(/^[\d.,]+\s*\w*/)![0]}`, each.note].filter(Boolean).join('; ') };
  }
  let [qty, rest] = readQty(clean);
  // "400g", "2kg", "500ml" written without a space
  const glued = rest.match(/^([a-zA-Z]+)\b\.?\s*(.*)$/);
  let unit: string | null = null;
  // "cloves" on its own is the thing itself, not a unit with nothing after it
  if (glued && glued[2] && Object.hasOwn(UNITS, glued[1]!.toLowerCase())) {
    unit = UNITS[glued[1]!.toLowerCase()]!;
    rest = glued[2]!;
  }
  if (qty !== null && !unit) {
    const g2 = clean.match(/^\d+(?:\.\d+)?(g|kg|ml|l)\b\s*(.*)$/i);
    if (g2) {
      unit = UNITS[g2[1]!.toLowerCase()]!;
      rest = g2[2]!;
    }
  }
  if (unit && BASE[unit]) rest = rest.replace(/^(cans?|tins?|packs?|packets?|jars?|bottles?)\s+(?=\S)/i, ''); // "400g can chickpeas"
  rest = rest.replace(/^of\s+/i, '');
  let note = '';
  const bracket = rest.match(/\(([^)]*)\)/);
  if (bracket) {
    note = bracket[1]!.trim();
    rest = rest.replace(bracket[0], ' ');
  }
  const comma = rest.indexOf(',');
  if (comma >= 0) {
    note = [rest.slice(comma + 1).trim(), note].filter(Boolean).join('; ');
    rest = rest.slice(0, comma);
  }
  return { qty, unit, name: rest.replace(/\s+/g, ' ').trim().toLowerCase(), note };
}

/** Plurals and small spelling differences that should land on one line: "eggs" = "egg", "tomatoes" = "tomato". */
export function itemKey(name: string) {
  const plain = name.toLowerCase().normalize('NFC').replace(/\s+/g, ' ').trim();
  const key = plain
    .replace(/\b(fresh|large|small|medium|chopped|diced|sliced|finely|roughly|grated|minced|ripe)\b/g, '')
    .replace(/[^\p{L}\p{M} ]/gu, '')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (w.endsWith('oes') ? w.slice(0, -2) : w.endsWith('ies') ? w.slice(0, -3) + 'y' : w.endsWith('s') && !w.endsWith('ss') && w.length > 3 ? w.slice(0, -1) : w))
    .join(' ');
  return key || plain; // nothing but "chopped", or a name made of numbers
}

/** Units that convert into one another, as [base unit, factor]. */
const BASE: Record<string, [string, number]> = { g: ['g', 1], kg: ['g', 1000], ml: ['ml', 1], l: ['ml', 1000], tsp: ['ml', 5], tbsp: ['ml', 15], cup: ['ml', 250] };

export interface ListItem {
  key: string;
  name: string;
  /** Amounts that couldn't be added together stay separate: "500 g + 1 pack". */
  amounts: { qty: number | null; unit: string | null }[];
  aisle: Aisle;
  /** Which meals it's for. */
  for: string[];
}

/** Comes out of the tap, so it's never shopping. */
const TAP = /^((hot|cold|warm|boiling|tap|iced?) )*(water|ice|ice cubes?)$/;

export function merge(lines: { ing: Ingredient; scale: number; meal: string }[], aisles: Record<string, Aisle> = {}): ListItem[] {
  const by = new Map<string, ListItem>();
  for (const { ing, scale, meal } of lines) {
    if (!ing.name || TAP.test(ing.name)) continue;
    const key = itemKey(ing.name);
    const item = by.get(key) ?? { key, name: ing.name, amounts: [], aisle: aisles[key] ?? aisleOf(ing.name), for: [] };
    if (!item.for.includes(meal)) item.for.push(meal);
    const qty = ing.qty === null ? null : ing.qty * scale;
    const base = ing.unit ? BASE[ing.unit] : undefined;
    const same = item.amounts.find((a) => {
      if (qty === null || a.qty === null) return a.qty === null && qty === null && a.unit === ing.unit;
      if (a.unit === ing.unit) return true;
      const b = a.unit ? BASE[a.unit] : undefined;
      return !!(base && b && base[0] === b[0]);
    });
    if (!same) item.amounts.push({ qty, unit: ing.unit });
    else if (qty !== null && same.qty !== null) {
      if (same.unit === ing.unit) same.qty += qty;
      else {
        // convert both to the base unit, then pick a tidy unit
        const total = same.qty * BASE[same.unit!]![1] + qty * base![1];
        Object.assign(same, tidy(total, base![0]));
      }
    }
    by.set(key, item);
  }
  return [...by.values()].sort((a, b) => AISLES.indexOf(a.aisle) - AISLES.indexOf(b.aisle) || a.name.localeCompare(b.name));
}

function tidy(total: number, base: string): { qty: number; unit: string } {
  if (base === 'g') return total >= 1000 ? { qty: total / 1000, unit: 'kg' } : { qty: total, unit: 'g' };
  return total >= 1000 ? { qty: total / 1000, unit: 'l' } : { qty: total, unit: 'ml' };
}

const NICE: [number, string][] = [
  [0.25, '¼'],
  [1 / 3, '⅓'],
  [0.5, '½'],
  [2 / 3, '⅔'],
  [0.75, '¾'],
];
/** 1.5 -> "1½", 0.333 -> "⅓", 2.4 -> "2.4". */
export function fmtQty(n: number): string {
  const whole = Math.floor(n);
  const frac = n - whole;
  if (whole === 0 && n < 0.1) return String(Number(n.toPrecision(1)));
  if (frac < 0.02) return String(whole);
  const near = NICE.find(([v]) => Math.abs(v - frac) < 0.03);
  if (near) return `${whole || ''}${near[1]}`;
  return String(Math.round(n * 10) / 10);
}

export function fmtAmounts(item: ListItem): string {
  return item.amounts
    .filter((a) => a.qty !== null)
    .map((a) => (a.unit === 'g' || a.unit === 'ml' ? { ...a, ...tidy(a.qty!, a.unit) } : a))
    .map((a) => `${fmtQty(a.qty!)}${a.unit ? (['g', 'kg', 'ml', 'l'].includes(a.unit) ? '' : ' ') + a.unit + (a.qty! > 1 && !['g', 'kg', 'ml', 'l', 'tsp', 'tbsp'].includes(a.unit) ? (/ch$/.test(a.unit) ? 'es' : 's') : '') : ''}`)
    .join(' + ');
}

export const AISLES = ['Fruit & veg', 'Meat & fish', 'Dairy & eggs', 'Bakery', 'Pantry', 'Spices & sauces', 'Frozen', 'Drinks', 'Other'] as const;
export type Aisle = (typeof AISLES)[number];

const AISLE_WORDS: [Aisle, RegExp][] = [
  ['Frozen', /\bfrozen\b|ice cream|^peas$/],
  // things named after something from another aisle: "eggplant", "peanut butter", "coconut milk"
  ['Fruit & veg', /\b(eggplant|butternut|butter lettuce|green bean|runner bean|snow pea|sugar snap|(red|green|yellow|orange) peppers?|chives?)/],
  ['Bakery', /\b(hamburger|burger|hot ?dog) (bun|roll)/],
  ['Pantry', /\b(chickpea|split pea|(peanut|almond|cashew|nut) butter|coconut (milk|cream|oil)|condensed milk|evaporated milk|egg noodle|corn ?flour|cornstarch|corn chip|potato chip|cream of tartar|((tinned|canned|crushed) .*)?tomato (paste|puree|passata)|passata|(tinned|canned|crushed) )/],
  ['Dairy & eggs', /\b(soy|almond|oat|rice) milk/],
  ['Spices & sauces', /\b(garlic|onion|ginger|mustard) (powder|granules)|\bdried (herb|basil|mint|parsley|coriander)|\bcloves?$/],
  ['Spices & sauces', /\b(salt|pepper|cumin|paprika|turmeric|garam|masala|chilli flakes|oregano|thyme|cinnamon|curry powder|stock|soy|sauce|ketchup|mustard|vinegar|mayo|mayonnaise|honey|spice|seasoning|bay lea)/],
  ['Meat & fish', /\b(chicken|beef|mince|lamb|pork|bacon|ham|sausage|steak|fish|salmon|tuna|prawn|shrimp|turkey|chorizo)/],
  ['Dairy & eggs', /\b(milk|cheese|butter|yoghurt|yogurt|cream|egg|paneer|feta|parmesan|mozzarella|ghee)/],
  ['Bakery', /\b(bread|bun|roll|wrap|tortilla|pita|naan|bagel|croissant)/],
  ['Fruit & veg', /\b(onion|garlic|tomato|potato|kumara|carrot|capsicum|pepper|lettuce|spinach|kale|broccoli|cauliflower|cabbage|courgette|zucchini|mushroom|celery|cucumber|avocado|lemon|lime|apple|banana|orange|berr|ginger|coriander|parsley|basil|mint|chilli|spring onion|leek|pumpkin|corn|bean sprout|herb)/],
  ['Drinks', /\b(juice|coffee|tea|soda|water|wine|beer)\b/],
  ['Pantry', /\b(flour|sugar|rice|pasta|noodle|spaghetti|oil|oats|lentil|chickpea|bean|tinned|can|coconut|stock|cereal|bak|yeast|cocoa|chocolate|nut|seed|raisin|dal|quinoa|couscous)/],
];

export function aisleOf(name: string): Aisle {
  const n = name.toLowerCase();
  // "black pepper" is a spice, a "red pepper" a vegetable
  if (/\b(black|white|ground) pepper\b/.test(n) || n === 'pepper') return 'Spices & sauces';
  for (const [a, re] of AISLE_WORDS) if (re.test(n)) return a;
  return 'Other';
}
