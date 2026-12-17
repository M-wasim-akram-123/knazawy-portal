// Restaurant till, end to end, against the running API and a disposable database.
//
//   E2E_BASE_URL=http://localhost:3101 node --test packages/api/e2e/pos.e2e.mjs
//
// Needs the till set-up from `seed:pos` (outlet, tables, waiters, menu, reasons, settings with
// a 10% cashier limit) and the cashier, outlet manager and administrator logins. Steps share
// state and run in order, the way a table is served: open, order, kitchen, discount, void,
// bill, pay. Then the stock, the books, and a room charge if a guest is checked in.

import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';

const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:3101';
const PASSWORD = process.env.E2E_PASSWORD ?? '1234';
const USERS = {
  cashier: 'cashier@karam.local',
  manager: 'outlet@karam.local',
  admin: 'admin@karam.local',
};
const APPROVAL = { email: USERS.manager, password: PASSWORD };

const tokens = {};
const state = {};

async function call(who, method, path, body) {
  const headers = { Accept: 'application/json' };
  if (tokens[who]) headers.Authorization = `Bearer ${tokens[who]}`;
  let payload;
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  const response = await fetch(`${BASE}${path}`, { method, headers, body: payload });
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: response.status, body: json };
}

const get = (who, path) => call(who, 'GET', path);
const post = (who, path, body) => call(who, 'POST', path, body ?? {});

function ok(result, label) {
  assert.ok(
    result.status >= 200 && result.status < 300,
    `${label}: expected 2xx, got ${result.status} ${JSON.stringify(result.body)}`,
  );
  return result.body;
}

const cents = (value) => Math.round(Number(value) * 100);

/** Kitchen stock of one item, summed over its layers. */
async function onHand(itemId, locationId) {
  const rows = ok(await get('admin', '/v1/stock'), 'stock on hand');
  return rows
    .filter((row) => row.itemId === itemId && row.locationId === locationId)
    .reduce((sum, row) => sum + Number(row.quantityBase), 0);
}

before(async () => {
  for (const [who, email] of Object.entries(USERS)) {
    const result = await call(null, 'POST', '/v1/auth/login', { email, password: PASSWORD });
    tokens[who] = ok(result, `sign in ${who}`).accessToken;
  }
  const outlets = ok(await get('cashier', '/v1/pos/outlets'), 'outlets');
  state.outlet = outlets.find((row) => row.active);
  assert.ok(state.outlet, 'an active outlet');
  const [menu, waiters, reasons, settings, recipes] = await Promise.all([
    get('cashier', `/v1/pos/outlets/${state.outlet.id}/menu`),
    get('cashier', `/v1/pos/outlets/${state.outlet.id}/waiters`),
    get('cashier', '/v1/pos/reasons'),
    get('cashier', '/v1/pos/settings'),
    get('admin', '/v1/recipes'),
  ]);
  state.menu = ok(menu, 'menu').filter((row) => row.active);
  state.waiter = ok(waiters, 'waiters').find((row) => row.active);
  state.reasons = ok(reasons, 'reasons').filter((row) => row.active);
  state.settings = ok(settings, 'settings');
  state.recipes = ok(recipes, 'recipes');
  assert.ok(state.menu.length >= 3, 'at least 3 menu items');
  assert.equal(state.settings.cashierDiscountLimitPercent, '10.00');

  // A dish with an ingredient in the outlet's kitchen, so the stock draw can be seen.
  const stock = ok(await get('admin', '/v1/stock'), 'stock');
  for (const item of state.menu) {
    const recipe = state.recipes.find((row) => row.id === item.recipeId);
    const line = recipe?.lines.find((row) =>
      stock.some(
        (layer) =>
          layer.itemId === row.itemId &&
          layer.locationId === state.outlet.kitchenLocationId &&
          Number(layer.quantityBase) >= Number(row.quantityPerPortion) * 3,
      ),
    );
    if (line) {
      state.stocked = { item, ingredient: line };
      break;
    }
  }
});

