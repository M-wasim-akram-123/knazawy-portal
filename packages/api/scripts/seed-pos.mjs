// Sets up on-spot sales for a demo, through the API, so every rule is checked on the way in:
// the sales settings, reason lists, one outlet with its tables, meal sessions, kitchen
// stations, waiters, and a menu made from the approved recipes.
//
//   SEED_BASE_URL=http://localhost:3001 node packages/api/scripts/seed-pos.mjs
//
// Run `pnpm seed:local` first. Safe to run twice: everything is matched by code or name.
// Never point this at production.

const BASE = process.env.SEED_BASE_URL ?? 'http://localhost:3001';
const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL ?? 'admin@karam.local';
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD ?? '1234';

let token = '';

async function call(method, path, body) {
  const headers = { Accept: 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  const json = text ? JSON.parse(text) : null;
  if (!response.ok) {
    const message = Array.isArray(json?.message) ? json.message.join('; ') : json?.message;
    throw new Error(`${method} ${path}: ${response.status} ${message ?? text}`);
  }
  return json;
}

const REASONS = [
  ['DISCOUNT', 'Airline crew', 'طاقم الطيران'],
  ['DISCOUNT', 'Corporate account', 'حساب شركة'],
  ['DISCOUNT', 'Staff meal', 'وجبة موظف'],
  ['DISCOUNT', 'Loyal guest', 'ضيف دائم'],
  ['VOID', 'Guest changed their mind', 'غيّر الضيف رأيه'],
  ['VOID', 'Wrong item entered', 'صنف خاطئ'],
  ['VOID', 'Kitchen could not make it', 'تعذر على المطبخ تحضيره'],
  ['COMPLIMENTARY', 'Guest complaint', 'شكوى ضيف'],
  ['COMPLIMENTARY', 'Management guest', 'ضيف الإدارة'],
  ['REVERSAL', 'Wrong payment method', 'طريقة دفع خاطئة'],
  ['REVERSAL', 'Refund to guest', 'استرداد للضيف'],
];

const TABLES = [
  ...Array.from({ length: 8 }, (_, index) => [
    'Hall',
    `T-${String(index + 1).padStart(2, '0')}`,
    index % 3 === 0 ? 6 : 4,
  ]),
  ...Array.from({ length: 4 }, (_, index) => [
    'Terrace',
    `P-${String(index + 1).padStart(2, '0')}`,
    2,
  ]),
  ['Family room', 'F-01', 8],
  ['Family room', 'F-02', 10],
];

const SESSIONS = [
  ['Breakfast', '06:00', '11:00'],
  ['Lunch', '12:00', '16:00'],
  ['Dinner', '19:00', '23:30'],
];

const STATIONS = [
  ['Grill', 'Kitchen printer 1'],
  ['Tandoor', 'Kitchen printer 2'],
  ['Cold kitchen', 'Kitchen printer 3'],
];

const WAITERS = ['Hamza', 'Bilal', 'Yousef', 'Omar', 'Faisal', 'Saad'];

async function main() {
  const login = await call('POST', '/v1/auth/login', {
    email: ADMIN_EMAIL,
    password: ADMIN_PASSWORD,
  });
  token = login.accessToken ?? login.token;
  if (!token) throw new Error('Signed in, but no access token came back.');

  await call('PUT', '/v1/pos/settings', {
    vatRatePercent: '15.00',
    pricesIncludeVat: false,
    cashierDiscountLimitPercent: '10.00',
    maxDiscountPercent: '50.00',
    voidAfterKotNeedsApproval: true,
    complimentaryNeedsApproval: true,
    roundOffStep: '0.00',
    sellerName: 'Karam Restaurant',
    sellerNameAr: 'مطعم كرم',
    vatNumber: '',
    receiptFooter: 'Thank you for dining with us.',
  });
  console.log('Sales settings saved.');

  const reasons = await call('GET', '/v1/pos/reasons');
  for (const [kind, label, labelAr] of REASONS) {
    if (reasons.some((row) => row.kind === kind && row.label === label)) continue;
    await call('POST', '/v1/pos/reasons', { kind, label, labelAr });
  }
  console.log(`Reasons: ${REASONS.length}.`);

  const locations = await call('GET', '/v1/locations');
  const kitchen = locations.find((row) => row.type === 'KITCHEN' && row.active);
  if (!kitchen)
    throw new Error('Add a kitchen location first: the outlet draws its stock from it.');

  const outlets = await call('GET', '/v1/pos/outlets');
  const outlet =
    outlets.find((row) => row.code === 'MAIN') ??
    (await call('POST', '/v1/pos/outlets', {
      code: 'MAIN',
      name: 'Main hall',
      nameAr: 'القاعة الرئيسية',
      kitchenLocationId: kitchen.id,
      receiptPrinter: 'Front counter printer',
    }));
  console.log(`Outlet: ${outlet.name}, drawing from ${kitchen.name}.`);

  const tables = await call('GET', `/v1/pos/outlets/${outlet.id}/tables`);
  for (const [area, name, seats] of TABLES) {
    if (tables.some((row) => row.name === name)) continue;
    await call('POST', `/v1/pos/outlets/${outlet.id}/tables`, { area, name, seats });
  }

  const sessions = await call('GET', `/v1/pos/outlets/${outlet.id}/sessions`);
  for (const [name, startsAt, endsAt] of SESSIONS) {
    if (sessions.some((row) => row.name === name)) continue;
    await call('POST', `/v1/pos/outlets/${outlet.id}/sessions`, { name, startsAt, endsAt });
  }

  let stations = await call('GET', `/v1/pos/outlets/${outlet.id}/stations`);
  for (const [name, printer] of STATIONS) {
    if (stations.some((row) => row.name === name)) continue;
    await call('POST', `/v1/pos/outlets/${outlet.id}/stations`, { name, printer });
  }
  stations = await call('GET', `/v1/pos/outlets/${outlet.id}/stations`);

  const waiters = await call('GET', `/v1/pos/outlets/${outlet.id}/waiters`);
  for (const name of WAITERS) {
    if (waiters.some((row) => row.name === name)) continue;
    await call('POST', `/v1/pos/outlets/${outlet.id}/waiters`, { name });
  }

  const recipes = (await call('GET', '/v1/recipes')).filter(
    (row) => row.status === 'APPROVED' && row.active,
  );
  const menu = await call('GET', `/v1/pos/outlets/${outlet.id}/menu`);
  let added = 0;
  for (const [index, recipe] of recipes.slice(0, 20).entries()) {
    if (menu.some((row) => row.recipeId === recipe.id)) continue;
    const snack = recipe.kind === 'SNACK';
    const code = `${snack ? 'S' : 'M'}${String(index + 1).padStart(2, '0')}`;
    if (menu.some((row) => row.code === code)) continue;
    const station = snack ? stations[2] : stations[index % 2];
    await call('POST', `/v1/pos/outlets/${outlet.id}/menu`, {
      recipeId: recipe.id,
      code,
      name: recipe.name,
      category: snack ? 'Snacks' : 'Mains',
      price: (snack ? 12 + (index % 4) * 3 : 28 + (index % 6) * 6).toFixed(2),
      stationId: station?.id,
    });
    added += 1;
  }
  console.log(
    `Tables ${TABLES.length}, sessions ${SESSIONS.length}, stations ${STATIONS.length}, waiters ${WAITERS.length}, menu items added ${added}.`,
  );
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
