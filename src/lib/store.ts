import { AISLES, fmtAmounts, parseIngredient, type Aisle, type ListItem } from './ingredients';
import { usePersisted } from './persist';

export interface Recipe {
  id: string;
  name: string;
  serves: number;
  /** One ingredient per line. */
  ingredients: string;
  method: string;
  tags: string[];
  link: string;
  /** Suggested more often. */
  favourite?: boolean;
}

export interface PlanEntry {
  id: string;
  recipeId: string | null;
  /** Free text for things without a recipe: "Takeaway", "Leftovers". */
  note: string;
  serves: number;
}

export interface Data {
  version: 1;
  recipes: Recipe[];
  /** "YYYY-MM-DD" -> meals that day. */
  plan: Record<string, PlanEntry[]>;
  /** Shopping list state per week (keyed by the week's first day). */
  lists: Record<string, { checked: string[]; have: string[]; extras: { id: string; text: string; done: boolean }[]; got?: Record<string, string> }>;
  settings: {
    people: number;
    weekStart: 0 | 1;
    /** Item keys always in the cupboard (salt, oil), left off every list. */
    always?: string[];
    /** Bought every week whatever's planned, one per line. */
    usuals?: string;
    /** Item key -> the aisle you moved it to. */
    aisles?: Record<string, Aisle>;
  };
}

const KEY = 'meals.v1';
export type List = Data['lists'][string];
export const emptyList = (): List => ({ checked: [], have: [], extras: [] });

export function empty(): Data {
  return { version: 1, recipes: [], plan: {}, lists: {}, settings: { people: 4, weekStart: 1 } };
}

const text = (x: unknown) => (typeof x === 'string' ? x : '');
const strings = (x: unknown) => (Array.isArray(x) ? x.filter((i): i is string => typeof i === 'string') : []);
const obj = (x: unknown): Record<string, unknown> => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
const whole = (x: unknown, or: number, max: number) => (typeof x === 'number' && x >= 1 && x <= max ? Math.round(x) : or);
export const isDay = (k: string) => /^\d{4}-\d{2}-\d{2}$/.test(k) && dayKey(fromKey(k)) === k;
/** Links are opened with a click, so only real web addresses are kept. */
export const safeLink = (x: unknown) => (/^https?:\/\//i.test(text(x)) ? text(x) : '');

/** Checks a backup (or what's stored). Small gaps are filled in; a damaged recipe stops it, with a readable error. */
export function validate(x: unknown): Data {
  const d = obj(x);
  if (!Array.isArray(d.recipes) || !d.plan || typeof d.plan !== 'object') throw new Error("That file isn't a Meals backup.");
  const recipes = (d.recipes as Partial<Recipe>[]).map((r): Recipe => {
    if (typeof r?.id !== 'string' || typeof r.name !== 'string' || typeof r.ingredients !== 'string') throw new Error('A recipe in that file is damaged.');
    return { id: r.id, name: r.name, serves: whole(r.serves, 4, 100), ingredients: r.ingredients, method: text(r.method), tags: strings(r.tags), link: safeLink(r.link), ...(r.favourite === true ? { favourite: true } : {}) };
  });
  const s = obj(d.settings);
  const aisles = Object.fromEntries(Object.entries(obj(s.aisles)).filter((e): e is [string, Aisle] => AISLES.includes(e[1] as Aisle)));
  const plan = Object.fromEntries(
    Object.entries(obj(d.plan))
      .filter(([k, v]) => isDay(k) && Array.isArray(v))
      .map(([k, v]) => [k, (v as Partial<PlanEntry>[]).filter((e) => typeof e?.id === 'string').map((e): PlanEntry => ({ id: e.id!, recipeId: typeof e.recipeId === 'string' ? e.recipeId : null, note: text(e.note), serves: whole(e.serves, 4, 100) }))]),
  );
  const lists = Object.fromEntries(
    Object.entries(obj(d.lists))
      .filter(([k]) => isDay(k))
      .map(([k, v]): [string, List] => {
        const l = obj(v);
        const extras = (Array.isArray(l.extras) ? l.extras : []).filter((e) => typeof e?.id === 'string' && typeof e.text === 'string').map((e) => ({ id: e.id as string, text: e.text as string, done: e.done === true }));
        const got = Object.fromEntries(Object.entries(obj(l.got)).filter((e): e is [string, string] => typeof e[1] === 'string'));
        return [k, { checked: strings(l.checked), have: strings(l.have), extras, ...(Object.keys(got).length ? { got } : {}) }];
      }),
  );
  return {
    version: 1,
    recipes,
    plan,
    lists,
    settings: { people: whole(s.people, 4, 30), weekStart: s.weekStart === 0 ? 0 : 1, ...(strings(s.always).length ? { always: strings(s.always) } : {}), ...(text(s.usuals) ? { usuals: text(s.usuals) } : {}), ...(Object.keys(aisles).length ? { aisles } : {}) },
  };
}

export const useData = () => usePersisted(KEY, validate, empty);

export function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- dates (local calendar days) ----------

export const dayKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const fromKey = (k: string) => {
  const [y, m, d] = k.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d);
};
export const addDays = (k: string, n: number) => {
  const d = fromKey(k);
  d.setDate(d.getDate() + n);
  return dayKey(d);
};
/** First day of the week containing `k`. */
export function weekOf(k: string, weekStart: 0 | 1) {
  const d = fromKey(k);
  return addDays(k, -((d.getDay() - weekStart + 7) % 7));
}
export const weekDays = (start: string) => Array.from({ length: 7 }, (_, i) => addDays(start, i));