describe('restaurant till', () => {
  test('no one signed out can see the floor', async () => {
    const result = await call(null, 'GET', `/v1/pos/outlets/${state.outlet.id}/floor`);
    assert.equal(result.status, 401);
  });

  test('the cashier opens a free table', async () => {
    const floor = ok(await get('cashier', `/v1/pos/outlets/${state.outlet.id}/floor`), 'floor');
    const table = floor.tables.find((row) => row.status === 'FREE');
    assert.ok(table, 'a free table');
    state.table = table;
    const check = ok(
      await post('cashier', '/v1/pos/checks', {
        outletId: state.outlet.id,
        mode: 'DINE_IN',
        tableId: table.id,
        waiterId: state.waiter?.id,
        covers: 2,
      }),
      'open check',
    );
    assert.equal(check.status, 'OPEN');
    assert.match(check.number, new RegExp(`^${state.outlet.code}-\\d{6}$`));
    state.check = check;

    const again = await post('cashier', '/v1/pos/checks', {
      outletId: state.outlet.id,
      mode: 'DINE_IN',
      tableId: table.id,
      covers: 1,
    });
    assert.equal(again.status, 409, 'one open bill per table');

    const after = ok(await get('cashier', `/v1/pos/outlets/${state.outlet.id}/floor`), 'floor');
    assert.equal(after.tables.find((row) => row.id === table.id).status, 'OCCUPIED');
  });

  test('the cashier adds lines; the same dish again adds to its line', async () => {
    const dish = state.stocked?.item ?? state.menu[0];
    const others = state.menu.filter((row) => row.id !== dish.id);
    state.dish = dish;
    let check = ok(
      await post('cashier', `/v1/pos/checks/${state.check.id}/lines`, {
        menuItemId: dish.id,
        quantity: 2,
      }),
      'add dish',
    );
    check = ok(
      await post('cashier', `/v1/pos/checks/${state.check.id}/lines`, {
        menuItemId: others[0].id,
        quantity: 1,
        note: 'No onions',
      }),
      'add second',
    );
    check = ok(
      await post('cashier', `/v1/pos/checks/${state.check.id}/lines`, {
        menuItemId: others[1].id,
        quantity: 1,
      }),
      'add third',
    );
    check = ok(
      await post('cashier', `/v1/pos/checks/${state.check.id}/lines`, {
        menuItemId: dish.id,
        quantity: 1,
      }),
      'add dish again',
    );
    assert.equal(check.lines.length, 3);
    assert.equal(check.lines.find((line) => line.menuItemId === dish.id).quantity, 3);
    assert.ok(check.lines.every((line) => line.status === 'PENDING'));
    const expected = check.lines.reduce(
      (sum, line) => sum + cents(line.unitPrice) * line.quantity,
      0,
    );
    assert.equal(cents(check.totals.subtotal), expected);
    assert.equal(
      cents(check.totals.vat),
      Math.round((expected * Number(state.settings.vatRatePercent)) / 100),
    );
    state.check = check;
  });

  test('send to kitchen creates tickets and marks the lines sent', async () => {
    const result = ok(await post('cashier', `/v1/pos/checks/${state.check.id}/send`), 'send');
    assert.ok(result.kots.length >= 1, 'at least one ticket');
    assert.ok(result.kots.every((kot) => kot.lines.length > 0));
    assert.ok(result.check.lines.every((line) => line.status === 'SENT' && line.kotNumber));
    const nothing = await post('cashier', `/v1/pos/checks/${state.check.id}/send`);
    assert.equal(nothing.status, 400, 'nothing new to send');
    state.check = result.check;
  });

  test('a 10% discount is within the cashier limit', async () => {
    const reason = state.reasons.find((row) => row.kind === 'DISCOUNT');
    assert.ok(reason, 'a discount reason');
    state.discountReason = reason;
    const check = ok(
      await post('cashier', `/v1/pos/checks/${state.check.id}/discounts`, {
        scope: 'BILL',
        kind: 'PERCENT',
        value: '10',
        reasonId: reason.id,
      }),
      '10% discount',
    );
    assert.equal(check.totals.discountPercent, '10.00');
    state.check = check;
  });

  test('20% needs the outlet manager, and is accepted with their approval', async () => {
    const discountId = state.check.discounts[0].id;
    ok(
      await call('cashier', 'DELETE', `/v1/pos/checks/${state.check.id}/discounts/${discountId}`),
      'take off 10%',
    );
    const body = {
      scope: 'BILL',
      kind: 'PERCENT',
      value: '20',
      reasonId: state.discountReason.id,
    };
    const refused = await post('cashier', `/v1/pos/checks/${state.check.id}/discounts`, body);
    assert.equal(refused.status, 403);
    assert.match(refused.body.message, /^A manager must approve/);

    const wrong = await post('cashier', `/v1/pos/checks/${state.check.id}/discounts`, {
      ...body,
      approval: { email: USERS.cashier, password: PASSWORD },
    });
    assert.equal(wrong.status, 403, 'a cashier cannot approve');

    const tooHigh = await post('cashier', `/v1/pos/checks/${state.check.id}/discounts`, {
      ...body,
      value: '90',
      approval: APPROVAL,
    });
    assert.equal(tooHigh.status, 400, 'above the highest discount for everyone');

    const check = ok(
      await post('cashier', `/v1/pos/checks/${state.check.id}/discounts`, {
        ...body,
        approval: APPROVAL,
      }),
      '20% approved',
    );
    assert.equal(check.totals.discountPercent, '20.00');
    assert.equal(check.discounts.length, 1);
    assert.ok(check.discounts[0].approvedByName, 'approver recorded');
    state.check = check;
  });

  test('voiding a sent line needs the manager', async () => {
    const reason = state.reasons.find((row) => row.kind === 'VOID');
    assert.ok(reason, 'a void reason');
    state.voidReason = reason;
    const line = state.check.lines.find((row) => row.menuItemId !== state.dish.id);
    const path = `/v1/pos/checks/${state.check.id}/lines/${line.id}/void`;
    const refused = await post('cashier', path, { reasonId: reason.id });
    assert.equal(refused.status, 403);
    assert.match(refused.body.message, /^A manager must approve/);
    const check = ok(
      await post('cashier', path, { reasonId: reason.id, approval: APPROVAL }),
      'void',
    );
    const voided = check.lines.find((row) => row.id === line.id);
    assert.equal(voided.status, 'VOIDED');
    assert.equal(voided.total, '0.00');
    state.check = check;
  });

  test('printing the bill moves the table to bill printed', async () => {
    const result = ok(await post('cashier', `/v1/pos/checks/${state.check.id}/bill`), 'bill');
    assert.equal(result.check.status, 'BILLED');
    const floor = ok(await get('cashier', `/v1/pos/outlets/${state.outlet.id}/floor`), 'floor');
    assert.equal(floor.tables.find((row) => row.id === state.table.id).status, 'BILLED');
    state.check = result.check;
  });

  test('cash settles the bill exactly, gives change, draws stock and posts the books', async () => {
    assert.ok(state.stocked, 'a menu dish with an ingredient in stock in the kitchen');
    const before = state.stocked
      ? await onHand(state.stocked.ingredient.itemId, state.outlet.kitchenLocationId)
      : null;
    const due = state.check.totals.cashPayable;
    const short = await post('cashier', `/v1/pos/checks/${state.check.id}/settle`, {
      payments: [{ tender: 'CASH', amount: (Number(due) - 1).toFixed(2) }],
    });
    assert.equal(short.status, 400, 'short payment refused');

    const tendered = (Math.ceil(Number(due) / 50) * 50 + 50).toFixed(2);
    const result = ok(
      await post('cashier', `/v1/pos/checks/${state.check.id}/settle`, {
        payments: [{ tender: 'CASH', amount: due, tendered }],
      }),
      'settle',
    );
    const check = result.check;
    assert.equal(check.status, 'SETTLED');
    assert.equal(check.payments.length, 1);
    assert.equal(cents(check.payments[0].change), cents(tendered) - cents(due));
    assert.ok(
      check.lines.filter((line) => line.status !== 'VOIDED').every((line) => line.cost !== null),
      'each line costed',
    );

    const twice = await post('cashier', `/v1/pos/checks/${state.check.id}/settle`, {
      payments: [{ tender: 'CASH', amount: due }],
    });
    assert.equal(twice.status, 409, 'a paid bill is closed');

    if (state.stocked) {
      const after = await onHand(state.stocked.ingredient.itemId, state.outlet.kitchenLocationId);
      assert.ok(after < before, `kitchen stock dropped (${before} to ${after})`);
    }

    const ledger = ok(await get('admin', '/v1/ledger'), 'ledger');
    const entry = ledger.find((row) => row.memo === `Till bill ${check.number}`);
    assert.ok(entry, 'journal entry posted');
    const debit = entry.lines
      .filter((line) => line.side === 'DEBIT')
      .reduce((sum, line) => sum + cents(line.amount), 0);
    const credit = entry.lines
      .filter((line) => line.side === 'CREDIT')
      .reduce((sum, line) => sum + cents(line.amount), 0);
    assert.equal(debit, credit, 'entry balances');
    assert.equal(debit, cents(due));
    assert.ok(entry.lines.some((line) => line.account === '1010' && line.side === 'DEBIT'));
    assert.ok(entry.lines.some((line) => line.account === '4100' && line.side === 'CREDIT'));
    assert.ok(entry.lines.some((line) => line.account === '2200' && line.side === 'CREDIT'));

    const floor = ok(await get('cashier', `/v1/pos/outlets/${state.outlet.id}/floor`), 'floor');
    assert.equal(floor.tables.find((row) => row.id === state.table.id).status, 'FREE');
  });

  test('a direct sale is voided before the kitchen without a manager', async () => {
    const check = ok(
      await post('cashier', '/v1/pos/checks', {
        outletId: state.outlet.id,
        mode: 'DIRECT',
        covers: 1,
      }),
      'direct sale',
    );
    ok(
      await post('cashier', `/v1/pos/checks/${check.id}/lines`, {
        menuItemId: state.menu[0].id,
        quantity: 1,
      }),
      'add',
    );
    const voided = ok(
      await post('cashier', `/v1/pos/checks/${check.id}/void`, {
        reasonId: state.voidReason.id,
      }),
      'void check',
    );
    assert.equal(voided.status, 'VOIDED');
  });

  test('a room charge settles against a guest checked in now', async (t) => {
    const stays = ok(await get('cashier', '/v1/pos/rooms/open-stays'), 'open stays');
    if (stays.length === 0) {
      t.skip('no guest is checked in on this database');
      return;
    }
    const check = ok(
      await post('cashier', '/v1/pos/checks', {
        outletId: state.outlet.id,
        mode: 'DIRECT',
        covers: 1,
      }),
      'direct sale',
    );
    const withLine = ok(
      await post('cashier', `/v1/pos/checks/${check.id}/lines`, {
        menuItemId: state.menu[1].id,
        quantity: 1,
      }),
      'add',
    );
    const total = withLine.totals.total;
    const noName = await post('cashier', `/v1/pos/checks/${check.id}/settle`, {
      payments: [{ tender: 'ROOM_CHARGE', amount: total, roomStayId: stays[0].stayId }],
    });
    assert.equal(noName.status, 400, 'guest name required');
    const result = ok(
      await post('cashier', `/v1/pos/checks/${check.id}/settle`, {
        payments: [
          {
            tender: 'ROOM_CHARGE',
            amount: total,
            roomStayId: stays[0].stayId,
            guestName: 'Test guest',
          },
        ],
      }),
      'room charge',
    );
    assert.equal(result.check.status, 'SETTLED');
    assert.equal(result.check.payments[0].roomName, stays[0].roomName);
    const ledger = ok(await get('admin', '/v1/ledger'), 'ledger');
    const entry = ledger.find((row) => row.memo === `Till bill ${result.check.number}`);
    assert.ok(entry.lines.some((line) => line.account === '1100' && line.side === 'DEBIT'));
  });
});
