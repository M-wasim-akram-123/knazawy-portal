import { itemDefaults } from './catalogue-defaults';
import data from './karam-catalogue-data.json';

describe('catalogue item defaults', () => {
  it.each([
    ['Water Nestle 0.600 ml', 'Still Water', 'PIECE', 'DRY'],
    ['Pepsi 250 ml', 'Soft Drinks', 'PIECE', 'DRY'],
    ['Tuna Light Meat', 'Canned Meat and fish', 'PIECE', 'DRY'],
    ['Orange Juice Fresh', 'Juice fresh', 'LITRE', 'CHILLED'],
    ['Water Melon', 'Fruit fresh', 'KG', 'CHILLED'],
    ['Corn Oil', 'Oil and ghee', 'LITRE', 'DRY'],
    ['Milk Powder', 'Milk and cream products', 'KG', 'DRY'],
    ['Milk FF', 'Milk and cream products', 'LITRE', 'CHILLED'],
    ['Egg Fresh', 'Poultry frozen & fresh', 'PIECE', 'CHILLED'],
    ['Ketchup Portion', 'Sauce, mayonnaises, ketchup', 'PIECE', 'DRY'],
    ['Fish Hamour Fillet', 'Sea food shell frozen', 'KG', 'FROZEN'],
  ])('%s', (name, group, baseUnit, storageType) => {
    expect(itemDefaults(name, group)).toMatchObject({ baseUnit, storageType });
  });

  it('finds a listed group for every item but one', () => {
    const groups = new Set(data.itemGroups.map((group) => group.name));
    const without = data.items.filter((item) => !groups.has(item.itemGroup));
    // The workbook puts Rose Water in "General", a group it never lists.
    expect(without.map((item) => item.name)).toEqual(['Rose Water']);
  });

  it('turns a milligram into a millionth of a kilogram', () => {
    expect(data.uoms.find((unit) => unit.code === 'MG')?.conversionFactor).toBe('0.000001');
  });
});