// ---------- suggestions ----------

/** The latest day each recipe is planned for, worked out from the plan so that taking a meal off takes this back too. */
export function lastPlanned(plan: Data['plan']): Map<string, string> {
  const last = new Map<string, string>();
  for (const [day, entries] of Object.entries(plan)) for (const e of entries) if (e.recipeId && day > (last.get(e.recipeId) ?? '')) last.set(e.recipeId, day);
  return last;
}

/** Recipes for empty days: ones not had for longest first, favourites a couple of weeks sooner, no repeats in the week, a little randomness. */
export function suggest(recipes: Recipe[], usedThisWeek: Set<string>, n: number, last: Map<string, string>, rand = Math.random): Recipe[] {
  const DAY = 86_400_000;
  return recipes
    .filter((r) => !usedThisWeek.has(r.id))
    .map((r) => ({ r, s: (last.has(r.id) ? Date.parse(last.get(r.id)!) : 0) + rand() * 5 * DAY - (r.favourite ? 14 * DAY : 0) }))
    .sort((a, b) => a.s - b.s)
    .slice(0, n)
    .map((x) => x.r);
}

// ---------- changes ----------

export function moveEntry(plan: Data['plan'], id: string, from: string, to: string): Data['plan'] {
  const e = plan[from]?.find((x) => x.id === id);
  return !e || from === to ? plan : { ...plan, [from]: plan[from]!.filter((x) => x.id !== id), [to]: [...(plan[to] ?? []), e] };
}

/** Delete a recipe, leaving its name on the days it was planned for. */
export function deleteRecipe(d: Data, id: string): Data {
  const name = d.recipes.find((r) => r.id === id)?.name ?? '';
  const plan = Object.fromEntries(Object.entries(d.plan).map(([k, es]) => [k, es.map((e) => (e.recipeId === id ? { ...e, recipeId: null, note: name } : e))]));
  return { ...d, plan, recipes: d.recipes.filter((r) => r.id !== id) };
}

/** Lists are filed under their week's first day, so they have to move when the week starts on another day. */
export function setWeekStart(d: Data, weekStart: 0 | 1): Data {
  if (weekStart === d.settings.weekStart) return d;
  const lists = Object.fromEntries(Object.entries(d.lists).map(([k, l]) => [weekOf(addDays(k, 3), weekStart), l]));
  return { ...d, lists, settings: { ...d.settings, weekStart } };
}

/** Ticked, and the plan hasn't asked for a different amount since. */
export const bought = (l: List, i: ListItem) => l.checked.includes(i.key) && (l.got?.[i.key] ?? fmtAmounts(i)) === fmtAmounts(i);
export function tick(l: List, i: ListItem): List {
  if (bought(l, i)) return { ...l, checked: l.checked.filter((k) => k !== i.key) };
  return { ...l, checked: [...l.checked.filter((k) => k !== i.key), i.key], got: { ...l.got, [i.key]: fmtAmounts(i) } };
}

export function recipeText(r: Recipe): string {
  return [r.name, `Serves ${r.serves}`, '', r.ingredients, '', ...r.method.split('\n').filter((x) => x.trim()).map((x, i) => `${i + 1}. ${x}`), ...(r.link ? ['', r.link] : [])].join('\n').trim();
}

