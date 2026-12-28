/**
 * The workbook lists item names and groups only, so the unit, storage and shelf life of a new
 * item start from its group and are corrected on the Items screen. Bottles, cans and portions
 * are counted; liquids sold loose are in litres; everything else is weighed.
 */
export interface ItemDefaults {
  baseUnit: 'KG' | 'LITRE' | 'PIECE';
  purchaseUnit: string;
  storageType: 'DRY' | 'CHILLED' | 'FROZEN';
  shelfLifeDays: number;
}

const COUNTED_GROUPS = [
  'Still Water',
  'Sparkling Water',
  'Soft Drinks',
  'Juice bottles & can',
  'Bread and Danish fresh',
];
const CANNED_GROUPS = ['Canned vegetables', 'Canned Meat and fish', 'Canned Fruits'];
const LIQUID_GROUPS = ['Syrup', 'Juice fresh', 'Vinegars'];
const FROZEN_GROUPS = [
  'Beef Frozen & chilled',
  'Lamb, Frozen & chilled',
  'Poultry frozen & fresh',
  'Sea food shell frozen',
  'Fruit & Vegetables frozen',
];
const CHILLED_GROUPS = [
  'Fruit fresh',
  'Vegetables fresh',
  'Juice fresh',
  'Processed Meat, cold cuts',
  'Milk and cream products',
  'Cheese',
];

/** One of these words in the name means the item is counted, whatever its group. */
const COUNTED_NAME = /\b(portion|sachet|triangle|egg fresh)\b/i;
const LIQUID_NAME =
  /\b(oil|rose water|milk (ff|lf)|coconut milk|cooking cream|whipping cream|glucose liquid)\b/i;
/** Kept in a cupboard even though the group is chilled or frozen. */
const DRY_NAME = /\b(milk powder|coco powder|coconut milk)\b/i;

export function itemDefaults(name: string, group: string): ItemDefaults {
  const storageType = storageFor(name, group);
  const shelfLifeDays = shelfLifeFor(group, storageType);
  if (CANNED_GROUPS.includes(group)) {
    return { baseUnit: 'PIECE', purchaseUnit: 'CAN', storageType, shelfLifeDays };
  }
  if (COUNTED_GROUPS.includes(group) || COUNTED_NAME.test(name)) {
    return { baseUnit: 'PIECE', purchaseUnit: 'PCS', storageType, shelfLifeDays };
  }
  if (LIQUID_GROUPS.includes(group) || LIQUID_NAME.test(name)) {
    return { baseUnit: 'LITRE', purchaseUnit: 'LTR', storageType, shelfLifeDays };
  }
  return { baseUnit: 'KG', purchaseUnit: 'KG', storageType, shelfLifeDays };
}

function storageFor(name: string, group: string): ItemDefaults['storageType'] {
  if (DRY_NAME.test(name)) return 'DRY';
  if (/\begg fresh\b/i.test(name)) return 'CHILLED';
  if (FROZEN_GROUPS.includes(group)) return 'FROZEN';
  return CHILLED_GROUPS.includes(group) ? 'CHILLED' : 'DRY';
}

function shelfLifeFor(group: string, storage: ItemDefaults['storageType']): number {
  if (group === 'Bread and Danish fresh') return 5;
  if (storage === 'CHILLED') return 7;
  return storage === 'FROZEN' ? 90 : 180;
}
