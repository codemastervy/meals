import { describe, expect, it } from 'vitest';
import { aisleOf, fmtAmounts, fmtQty, itemKey, merge, parseIngredient } from '../src/lib/ingredients';

describe('reading ingredient lines', () => {
  it.each([
    ['2 cups plain flour, sifted', { qty: 2, unit: 'cup', name: 'plain flour', note: 'sifted' }],
    ['1 1/2 tsp salt', { qty: 1.5, unit: 'tsp', name: 'salt', note: '' }],
    ['½ onion', { qty: 0.5, unit: null, name: 'onion', note: '' }],
    ['1½ cups milk', { qty: 1.5, unit: 'cup', name: 'milk', note: '' }],
    ['400g chopped tomatoes (1 tin)', { qty: 400, unit: 'g', name: 'chopped tomatoes', note: '1 tin' }],
    ['500 ml of stock', { qty: 500, unit: 'ml', name: 'stock', note: '' }],
    ['3 cloves garlic', { qty: 3, unit: 'clove', name: 'garlic', note: '' }],
    ['2-3 carrots', { qty: 2, unit: null, name: 'carrots', note: '' }],
    ['- Salt and pepper', { qty: null, unit: null, name: 'salt and pepper', note: '' }],
    ['1 can chickpeas, drained', { qty: 1, unit: 'can', name: 'chickpeas', note: 'drained' }],
    ['1/2 cup cream', { qty: 0.5, unit: 'cup', name: 'cream', note: '' }],
    ['1/4 cabbage', { qty: 0.25, unit: null, name: 'cabbage', note: '' }],
    ['1 head broccoli', { qty: 1, unit: 'head', name: 'broccoli', note: '' }],
    ['1 ½ tbsp oil', { qty: 1.5, unit: 'tbsp', name: 'oil', note: '' }],
    ['1kg chicken thighs', { qty: 1, unit: 'kg', name: 'chicken thighs', note: '' }],
  ])('%s', (line, want) => expect(parseIngredient(line)).toEqual(want));
});

describe('shopping list', () => {
  const meal = (lines: string[], scale: number, name: string) => lines.map((l) => ({ ing: parseIngredient(l), scale, meal: name }));
  it('adds the same thing up across meals, converting units and scaling servings', () => {
    const list = merge([...meal(['2 onions', '300g beef mince', '1 tbsp olive oil'], 1, 'Chilli'), ...meal(['1 onion', '1kg beef mince', '2 tsp olive oil', 'salt'], 0.5, 'Lasagne')]);
    const get = (k: string) => list.find((i) => i.key === itemKey(k))!;
    expect(fmtAmounts(get('onion'))).toBe('2½');
    expect(get('onion').for).toEqual(['Chilli', 'Lasagne']);
    expect(fmtAmounts(get('beef mince'))).toBe('800g');
    expect(fmtAmounts(get('olive oil'))).toBe('20ml');
    expect(fmtAmounts(get('salt'))).toBe('');
  });
  it('keeps amounts that can’t be added apart', () => {
    const list = merge([...meal(['1 can tomatoes'], 1, 'A'), ...meal(['400g tomatoes'], 1, 'B')]);
    expect(fmtAmounts(list[0]!)).toBe('1 can + 400g');
    expect(fmtAmounts(merge([...meal(['800g mince'], 1, 'A'), ...meal(['400g mince'], 1, 'B')])[0]!)).toBe('1.2kg');
  });
  it('sorts by aisle', () => {
    expect(aisleOf('red capsicum')).toBe('Fruit & veg');
    expect(aisleOf('black pepper')).toBe('Spices & sauces');
    expect(aisleOf('chicken thighs')).toBe('Meat & fish');
    expect(aisleOf('greek yoghurt')).toBe('Dairy & eggs');
    expect(aisleOf('basmati rice')).toBe('Pantry');
    expect(aisleOf('frozen peas')).toBe('Frozen');
    expect(aisleOf('dish soap')).toBe('Other');
    const list = merge(meal(['1 tsp cumin', '2 eggs', '1 onion'], 1, 'X'));
    expect(list.map((i) => i.aisle)).toEqual(['Fruit & veg', 'Dairy & eggs', 'Spices & sauces']);
  });
  it('writes amounts nicely', () => {
    expect(fmtQty(0.333)).toBe('⅓');
    expect(fmtQty(2)).toBe('2');
    expect(fmtQty(2.4)).toBe('2.4');
    expect(itemKey('Tomatoes')).toBe(itemKey('tomato'));
    expect(itemKey('large eggs')).toBe('egg');
    expect(itemKey('berries')).toBe('berry');
  });
});
