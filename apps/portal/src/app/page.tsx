'use client';

import { portalHomeCopy } from '@knazawy/i18n';
import {
  REQUEST_STATUS_LABELS,
  ROOM_REQUEST_STATUS_LABELS,
  can,
  formatDisplayDate,
  isAirlineRole,
  roomRequestStatusTone,
  statusTone,
  todayInRiyadh,
  type AccountRecord,
} from '@knazawy/shared';
import { KaramLoader } from '@knazawy/ui-shell';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { fill, useChrome, useCommon, useCopy, useLabel } from '../lib/i18n';
import { ApiError, api, clearSession } from '../lib/session';

type TileLabel =
  | 'tileMealWaiting'
  | 'tileMealActive'
  | 'tileMealRejected'
  | 'tileMealDrafts'
  | 'tileRoomWaiting'
  | 'tileRoomAccepted'
  | 'tileRoomRejected'
  | 'tileInvoicesOverdue'
  | 'tileDisputesOpen';

interface Tile {
  key: string;
  label: TileLabel;
  count: number;
  href: string;
  /** Something the airline should act on or look at now. */
  urgent: boolean;
}

interface Recent {
  id: string;
  number: string;
  href: string;
  kind: 'meal' | 'room';
  amount: number;
  date: string;
  status: string;
  tone: string;
  sortKey: string;
}

/**
 * The airline's first screen: where every request stands right now, then the latest requests
 * with their status, so nobody has to open each list to find out what Karam decided.
 */
