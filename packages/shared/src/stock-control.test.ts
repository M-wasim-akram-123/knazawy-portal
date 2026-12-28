import { canRequestStock, departmentName, stockApprovalError, unitFactor } from './stock-control';

const units = [
  { code: 'GM', baseUnit: 'KG' as const, conversionFactor: '0.001' },
  { code: 'CTN', baseUnit: 'PIECE' as const, conversionFactor: '24' },
];
const rice = { baseUnit: 'KG' as const, purchaseUnit: 'BAG', conversionToBase: '40' };

describe('unitFactor', () => {
  it('turns grams, bags and kilograms into kilograms', () => {
    expect(unitFactor('gm', rice, units)).toBe('0.001');
    expect(unitFactor('BAG', rice, units)).toBe('40');
    expect(unitFactor('KG', rice, units)).toBe('1');
  });

  it('refuses a unit that measures something else', () => {
    expect(unitFactor('CTN', rice, units)).toBeNull();
    expect(unitFactor('XX', rice, units)).toBeNull();
  });

  it("uses the item's own carton before the general one", () => {
    const water = { baseUnit: 'PIECE' as const, purchaseUnit: 'CTN', conversionToBase: '40' };
    expect(unitFactor('CTN', water, units)).toBe('40');
  });
});

describe('departments and approval', () => {
  it('keeps one spelling for a department', () => {
    expect(departmentName('  kitchen ', ['Kitchen'])).toBe('Kitchen');
    expect(departmentName('Pool  bar', ['Kitchen'])).toBe('Pool bar');
  });

  it('needs a second person with approval rights', () => {
    expect(stockApprovalError({ id: 'a', role: 'STOREKEEPER' }, 'b')).not.toBeNull();
    expect(stockApprovalError({ id: 'a', role: 'ADMINISTRATOR' }, 'a')).not.toBeNull();
    expect(stockApprovalError({ id: 'a', role: 'OPERATIONS_MANAGER' }, 'b')).toBeNull();
  });

  it('lets kitchen staff ask for goods, but not airlines or cashiers', () => {
    expect(canRequestStock('CHEF')).toBe(true);
    expect(canRequestStock('CASHIER')).toBe(false);
    expect(canRequestStock('AIRLINE_FINANCE')).toBe(false);
  });
});
