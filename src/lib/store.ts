import { useEffect, useState } from 'react';

export interface Recipe {
  id: string;
  name: string;
  serves: number;
  /** One ingredient per line. */
  ingredients: string;
  method: string;
  tags: string[];
  link: string;
  /** Last day it was planned, to suggest things you haven't had lately. */
  lastPlanned?: string;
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
  lists: Record<string, { checked: string[]; have: string[]; extras: { id: string; text: string; done: boolean }[] }>;
  settings: { people: number; weekStart: 0 | 1 };
}

const KEY = 'meals.v1';
export const emptyList = () => ({ checked: [] as string[], have: [] as string[], extras: [] as { id: string; text: string; done: boolean }[] });

export function empty(): Data {
  return { version: 1, recipes: [], plan: {}, lists: {}, settings: { people: 4, weekStart: 1 } };
}

export function validate(x: unknown): Data {
  const d = x as Partial<Data>;
  if (!d || typeof d !== 'object' || !Array.isArray(d.recipes) || typeof d.plan !== 'object') throw new Error("That file isn't a Meals backup.");
  for (const r of d.recipes) if (typeof r?.id !== 'string' || typeof r.name !== 'string' || typeof r.ingredients !== 'string') throw new Error('A recipe in that file is damaged.');
  const base = empty();
  return { ...base, ...d, version: 1, lists: d.lists ?? {}, settings: { ...base.settings, ...(d.settings ?? {}) } } as Data;
}

function load(): Data {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return validate(JSON.parse(raw));
  } catch {
    /* empty */
  }
  return empty();
}

export function useData() {
  const [data, setData] = useState<Data>(load);
  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(data));
  }, [data]);
  useEffect(() => {
    const on = (e: StorageEvent) => {
      if (e.key !== KEY || !e.newValue) return;
      try {
        setData(validate(JSON.parse(e.newValue)));
      } catch {
        /* ignore */
      }
    };
    window.addEventListener('storage', on);
    return () => window.removeEventListener('storage', on);
  }, []);
  return [data, setData] as const;
}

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

/** Recipes for empty days: ones not had for longest first, no repeats in the week, a little randomness. */
export function suggest(recipes: Recipe[], usedThisWeek: Set<string>, n: number, rand = Math.random): Recipe[] {
  const pool = recipes.filter((r) => !usedThisWeek.has(r.id));
  const scored = pool.map((r) => ({ r, s: (r.lastPlanned ? Date.parse(r.lastPlanned) : 0) + rand() * 5 * 86_400_000 }));
  return scored
    .sort((a, b) => a.s - b.s)
    .slice(0, n)
    .map((x) => x.r);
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
