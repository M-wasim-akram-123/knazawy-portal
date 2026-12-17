'use client';

import type { OutletRecord, PosFloorRecord, PosFloorTable, PosTableStatus } from '@knazawy/shared';

import { fill } from '../../lib/i18n';

import type { TillCopy } from './TillScreen';

/** The floor: tables by area, coloured by state. Open bills and direct sales sit in the ribbon above. */
export function TillFloor({
  t,
  outlets,
  outletId,
  onOutlet,
  floor,
  currentId,
  wide,
  onToggleWide,
  onRefresh,
  onTable,
}: {
  t: TillCopy;
  outlets: OutletRecord[];
  outletId: string;
  onOutlet: (id: string) => void;
  floor: PosFloorRecord | null;
  currentId: string | null;
  wide: boolean;
  onToggleWide: () => void;
  onRefresh: () => void;
  onTable: (table: PosFloorTable) => void;
}) {
  const outlet = outlets.find((row) => row.id === outletId);
  const areas = new Map<string, PosFloorTable[]>();
  for (const table of floor?.tables ?? []) {
    areas.set(table.area, [...(areas.get(table.area) ?? []), table]);
  }
  const statusLabel: Record<PosTableStatus, string> = {
    FREE: t.free,
    OCCUPIED: t.occupied,
    BILLED: t.billPrinted,
  };

  return (
    <aside className="kz-till-col kz-till-floor" aria-label={t.tables}>
      <div className="kz-till-col-head">
        {outlets.length > 1 ? (
          <label className="kz-till-outlet">
            <span className="kz-till-sr">{t.outlet}</span>
            <select value={outletId} onChange={(event) => onOutlet(event.target.value)}>
              {outlets.map((row) => (
                <option key={row.id} value={row.id}>
                  {row.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <h2 className="kz-till-title">{outlet?.name ?? t.tables}</h2>
        )}
        <div className="kz-till-head-tools">
          <button
            type="button"
            className="kz-till-icon"
            onClick={onRefresh}
            title={t.refresh}
            aria-label={t.refresh}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />
            </svg>
          </button>
          <button
            type="button"
            className="kz-till-icon"
            onClick={onToggleWide}
            title={wide ? t.focusOff : t.focusOn}
            aria-label={wide ? t.focusOff : t.focusOn}
            aria-pressed={wide}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              {wide ? (
                <path d="M4 5h16v14H4zM9 5v14" />
              ) : (
                <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
              )}
            </svg>
          </button>
        </div>
      </div>

      <div className="kz-till-scroll">
        {[...areas.entries()].map(([area, tables]) => (
          <section key={area} className="kz-till-area">
            <h3>{area}</h3>
            <div className="kz-till-tables">
              {tables.map((table) => (
                <button
                  key={table.id}
                  type="button"
                  className="kz-till-table"
                  data-status={table.status}
                  aria-current={table.check?.id === currentId && currentId ? 'true' : undefined}
                  aria-label={`${table.name}, ${statusLabel[table.status]}`}
                  onClick={() => onTable(table)}
                >
                  <span className="kz-till-table-name">{table.name}</span>
                  {table.check ? (
                    <>
                      <span className="kz-till-table-amount">{table.check.total}</span>
                      <span className="kz-till-table-meta">
                        {table.check.covers} · {table.check.waiterName ?? statusLabel[table.status]}
                      </span>
                    </>
                  ) : (
                    <span className="kz-till-table-meta">{fill(t.seats, { n: table.seats })}</span>
                  )}
                </button>
              ))}
            </div>
          </section>
        ))}
      </div>
    </aside>
  );
}
