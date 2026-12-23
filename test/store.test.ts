import { describe, expect, it } from 'vitest';
import { fmtAmounts, merge, parseIngredient } from '../src/lib/ingredients';
import { addDays, bought, deleteRecipe, empty, emptyList, lastPlanned, moveEntry, pasteRecipe, setWeekStart, stepMinutes, suggest, tick, validate, weekDays, weekOf, type PlanEntry, type Recipe } from '../src/lib/store';

const r = (id: string, p: Partial<Recipe> = {}): Recipe => ({ id, name: id, serves: 4, ingredients: '', method: '', tags: [], link: '', ...p });
const entry = (recipeId: string | null, id = String(recipeId)): PlanEntry => ({ id, recipeId, note: '', serves: 4 });

describe('weeks', () => {
  it('finds the start of the week', () => {
    expect(weekOf('2026-12-04', 1)).toBe('2026-11-30'); // Friday -> Monday
    expect(weekOf('2026-12-04', 0)).toBe('2026-11-29'); // -> Sunday
    expect(weekOf('2026-11-30', 1)).toBe('2026-11-30');
    expect(weekDays('2026-12-28')).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03']);
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
  });
});

describe('suggestions', () => {
  it('picks what you haven’t had longest, never twice a week', () => {
    const recipes = [r('a'), r('b'), r('c'), r('d')];
    const last = lastPlanned({ '2026-12-01': [entry('a')], '2026-10-01': [entry('a'), entry(null)], '2026-11-01': [entry('c')], '2026-11-20': [entry('d')] });
    expect(suggest(recipes, new Set(['b']), 2, last, () => 0).map((x) => x.id)).toEqual(['c', 'd']);
    expect(suggest(recipes, new Set(), 10, last, () => 0)).toHaveLength(4);
    expect(suggest([r('c'), r('d', { favourite: true })], new Set(), 1, new Map([['c', '2026-11-10'], ['d', '2026-11-20']]), () => 0)[0]!.id).toBe('d');
  });
});

describe('changing the plan', () => {
  it('moves a meal to another day', () => {
    const plan = { '2026-12-01': [entry('a'), entry('b')] };
    expect(moveEntry(plan, 'a', '2026-12-01', '2026-12-02')).toEqual({ '2026-12-01': [entry('b')], '2026-12-02': [entry('a')] });
    expect(moveEntry(plan, 'gone', '2026-12-01', '2026-12-02')).toBe(plan);
  });
  it('keeps the name of a deleted recipe on the days it was planned', () => {
    const d = deleteRecipe({ ...empty(), recipes: [r('Curry')], plan: { '2026-12-01': [entry('Curry')] } }, 'Curry');
    expect(d.recipes).toEqual([]);
    expect(d.plan['2026-12-01']![0]).toMatchObject({ recipeId: null, note: 'Curry' });
  });
  it('keeps shopping lists when the week starts on another day', () => {
    const list = { ...emptyList(), have: ['salt'] };
    const sunday = setWeekStart({ ...empty(), lists: { '2026-11-30': list } }, 0);
    expect(sunday.lists).toEqual({ '2026-11-29': list });
    expect(setWeekStart(sunday, 1).lists).toEqual({ '2026-11-30': list });
  });
  it('puts something back on the list when more of it is needed', () => {
    const item = (line: string) => merge([{ ing: parseIngredient(line), scale: 1, meal: 'X' }])[0]!;
    const l = tick(emptyList(), item('500g mince'));
    expect(bought(l, item('500g mince'))).toBe(true);
    expect(bought(l, item('1kg mince'))).toBe(false);
    expect(bought(tick(l, item('1kg mince')), item('1kg mince'))).toBe(true);
    expect(bought(tick(l, item('500g mince')), item('500g mince'))).toBe(false);
    expect(bought({ ...emptyList(), checked: ['mince'] }, item('1kg mince'))).toBe(true); // ticked before amounts were remembered
    expect(fmtAmounts(item('2 bunches kale'))).toBe('2 bunches');
  });
});

describe('recipes from elsewhere', () => {
  it('sorts pasted text into its parts', () => {
    expect(pasteRecipe('Tomato soup\nServes 2\n\nIngredients:\n- 1kg tomatoes\n- salt\n\nMethod\n1. Roast the tomatoes for 40 minutes.\n2. Blend.\nhttps://example.com/soup')).toEqual({ name: 'Tomato soup', serves: 2, ingredients: '1kg tomatoes\nsalt', method: 'Roast the tomatoes for 40 minutes.\nBlend.', link: 'https://example.com/soup' });
  });
  it('copes without headings, and never loses a line', () => {
    const x = pasteRecipe('Toast\n2 slices bread\n1. Toast the bread.\nEat it.');
    expect(x).toMatchObject({ name: 'Toast', serves: null, ingredients: '2 slices bread', method: 'Toast the bread.\nEat it.' });
  });
  it.each([['Simmer for 30 minutes.', 30], ['Bake 1 1/2 hours', 90], ['Rest for 1/2 hour', 30], ['Cook 10-15 mins', 10], ['Add 2 onions', null], ['Chill 1 hour', 60]])('finds the time in "%s"', (step, want) => expect(stepMinutes(step)).toBe(want));
});

describe('backups', () => {
  it('checks the shape', () => {
    expect(() => validate({ recipes: [{ id: 1 }], plan: {} })).toThrow('damaged');
    expect(validate({ recipes: [], plan: {} }).settings.people).toBe(4);
  });
  it('fills gaps, drops junk and only keeps web links', () => {
    const d = validate({ recipes: [{ id: 'a', name: 'A', ingredients: '', link: 'javascript:alert(1)', serves: 0 }], plan: { '2026-12-01': [{ id: 'e' }, null], nope: [], '2026-12-02': 'x' }, lists: { '2026-11-30': { checked: 'x' } }, settings: { people: 900 } });
    expect(d.recipes[0]).toMatchObject({ link: '', tags: [], method: '', serves: 4 });
    expect(d.plan).toEqual({ '2026-12-01': [{ id: 'e', recipeId: null, note: '', serves: 4 }] });
    expect(d.lists['2026-11-30']).toEqual(emptyList());
    expect(d.settings).toEqual({ people: 4, weekStart: 1 });
    expect(() => validate({ recipes: [], plan: null })).toThrow("isn't a Meals backup");
  });
});
