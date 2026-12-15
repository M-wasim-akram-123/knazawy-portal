'use client';

import type { SessionUser } from '@knazawy/auth-client';
import { forecastCopy } from '@knazawy/i18n';
import {
  RECIPE_KIND_LABELS,
  can,
  todayInRiyadh,
  type ForecastDayRecord,
  type ForecastRecord,
  type ForecastRowRecord,
} from '@knazawy/shared';
import { KaramLoader, useLanguage } from '@knazawy/ui-shell';
import { useEffect, useState } from 'react';

import { explainApiError } from '../../lib/explain';
import { useCommon, useCopy, useLabel } from '../../lib/i18n';
import { api, readSessionUser } from '../../lib/session';
import '../stock/stock-lists.css';
import './forecast.css';

export function ForecastScreen() {
  const t = useCopy(forecastCopy);
  const common = useCommon();
  const label = useLabel();
  const { locale } = useLanguage();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [forecast, setForecast] = useState<ForecastRecord | null>(null);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const session = readSessionUser();
    setUser(session);
    setReady(true);
    if (!session || !can(session.role, 'forecast', 'R')) return;
    void api
      .getForecast()
      .then(setForecast)
      .catch((caught: unknown) => setError(explainApiError(caught, setUser)));
  }, []);

  if (!ready) return <KaramLoader label={t.loading} fullPage />;
  if (!user) {
    return (
      <p>
        <a href="/login">{common.signIn}</a> {t.signInToSee}
      </p>
    );
  }
  if (!can(user.role, 'forecast', 'R')) {
    return <p>{t.restricted}</p>;
  }

  const rows = forecast?.rows ?? [];
  const days = rows[0]?.days ?? [];
  const totals = totalsByItem(rows);
  const today = todayInRiyadh();
  // No forecast figure anywhere means the past four weeks hold no orders to learn from.
  const noHistory =
    rows.length > 0 && rows.every((row) => row.days.every((day) => day.expected === 0));

  const head = (
    <>
      {days.map((day) => (
        <th
          key={day.date}
          className="kz-forecast-day"
          data-today={day.date === today ? 'true' : undefined}
        >
          <span className="kz-forecast-weekday">
            {day.date === today ? t.today : weekday(day.date, locale)}
          </span>
          <span className="kz-forecast-date">{shortDate(day.date)}</span>
        </th>
      ))}
      <th className="kz-forecast-day kz-forecast-total">{t.weekTotal}</th>
    </>
  );

  return (
    <section className="kz-stack">
      <div className="kz-page-head">
        <h1>{common.menuForecast}</h1>
        <p>{t.intro}</p>
      </div>
      {error ? (
        <p className="kz-error" role="alert">
          {error}
        </p>
      ) : null}
      {forecast && rows.length === 0 ? (
        <div className="kz-panel">
          <p className="kz-empty">{t.noData}</p>
        </div>
      ) : null}
      {rows.length > 0 ? (
        <>
          <div className="kz-forecast-legend" aria-label={t.legendLabel}>
            <span>
              <strong className="kz-forecast-booked">12</strong> {t.legendBooked}
            </span>
            <span>
              <span className="kz-forecast-expected">8.5</span> {t.legendForecast}
            </span>
            <span className="kz-forecast-legend-blank">{t.legendBlank}</span>
          </div>
          {noHistory ? <p className="kz-forecast-note">{t.notEnoughHistory}</p> : null}
          <div className="kz-panel kz-table-wrap">
            <h2>{t.totalByItem}</h2>
            <table className="kz-table kz-forecast-table">
              <thead>
                <tr>
                  <th>{t.item}</th>
                  <th>{t.kind}</th>
                  {head}
                </tr>
              </thead>
              <tbody>
                {totals.map((total) => (
                  <tr key={total.recipeId}>
                    <td>
                      <strong>{total.recipeName}</strong>
                    </td>
                    <td className="kz-nowrap">{label(RECIPE_KIND_LABELS[total.recipeKind])}</td>
                    <DayCells row={total} today={today} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="kz-panel kz-table-wrap">
            <h2>{t.byAirlineAndItem}</h2>
            <table className="kz-table kz-forecast-table">
              <thead>
                <tr>
                  <th>{t.airline}</th>
                  <th>{t.item}</th>
                  {head}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={`${row.airlineId}-${row.recipeId}`}>
                    <td className="kz-nowrap">
                      <strong>{row.airlineName}</strong>
                    </td>
                    <td>{row.recipeName}</td>
                    <DayCells row={row} today={today} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </section>
  );
}

function DayCells({ row, today }: { row: ForecastRowRecord; today: string }) {
  const week = row.days.reduce(
    (sum, day) => ({
      date: '',
      booked: round(sum.booked + day.booked),
      expected: round(sum.expected + day.expected),
    }),
    { date: '', booked: 0, expected: 0 },
  );
  return (
    <>
      {row.days.map((day) => (
        <td
          key={day.date}
          className="kz-forecast-cell"
          data-today={day.date === today ? 'true' : undefined}
        >
          <DayFigures day={day} />
        </td>
      ))}
      <td className="kz-forecast-cell kz-forecast-total">
        <DayFigures day={week} />
      </td>
    </>
  );
}

/** Booked in bold, the forecast muted underneath; a day with neither stays blank. */
function DayFigures({ day }: { day: ForecastDayRecord }) {
  if (day.booked === 0 && day.expected === 0) return null;
  return (
    <span className="kz-forecast-figures">
      {day.booked > 0 ? <strong className="kz-forecast-booked">{day.booked}</strong> : null}
      {day.expected > 0 ? <span className="kz-forecast-expected">{day.expected}</span> : null}
    </span>
  );
}

function weekday(isoDate: string, locale: string): string {
  return new Date(`${isoDate}T00:00:00Z`).toLocaleDateString(locale === 'en' ? 'en-GB' : locale, {
    weekday: 'short',
    timeZone: 'UTC',
  });
}

/** "30/11" — the day and month of a YYYY-MM-DD date, in the platform's DD/MM order. */
function shortDate(isoDate: string): string {
  return `${isoDate.slice(8, 10)}/${isoDate.slice(5, 7)}`;
}

/** Adds up the rows for each item across airlines, day by day. */
function totalsByItem(rows: ForecastRowRecord[]): ForecastRowRecord[] {
  const byItem = new Map<string, ForecastRowRecord>();
  for (const row of rows) {
    const existing = byItem.get(row.recipeId);
    if (!existing) {
      byItem.set(row.recipeId, {
        ...row,
        airlineId: '',
        airlineName: '',
        days: row.days.map((day) => ({ ...day })),
      });
      continue;
    }
    existing.days = existing.days.map((day, index) => ({
      date: day.date,
      booked: round(day.booked + row.days[index].booked),
      expected: round(day.expected + row.days[index].expected),
    }));
  }
  return [...byItem.values()].sort((a, b) => a.recipeName.localeCompare(b.recipeName));
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}