const HEAD = /^(ingredients|method|directions|instructions|steps|preparation)\b.{0,12}$/i;
/** Turn a recipe copied from a website or message into its parts. Whatever it can't place goes into the method, never lost. */
export function pasteRecipe(raw: string): { name: string; serves: number | null; ingredients: string; method: string; link: string } {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let name = '';
  let serves: number | null = null;
  let link = '';
  const ingredients: string[] = [];
  const method: string[] = [];
  let part: 'ingredients' | 'method' | null = null;
  for (const l of lines) {
    const s = /^(?:serves|servings|makes)\D{0,4}(\d{1,2})\b.{0,15}$/i.exec(l);
    if (s) serves = Number(s[1]);
    else if (/^https?:\/\/\S+$/.test(l)) link ||= l;
    else if (HEAD.test(l)) part = /^ingredients/i.test(l) ? 'ingredients' : 'method';
    else if (!name && !part) name = l;
    else {
      const step = l.replace(/^(step\s*)?\d+[.):]\s+/i, '');
      // with no heading to go by, a short line that starts with an amount is an ingredient
      const looks = l.length < 70 && step === l && parseIngredient(l).qty !== null;
      if (part === 'ingredients' || (!part && looks)) ingredients.push(l.replace(/^[-*•▢☐]\s*/, ''));
      else method.push(step.replace(/^[-*•]\s*/, ''));
    }
  }
  return { name: name.slice(0, 80), serves, ingredients: ingredients.join('\n'), method: method.join('\n'), link };
}

/** Minutes in a step like "simmer for 30 minutes" or "bake 1 1/2 hours". A range gives the shorter time, to check early. */
export function stepMinutes(step: string): number | null {
  const m = /(1\/2|\d+(?:\.\d+)?(?:\s+1\/2|½)?|½)\s*(?:(?:-|–|to)\s*\d+\s*)?(minutes?|mins?|hours?|hrs?)\b/i.exec(step);
  if (!m) return null;
  const half = /½|1\/2/.test(m[1]!);
  const n = (/^(½|1\/2)$/.test(m[1]!) ? 0 : parseFloat(m[1]!)) + (half ? 0.5 : 0);
  const min = Math.round(/^h/i.test(m[2]!) ? n * 60 : n);
  return min >= 1 && min <= 1440 ? min : null;
}

export const SAMPLE: Omit<Recipe, 'id'>[] = [
  {
    name: 'Butter chicken',
    serves: 4,
    ingredients: '600g chicken thighs\n1 cup greek yoghurt\n2 tsp garam masala\n1 tsp turmeric\n50g butter\n1 onion\n3 cloves garlic\n1 tbsp ginger\n400g crushed tomatoes (1 can)\n1/2 cup cream\n2 cups basmati rice\nfresh coriander',
    method: 'Marinate the chicken in yoghurt and half the spices for 30 minutes.\nFry onion, garlic and ginger in butter, add the rest of the spices, then the tomatoes; simmer 10 minutes.\nAdd the chicken, cook 15 minutes, stir in the cream. Serve with rice and coriander.',
    tags: ['curry', 'chicken'],
    link: '',
  },
  {
    name: 'Spaghetti bolognese',
    serves: 4,
    ingredients: '500g beef mince\n1 onion\n2 carrots\n2 cloves garlic\n800g crushed tomatoes (2 cans)\n2 tbsp tomato paste\n1 tsp dried oregano\n500g spaghetti\nparmesan, grated',
    method: 'Brown the mince, add the chopped onion, carrot and garlic and cook until soft.\nAdd tomatoes, paste and oregano, simmer 30 minutes.\nServe over spaghetti with parmesan.',
    tags: ['pasta', 'beef'],
    link: '',
  },
  {
    name: 'Chicken stir-fry',
    serves: 4,
    ingredients: '500g chicken breast\n1 head broccoli\n1 red capsicum\n2 carrots\n3 tbsp soy sauce\n1 tbsp honey\n1 tbsp ginger\n2 cloves garlic\n2 tbsp oil\n400g egg noodles',
    method: 'Stir-fry the sliced chicken in hot oil, then the vegetables.\nAdd garlic, ginger, soy and honey, toss with the cooked noodles.',
    tags: ['quick', 'chicken'],
    link: '',
  },
  {
    name: 'Tarka dal',
    serves: 4,
    ingredients: '1 1/2 cups red lentils\n1 onion\n2 tomatoes\n3 cloves garlic\n1 tbsp ginger\n1 tsp cumin seeds\n1 tsp turmeric\n2 tbsp ghee\n2 cups basmati rice\nsalt',
    method: 'Boil the lentils with turmeric until soft.\nFry cumin seeds in ghee, add onion, garlic, ginger and tomatoes; pour over the dal. Serve with rice.',
    tags: ['vegetarian', 'curry'],
    link: '',
  },
  {
    name: 'Fish tacos',
    serves: 4,
    ingredients: '600g white fish\n8 tortillas\n1/4 cabbage\n2 limes\n1 avocado\n1/2 cup mayonnaise\n1 tsp smoked paprika\nfresh coriander',
    method: 'Season the fish with paprika and pan-fry.\nShred the cabbage; mix mayo with lime juice.\nFill warm tortillas with fish, cabbage, avocado, sauce and coriander.',
    tags: ['fish', 'quick'],
    link: '',
  },
];
