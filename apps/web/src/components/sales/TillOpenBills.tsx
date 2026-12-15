'use client';

import type { PosCheckSummary } from '@knazawy/shared';
import { useEffect, useState } from 'react';

import { fill } from '../../lib/i18n';

import type { TillCopy } from './TillScreen';

/**
 * Every bill running at the outlet, side by side across the top of the till: where it is, how
 * long it has been open, what is waiting for the kitchen, and its total. One tap switches to it.
 */
export function TillOpenBills({
  t,
  checks,
  currentId,
  busy,
  onCheck,
  onDirectSale,
}: {
  t: TillCopy;
  checks: PosCheckSummary[];
  currentId: string | null;
  busy: boolean;
  onCheck: (id: string) => void;
  onDirectSale: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const total = checks.reduce((sum, row) => sum + Number(row.total), 0);

  return (
    <section className="kz-till-bills" aria-label={t.openBillsTitle}>
      <div className="kz-till-bills-head">
        <strong>{t.openBillsTitle}</strong>
        <span>{fill(t.openBillsSummary, { count: checks.length, total: total.toFixed(2) })}</span>
      </div>
      <div className="kz-till-bills-row">
        <button type="button" className="kz-till-bill-new" disabled={busy} onClick={onDirectSale}>
          <span className="kz-till-bill-plus" aria-hidden="true">
            +
          </span>
          <span>
            <strong>{t.newDirect}</strong>
            <small>{t.newDirectHint}</small>
          </span>
        </button>
        {checks.map((row) => {
          const minutes = Math.max(0, Math.round((now - Date.parse(row.openedAt)) / 60_000));
          const state =
            row.status === 'BILLED' ? 'billed' : row.pendingCount > 0 ? 'pending' : 'kitchen';
          return (
            <button
              key={row.id}
              type="button"
              className="kz-till-bill"
              data-state={state}
              aria-current={row.id === currentId ? 'true' : undefined}
              onClick={() => onCheck(row.id)}
            >
              <span className="kz-till-bill-top">
                <span className="kz-till-bill-icon" aria-hidden="true">
                  {row.tableName ? (
                    <svg viewBox="0 0 24 24">
                      <path d="M4 10h16M6 10v9M18 10v9M8 6h8l2 4H6z" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 24 24">
                      <path d="M6 8h12l-1 12H7zM9 8a3 3 0 0 1 6 0" />
                    </svg>
                  )}
                </span>
                <strong>{row.tableName ?? t.directSale}</strong>
                <em>{minutes < 1 ? t.justNow : fill(t.minutesOpen, { n: minutes })}</em>
              </span>
              <span className="kz-till-bill-total">
                <small>SAR</small> {row.total}
              </span>
              <span className="kz-till-bill-foot">
                <span>{fill(t.itemsCount, { n: row.itemCount })}</span>
                <span className="kz-till-bill-state">
                  {state === 'billed'
                    ? t.billPrinted
                    : state === 'pending'
                      ? `${row.pendingCount} ${t.notSent}`
                      : t.statusKitchen}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
