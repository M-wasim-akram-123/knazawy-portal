'use client';

import type { SessionUser } from '@knazawy/auth-client';
import { salesReportCopy } from '@knazawy/i18n';
import {
  BASE_UNIT_LABELS,
  can,
  formatDisplayDate,
  formatRiyadhDateTime,
  todayInRiyadh,
  type OutletRecord,
  type SalesReport,
} from '@knazawy/shared';
import { KaramLoader } from '@knazawy/ui-shell';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

import { explainApiError } from '../../lib/explain';
import { fill, useCopy, useLabel } from '../../lib/i18n';
import { api, readSessionUser } from '../../lib/session';

import './sales-report.css';

type Range = 'today' | 'yesterday' | 'week' | 'month';

const DAY = 86_400_000;

function shift(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}

function rangeDates(range: Range): { from: string; to: string } {
  const today = todayInRiyadh();
  if (range === 'yesterday') return { from: shift(today, -1), to: shift(today, -1) };
  if (range === 'week') return { from: shift(today, -6), to: today };
  if (range === 'month') return { from: `${today.slice(0, 8)}01`, to: today };
  return { from: today, to: today };
}

const money = (value: string | number) =>
  Number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** The till's sales for an outlet: the numbers a manager checks at the end of a service. */
export function SalesReportScreen() {
  const t = useCopy(salesReportCopy);
  const label = useLabel();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [ready, setReady] = useState(false);
  const [outlets, setOutlets] = useState<OutletRecord[]>([]);
  const [outletId, setOutletId] = useState('');
  const [range, setRange] = useState<Range>('today');
  const [report, setReport] = useState<SalesReport | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const session = readSessionUser();
    setUser(session);
    setReady(true);
    if (!session || !can(session.role, 'pos', 'R')) return;
    void api
      .listOutlets()
      .then((rows) => {
        const active = rows.filter((row) => row.active);
        setOutlets(active);
        setOutletId(active[0]?.id ?? '');
      })
      .catch((caught: unknown) => setError(explainApiError(caught, setUser)));
  }, []);

  useEffect(() => {
    if (!outletId) return;
    const { from, to } = rangeDates(range);
    let live = true;
    setError('');
    void api
      .salesReport(outletId, from, to)
      .then((next) => {
        if (live) setReport(next);
      })
      .catch((caught: unknown) => {
        if (live) setError(explainApiError(caught, setUser));
      });
    return () => {
      live = false;
    };
  }, [outletId, range]);

  const peakHour = useMemo(
    () => Math.max(1, ...(report?.byHour ?? []).map((row) => Number(row.sales))),
    [report],
  );
  const peakDay = useMemo(
    () => Math.max(1, ...(report?.byDay ?? []).map((row) => Number(row.sales))),
    [report],
  );

  if (!ready) return <KaramLoader label={t.loading} fullPage />;
  if (!user || !can(user.role, 'pos', 'R')) return <p>{t.notForRole}</p>;

  const tenderLabel = (tender: string) =>
    (t as Record<string, string>)[`tender${tender}`] ?? tender;
  const totalPaid = (report?.byTender ?? []).reduce((sum, row) => sum + Number(row.amount), 0);
  const hours = (report?.byHour ?? []).filter((row) => row.hour >= 6);

  return (
    <section className="kz-stack kz-sr">
      <header className="kz-sr-hero">
        <div>
          <p className="kz-eyebrow">{report ? rangeLabel(report, t) : ''}</p>
          <h1>{t.title}</h1>
          <p>{t.intro}</p>
        </div>
        <div className="kz-sr-hero-actions">
          {outlets.length > 1 ? (
            <select
              aria-label={t.outlet}
              value={outletId}
              onChange={(event) => setOutletId(event.target.value)}
            >
              {outlets.map((outlet) => (
                <option key={outlet.id} value={outlet.id}>
                  {outlet.name}
                </option>
              ))}
            </select>
          ) : null}
          {can(user.role, 'pos', 'C') ? (
            <Link className="kz-button" href="/sales/till">
              {t.openTill}
            </Link>
          ) : null}
        </div>
      </header>

      <div className="kz-sr-ranges" role="tablist" aria-label={t.title}>
        {(['today', 'yesterday', 'week', 'month'] as const).map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={range === key}
            className={range === key ? 'is-active' : undefined}
            onClick={() => setRange(key)}
          >
            {t[key]}
          </button>
        ))}
      </div>

      {error ? (
        <p className="kz-error" role="alert">
          {error}
        </p>
      ) : null}
      {outlets.length === 0 && !error ? <p className="kz-empty">{t.noOutlet}</p> : null}

      {report ? (
        <>
          <div className="kz-sr-kpis">
            <div className="kz-sr-kpi kz-sr-kpi-main">
              <span>{t.sales}</span>
              <strong>
                <small>SAR</small> {money(report.sales)}
              </strong>
              <em>{t.salesHint}</em>
            </div>
            <div className="kz-sr-kpi">
              <span>{t.bills}</span>
              <strong>{report.bills}</strong>
              <em>
                {t.covers}: {report.covers}
              </em>
            </div>
            <div className="kz-sr-kpi">
              <span>{t.averageBill}</span>
              <strong>{money(report.averageBill)}</strong>
              <em>SAR</em>
            </div>
            <div className="kz-sr-kpi">
              <span>{t.foodCost}</span>
              <strong>{money(report.foodCost)}</strong>
              <em>{fill(t.foodCostHint, { percent: report.foodCostPercent })}</em>
            </div>
            <div className="kz-sr-kpi">
              <span>{t.vat}</span>
              <strong>{money(report.vat)}</strong>
              <em>
                {t.discounts}: {money(report.discounts)}
              </em>
            </div>
          </div>

          {report.bills === 0 ? (
            <p className="kz-empty">{t.nothingYet}</p>
          ) : (
            <>
              <div className="kz-sr-grid">
                <section className="kz-panel kz-sr-card kz-sr-wide">
                  <h2>{report.byDay.length > 1 ? t.byDay : t.byHour}</h2>
                  <div className="kz-sr-bars">
                    {report.byDay.length > 1
                      ? report.byDay.map((row) => (
                          <div
                            key={row.day}
                            className="kz-sr-bar"
                            title={`${row.bills} · ${money(row.sales)}`}
                          >
                            <span className="kz-sr-bar-value">{Math.round(Number(row.sales))}</span>
                            <span
                              className="kz-sr-bar-fill"
                              style={{ height: `${(Number(row.sales) / peakDay) * 100}%` }}
                            />
                            <span className="kz-sr-bar-label">
                              {formatDisplayDate(row.day).slice(0, 5)}
                            </span>
                          </div>
                        ))
                      : hours.map((row) => (
                          <div
                            key={row.hour}
                            className="kz-sr-bar"
                            title={`${row.bills} · ${money(row.sales)}`}
                          >
                            <span className="kz-sr-bar-value">
                              {Number(row.sales) > 0 ? Math.round(Number(row.sales)) : ''}
                            </span>
                            <span
                              className="kz-sr-bar-fill"
                              style={{ height: `${(Number(row.sales) / peakHour) * 100}%` }}
                            />
                            <span className="kz-sr-bar-label">
                              {String(row.hour).padStart(2, '0')}
                            </span>
                          </div>
                        ))}
                  </div>
                </section>

                <section className="kz-panel kz-sr-card">
                  <h2>{t.payments}</h2>
                  <div className="kz-sr-mix" aria-hidden="true">
                    {report.byTender.map((row) => (
                      <span
                        key={row.tender}
                        data-tender={row.tender}
                        style={{ width: `${(Number(row.amount) / Math.max(totalPaid, 1)) * 100}%` }}
                      />
                    ))}
                  </div>
                  <ul className="kz-sr-legend">
                    {report.byTender.map((row) => (
                      <li key={row.tender}>
                        <i data-tender={row.tender} />
                        <span>{tenderLabel(row.tender)}</span>
                        <strong>{money(row.amount)}</strong>
                        <small>
                          {row.bills} ·{' '}
                          {Math.round((Number(row.amount) / Math.max(totalPaid, 1)) * 100)}%
                        </small>
                      </li>
                    ))}
                  </ul>
                  <h3>{t.waiters}</h3>
                  <ul className="kz-sr-list">
                    {report.byWaiter.slice(0, 6).map((row) => (
                      <li key={row.name}>
                        <span>{row.name}</span>
                        <small>{row.bills}</small>
                        <strong>{money(row.sales)}</strong>
                      </li>
                    ))}
                  </ul>
                </section>
              </div>

              <div className="kz-sr-grid kz-sr-grid-even">
                <section className="kz-panel kz-sr-card">
                  <h2>{t.topDishes}</h2>
                  <div className="kz-table-wrap">
                    <table className="kz-table">
                      <thead>
                        <tr>
                          <th>{t.dish}</th>
                          <th>{t.sold}</th>
                          <th>{t.amount}</th>
                          <th>{t.margin}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.topItems.map((row) => {
                          const margin =
                            Number(row.amount) > 0
                              ? Math.round(
                                  ((Number(row.amount) - Number(row.cost)) / Number(row.amount)) *
                                    100,
                                )
                              : 0;
                          return (
                            <tr key={row.name}>
                              <td>
                                <strong>{row.name}</strong>
                                <span className="kz-help"> · {row.category}</span>
                              </td>
                              <td>{row.quantity}</td>
                              <td>{money(row.amount)}</td>
                              <td>
                                <span
                                  className="kz-stock-pill"
                                  data-tone={margin >= 60 ? 'done' : 'draft'}
                                >
                                  {margin}%
                                </span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className="kz-panel kz-sr-card">
                  <div className="kz-sr-card-head">
                    <h2>{t.kitchenUsed}</h2>
                    <Link href="/store" className="kz-link-button">
                      {t.seeStock}
                    </Link>
                  </div>
                  <p className="kz-help">{t.kitchenUsedHint}</p>
                  <div className="kz-table-wrap">
                    <table className="kz-table">
                      <thead>
                        <tr>
                          <th>{t.ingredient}</th>
                          <th>{t.used}</th>
                          <th>{t.cost}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {report.ingredients.slice(0, 12).map((row) => (
                          <tr key={row.itemId}>
                            <td>{row.itemName}</td>
                            <td>
                              {Number(row.quantity).toLocaleString('en-US', {
                                maximumFractionDigits: 3,
                              })}{' '}
                              {label(BASE_UNIT_LABELS[row.baseUnit])}
                            </td>
                            <td>{money(row.cost)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              </div>

              <section className="kz-panel kz-sr-card">
                <h2>{t.recentBills}</h2>
                <div className="kz-table-wrap">
                  <table className="kz-table">
                    <thead>
                      <tr>
                        <th>{t.bill}</th>
                        <th>{t.time}</th>
                        <th>{t.table}</th>
                        <th>{t.waiter}</th>
                        <th>{t.paidBy}</th>
                        <th>{t.total}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {report.recentBills.map((row) => (
                        <tr key={row.id}>
                          <td>
                            <strong>{row.number}</strong>
                          </td>
                          <td>{formatRiyadhDateTime(new Date(row.settledAt))}</td>
                          <td>{row.tableName ?? t.direct}</td>
                          <td>{row.waiterName ?? '—'}</td>
                          <td>{row.tenders.map(tenderLabel).join(', ')}</td>
                          <td>
                            <strong>{money(row.total)}</strong>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}
        </>
      ) : null}
    </section>
  );
}

function rangeLabel(report: SalesReport, t: { today: string }): string {
  if (report.from === report.to) {
    return report.from === todayInRiyadh()
      ? `${t.today} · ${formatDisplayDate(report.from)}`
      : formatDisplayDate(report.from);
  }
  return `${formatDisplayDate(report.from)} – ${formatDisplayDate(report.to)}`;
}
