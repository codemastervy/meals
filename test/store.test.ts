import { describe, expect, it } from 'vitest';
import { addDays, suggest, validate, weekDays, weekOf, type Recipe } from '../src/lib/store';

const r = (id: string, lastPlanned?: string): Recipe => ({ id, name: id, serves: 4, ingredients: '', method: '', tags: [], link: '', lastPlanned });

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
    const recipes = [r('a', '2026-12-01'), r('b'), r('c', '2026-11-01'), r('d', '2026-11-20')];
    expect(suggest(recipes, new Set(['b']), 2, () => 0).map((x) => x.id)).toEqual(['c', 'd']);
    expect(suggest(recipes, new Set(), 10, () => 0)).toHaveLength(4);
  });
});

describe('backups', () => {
  it('checks the shape', () => {
    expect(() => validate({ recipes: [{ id: 1 }], plan: {} })).toThrow('damaged');
    expect(validate({ recipes: [], plan: {} }).settings.people).toBe(4);
  });
});
