// Rings up demo restaurant sales through the till API, as a cashier would: open a table or a
// direct sale, add dishes, send them to the kitchen, sometimes give a discount, and take cash,
// card, or a room charge. Every sale draws its ingredients from kitchen stock and posts to the
// books, exactly as a real one does. A few tables are left open so the floor looks alive.
//
//   SEED_BASE_URL=http://localhost:3001 node packages/api/scripts/seed-pos-sales.mjs
//
// Run seed:pos first. Each run adds more sales. Never point this at production.

const BASE = process.env.SEED_BASE_URL ?? 'http://localhost:3001';
const PASSWORD = process.env.SEED_ADMIN_PASSWORD ?? '1234';
const BILLS = Number(process.env.SEED_BILLS ?? 22);
const OPEN_TABLES = 3;

async function login(email) {
  const response = await fetch(`${BASE}/v1/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  if (!response.ok) throw new Error(`Sign-in failed for ${email}: ${response.status}`);
  return (await response.json()).accessToken;
}

function client(token) {
  return async (method, path, body) => {
    const response = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    const json = text ? JSON.parse(text) : null;
    if (!response.ok) {
      const message = Array.isArray(json?.message) ? json.message.join('; ') : json?.message;
      throw new Error(`${method} ${path}: ${response.status} ${message ?? text}`);
    }
    return json;
  };
}

// A fixed sequence, so runs are repeatable without Math.random.
let seed = 7;
const next = (n) => {
  seed = (seed * 9301 + 49297) % 233280;
  return Math.floor((seed / 233280) * n);
};

async function main() {
  const call = client(await login('cashier@karam.local'));
  const manager = { email: 'outlet@karam.local', password: PASSWORD };

  const outlet = (await call('GET', '/v1/pos/outlets')).find((row) => row.code === 'MAIN');
  if (!outlet) throw new Error('No MAIN outlet. Run seed:pos first.');
  const menu = (await call('GET', `/v1/pos/outlets/${outlet.id}/menu`)).filter((row) => row.active);
  const waiters = (await call('GET', `/v1/pos/outlets/${outlet.id}/waiters`)).filter(
    (row) => row.active,
  );
  const reasons = await call('GET', '/v1/pos/reasons');
  const discountReason = reasons.find((row) => row.kind === 'DISCOUNT' && row.active);
  const stays = await call('GET', '/v1/pos/rooms/open-stays').catch(() => []);
  const mains = menu.filter((row) => row.category !== 'Snacks');
  const snacks = menu.filter((row) => row.category === 'Snacks');

  // The morning: the storekeeper moves stock from the stores into the outlet's kitchen, so the
  // day's sales have ingredients to draw. Skip with SEED_STOCK_KITCHEN=0.
  if (process.env.SEED_STOCK_KITCHEN !== '0') {
    const store = client(await login('store@karam.local'));
    const ops = client(await login('ops@karam.local'));
    const today = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
    const onHand = await store('GET', '/v1/stock');
    const byLocation = new Map();
    for (const row of onHand) {
      if (row.locationId === outlet.kitchenLocationId || Number(row.quantityBase) <= 0) continue;
      const half = Math.floor(Number(row.quantityBase) * 500) / 1000;
      if (half <= 0) continue;
      const lines = byLocation.get(row.locationId) ?? [];
      lines.push({ itemId: row.itemId, quantity: half.toFixed(3) });
      byLocation.set(row.locationId, lines);
    }
    let moved = 0;
    for (const [fromLocationId, lines] of byLocation) {
      const transfer = await store('POST', '/v1/stock/transfers', {
        fromLocationId,
        toLocationId: outlet.kitchenLocationId,
        sentOn: today,
        lines,
      });
      await ops('POST', `/v1/stock/transfers/${transfer.id}/decide`, { approve: true });
      await store('POST', `/v1/stock/transfers/${transfer.id}/dispatch`, {});
      await store('POST', `/v1/stock/transfers/${transfer.id}/receive`, { receivedOn: today });
      moved += lines.length;
    }
    console.log(`Kitchen stocked: ${moved} items moved into ${outlet.kitchenLocationName}.`);
  }

  let settled = 0;
  let open = 0;
  for (let index = 0; index < BILLS + OPEN_TABLES; index += 1) {
    const floor = await call('GET', `/v1/pos/outlets/${outlet.id}/floor`);
    const free = floor.tables.filter((table) => table.status === 'FREE' && table.active);
    const dineIn = index % 4 !== 3 && free.length > 0;
    const table = dineIn ? free[next(free.length)] : null;
    const check = await call('POST', '/v1/pos/checks', {
      outletId: outlet.id,
      mode: dineIn ? 'DINE_IN' : 'DIRECT',
      ...(table ? { tableId: table.id } : {}),
      ...(waiters.length ? { waiterId: waiters[next(waiters.length)].id } : {}),
      covers: dineIn ? 1 + next(Math.min(table.seats, 5)) : 1,
    });
    const dishes = 1 + next(3);
    for (let d = 0; d < dishes; d += 1) {
      const pool = d === dishes - 1 && snacks.length && next(2) === 0 ? snacks : mains;
      await call('POST', `/v1/pos/checks/${check.id}/lines`, {
        menuItemId: pool[next(pool.length)].id,
        quantity: 1 + next(3),
      });
    }
    await call('POST', `/v1/pos/checks/${check.id}/send`);

    // The last few stay open on the floor, so the till has live tables to show.
    if (index >= BILLS) {
      open += 1;
      continue;
    }
    if (discountReason && index % 6 === 2) {
      await call('POST', `/v1/pos/checks/${check.id}/discounts`, {
        scope: 'BILL',
        kind: 'PERCENT',
        value: index % 12 === 2 ? '10' : '20',
        reasonId: discountReason.id,
        ...(index % 12 === 2 ? {} : { approval: manager }),
      });
    }
    await call('POST', `/v1/pos/checks/${check.id}/bill`);
    const current = await call('GET', `/v1/pos/checks/${check.id}`);
    const kind =
      index % 7 === 5 && stays.length ? 'ROOM_CHARGE' : index % 3 === 0 ? 'CARD' : 'CASH';
    const total = current.totals.total;
    const payment =
      kind === 'CASH'
        ? {
            tender: 'CASH',
            amount: current.totals.cashPayable ?? total,
            tendered: String(Math.ceil(Number(current.totals.cashPayable ?? total) / 50) * 50),
          }
        : kind === 'CARD'
          ? { tender: 'CARD', amount: total, cardLast4: String(1000 + next(9000)) }
          : {
              tender: 'ROOM_CHARGE',
              amount: total,
              roomStayId: stays[0].stayId,
              guestName: `Crew guest, room ${stays[0].roomName}`,
            };
    await call('POST', `/v1/pos/checks/${check.id}/settle`, { payments: [payment] });
    settled += 1;
  }
  console.log(`Restaurant sales: ${settled} bills paid, ${open} tables left open.`);
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