export default function HomePage() {
  const t = useCopy(portalHomeCopy);
  const common = useCommon();
  const chrome = useChrome();
  const label = useLabel();
  const [account, setAccount] = useState<AccountRecord | null>(null);
  const [tiles, setTiles] = useState<Tile[] | null>(null);
  const [recent, setRecent] = useState<Recent[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    void api
      .account()
      .then(async (next) => {
        setAccount(next);
        if (!isAirlineRole(next.role)) return;
        const loaded = await loadStatus(next, label);
        setTiles(loaded.tiles);
        setRecent(loaded.recent);
      })
      .catch((caught: unknown) => {
        if (caught instanceof ApiError && caught.status === 401) {
          clearSession();
          window.location.assign('/login');
          return;
        }
        setError(caught instanceof Error ? caught.message : t.loadFailed);
      });
    // The label function only changes with the language; the counts do not depend on it.
  }, []);

  if (error) {
    return (
      <p className="kz-error" role="alert">
        {error}
      </p>
    );
  }
  if (!account) return <KaramLoader label={chrome.loading} fullPage />;

  if (!isAirlineRole(account.role)) {
    return (
      <section className="kz-stack">
        <div className="kz-page-head">
          <h1>{account.organisationName}</h1>
          <p>{t.notAirline}</p>
        </div>
      </section>
    );
  }

  const financeUser = account.role === 'AIRLINE_FINANCE';
  const canAskMeals = can(account.role, 'service_requests', 'C');
  const canAskRooms = can(account.role, 'room_requests', 'C');

  return (
    <section className="kz-stack">
      <header className="kz-partner-hero">
        <div className="kz-partner-hero-copy">
          <p className="kz-eyebrow">{financeUser ? t.eyebrowFinance : t.eyebrowService}</p>
          <h1>{account.organisationName}</h1>
          <p>{financeUser ? t.leadFinance : t.leadService}</p>
          <div className="kz-row-actions">
            {canAskMeals ? (
              <Link className="kz-button" href="/requests">
                {t.newMealRequest}
              </Link>
            ) : null}
            {canAskRooms ? (
              <Link className="kz-button kz-button-outline" href="/room-requests">
                {t.newRoomRequest}
              </Link>
            ) : null}
            {!canAskMeals && can(account.role, 'invoices', 'R') ? (
              <Link className="kz-button" href="/invoices">
                {t.reviewInvoices}
              </Link>
            ) : null}
          </div>
        </div>
        <div className="kz-partner-stamp">
          <span>{t.yourOrganisation}</span>
          <strong>{account.organisationCode}</strong>
          <small>{t.privateAccess}</small>
        </div>
      </header>

      <section className="kz-stack" aria-labelledby="status-title">
        <h2 id="status-title">{t.statusTitle}</h2>
        {tiles === null ? (
          <p className="kz-help">{t.loadingStatus}</p>
        ) : (
          <div className="kz-home-tiles">
            {tiles.map((tile) => (
              <Link
                key={tile.key}
                href={tile.href}
                className="kz-home-tile"
                data-urgent={tile.urgent && tile.count > 0 ? 'true' : undefined}
              >
                <span className="kz-home-tile-count">{tile.count}</span>
                <span className="kz-home-tile-label">{t[tile.label]}</span>
                <span className="kz-home-tile-open">{t.open} ›</span>
              </Link>
            ))}
          </div>
        )}
      </section>

      {can(account.role, 'service_requests', 'R') || can(account.role, 'room_requests', 'R') ? (
        <section className="kz-panel kz-stack" aria-labelledby="recent-title">
          <h2 id="recent-title">{t.recentTitle}</h2>
          {tiles !== null && recent.length === 0 ? (
            <p className="kz-empty">{t.recentEmpty}</p>
          ) : (
            <div className="kz-table-wrap">
              <table className="kz-table">
                <thead>
                  <tr>
                    <th>{t.colRequest}</th>
                    <th>{t.colWhat}</th>
                    <th>{t.colWhen}</th>
                    <th>{t.colStatus}</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <Link href={row.href}>
                          <strong>{row.number}</strong>
                        </Link>
                      </td>
                      <td>
                        {row.kind === 'meal'
                          ? fill(t.mealKind, { portions: row.amount })
                          : fill(t.roomKind, { rooms: row.amount })}
                      </td>
                      <td>{formatDisplayDate(row.date)}</td>
                      <td>
                        <span className="kz-status" data-tone={row.tone}>
                          {row.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      <div className="kz-home-grid">
        {can(account.role, 'distribution', 'R') ? (
          <Link className="kz-panel kz-home-card" href="/deliveries">
            <h2>{common.deliveries}</h2>
            <p>{t.deliveriesText}</p>
          </Link>
        ) : null}
        {can(account.role, 'invoices', 'R') ? (
          <Link className="kz-panel kz-home-card" href="/invoices">
            <h2>{common.invoices}</h2>
            <p>{t.invoicesText}</p>
          </Link>
        ) : null}
        {can(account.role, 'ledger', 'R') ? (
          <Link className="kz-panel kz-home-card" href="/ledger">
            <h2>{common.ledger}</h2>
            <p>{t.ledgerText}</p>
          </Link>
        ) : null}
        {can(account.role, 'service_rates', 'R') ? (
          <Link className="kz-panel kz-home-card" href="/rates">
            <h2>{common.rateCards}</h2>
            <p>{t.ratesText}</p>
          </Link>
        ) : null}
      </div>
    </section>
  );
}

async function loadStatus(
  account: AccountRecord,
  label: (english: string) => string,
): Promise<{ tiles: Tile[]; recent: Recent[] }> {
  const role = account.role;
  const today = todayInRiyadh();
  const safe = <T,>(load: () => Promise<T>): Promise<T | null> => load().catch(() => null);
  const [meals, rooms, invoices, disputes] = await Promise.all([
    can(role, 'service_requests', 'R') ? safe(() => api.listRequests()) : null,
    can(role, 'room_requests', 'R') ? safe(() => api.listRoomRequests()) : null,
    can(role, 'invoices', 'R') ? safe(() => api.listInvoices()) : null,
    can(role, 'disputes', 'R') ? safe(() => api.listDisputes()) : null,
  ]);

  const tiles: Tile[] = [];
  if (meals) {
    const count = (statuses: string[]) =>
      meals.filter((row) => statuses.includes(row.status)).length;
    tiles.push(
      {
        key: 'mw',
        label: 'tileMealWaiting',
        count: count(['SUBMITTED']),
        href: '/requests',
        urgent: false,
      },
      {
        key: 'ma',
        label: 'tileMealActive',
        count: count(['ACCEPTED', 'IN_PRODUCTION', 'DISPATCHED']),
        href: '/requests',
        urgent: false,
      },
      {
        key: 'mr',
        label: 'tileMealRejected',
        count: count(['REJECTED']),
        href: '/requests',
        urgent: true,
      },
      {
        key: 'md',
        label: 'tileMealDrafts',
        count: count(['DRAFT']),
        href: '/requests',
        urgent: true,
      },
    );
  }
  if (rooms) {
    const count = (status: string) => rooms.filter((row) => row.status === status).length;
    tiles.push(
      {
        key: 'rw',
        label: 'tileRoomWaiting',
        count: count('SUBMITTED'),
        href: '/room-requests',
        urgent: false,
      },
      {
        key: 'ra',
        label: 'tileRoomAccepted',
        count: count('ACCEPTED'),
        href: '/room-requests',
        urgent: false,
      },
      {
        key: 'rr',
        label: 'tileRoomRejected',
        count: count('REJECTED'),
        href: '/room-requests',
        urgent: true,
      },
    );
  }
  if (invoices) {
    tiles.push({
      key: 'io',
      label: 'tileInvoicesOverdue',
      count: invoices.filter(
        (row) =>
          row.kind === 'INVOICE' &&
          row.status === 'ISSUED' &&
          row.dueOn !== null &&
          row.dueOn < today,
      ).length,
      href: '/invoices',
      urgent: true,
    });
  }
  if (disputes) {
    tiles.push({
      key: 'do',
      label: 'tileDisputesOpen',
      count: disputes.filter((row) => row.status === 'OPEN').length,
      href: '/disputes',
      urgent: false,
    });
  }

  const recent: Recent[] = [
    ...(meals ?? [])
      .filter((row) => row.status !== 'DRAFT')
      .map((row) => ({
        id: row.id,
        number: row.number,
        href: '/requests',
        kind: 'meal' as const,
        amount: row.lines.reduce((sum, line) => sum + line.quantity, 0),
        date: row.serviceDate,
        status: label(REQUEST_STATUS_LABELS[row.status]),
        tone: statusTone(row.status),
        sortKey: row.submittedAt ?? row.serviceDate,
      })),
    ...(rooms ?? [])
      .filter((row) => row.status !== 'DRAFT')
      .map((row) => ({
        id: row.id,
        number: row.number,
        href: '/room-requests',
        kind: 'room' as const,
        amount: row.lines.reduce((sum, line) => sum + line.rooms, 0),
        date: row.checkIn,
        status: label(ROOM_REQUEST_STATUS_LABELS[row.status]),
        tone: roomRequestStatusTone(row.status),
        sortKey: row.submittedAt ?? row.checkIn,
      })),
  ]
    .sort((left, right) => right.sortKey.localeCompare(left.sortKey))
    .slice(0, 8);

  return { tiles, recent };
}
