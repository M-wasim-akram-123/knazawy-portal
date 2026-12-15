'use client';

import type { SessionUser } from '@knazawy/auth-client';
import { staffHomeCopy } from '@knazawy/i18n';
import {
  REQUEST_STATUS_LABELS,
  can,
  canDecideRoomRequest,
  formatDisplayDate,
  statusTone,
  todayInRiyadh,
  type ServiceRequestRecord,
} from '@knazawy/shared';
import { KaramLoader } from '@knazawy/ui-shell';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { fill, useChrome, useCommon, useCopy, useLabel } from '../lib/i18n';
import { api, readSessionUser } from '../lib/session';
import { stepsFor, workspaceName } from '../lib/workspaces';

type TileLabel =
  | 'tileOrdersWaiting'
  | 'tileOrdersToday'
  | 'tileRoomsWaiting'
  | 'tileLowStock'
  | 'tileToInvoice'
  | 'tileOverdue'
  | 'tileDisputes'
  | 'tileRecipes'
  | 'tileTillText';

interface Tile {
  key: string;
  label: TileLabel;
  /** Null for a tile that is a shortcut, not a count. */
  count: number | null;
  href: string;
  /** Work someone must do: shown amber when above zero. */
  urgent: boolean;
}

/**
 * The first screen after signing in: what is waiting for this person, as numbers they can open,
 * then the next airline orders, then their daily steps. Each count is only fetched when the
 * role may open the list it links to.
 */
export default function HomePage() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [tiles, setTiles] = useState<Tile[] | null>(null);
  const [comingUp, setComingUp] = useState<ServiceRequestRecord[]>([]);
  const chrome = useChrome();
  const common = useCommon();
  const label = useLabel();
  const t = useCopy(staffHomeCopy);

  useEffect(() => {
    const session = readSessionUser();
    setUser(session);
    if (!session) return;
    void loadTiles(session).then(({ tiles: next, upcoming }) => {
      setTiles(next);
      setComingUp(upcoming);
    });
  }, []);

  if (!user) return <KaramLoader label={chrome.loading} fullPage />;
  const steps = stepsFor(user.role, chrome);
  const today = todayInRiyadh();
  const waiting = (tiles ?? []).filter((tile) => tile.urgent && (tile.count ?? 0) > 0);

  return (
    <div className="kz-dashboard">
      <header className="kz-home-head">
        <p className="kz-eyebrow">Karam / {workspaceName(user.role, chrome)}</p>
        <h1>{fill(t.greeting, { name: user.name.split(' ')[0] || user.name })}</h1>
        <p>{fill(t.todayIs, { date: formatDisplayDate(today) })}</p>
      </header>

      <section className="kz-dashboard-section" aria-labelledby="attention-title">
        <div className="kz-section-heading">
          <h2 id="attention-title">{t.attentionTitle}</h2>
        </div>
        {tiles === null ? (
          <p className="kz-help">{t.loadingCounts}</p>
        ) : (
          <>
            {waiting.length === 0 ? <p className="kz-home-clear">{t.allClear}</p> : null}
            <div className="kz-home-tiles">
              {tiles.map((tile) => (
                <Link
                  key={tile.key}
                  href={tile.href}
                  className="kz-home-tile"
                  data-urgent={tile.urgent && (tile.count ?? 0) > 0 ? 'true' : undefined}
                >
                  <span
                    className="kz-home-tile-count"
                    data-shortcut={tile.count === null ? 'true' : undefined}
                  >
                    {tile.count ?? t.tileTill}
                  </span>
                  <span className="kz-home-tile-label">{t[tile.label]}</span>
                  <span className="kz-home-tile-open">{t.open} ›</span>
                </Link>
              ))}
            </div>
          </>
        )}
      </section>

      {can(user.role, 'service_requests', 'R') ? (
        <section className="kz-dashboard-section kz-panel" aria-labelledby="coming-up-title">
          <h2 id="coming-up-title">{t.comingUpTitle}</h2>
          {comingUp.length === 0 ? (
            <p className="kz-empty">{t.comingUpEmpty}</p>
          ) : (
            <div className="kz-table-wrap">
              <table className="kz-table">
                <thead>
                  <tr>
                    <th>{t.colOrder}</th>
                    <th>{t.colAirline}</th>
                    <th>{t.colWhen}</th>
                    <th>{t.colPortions}</th>
                    <th>{t.colStatus}</th>
                  </tr>
                </thead>
                <tbody>
                  {comingUp.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <Link href="/requests">
                          <strong>{row.number}</strong>
                        </Link>
                      </td>
                      <td>
                        {row.airlineName}
                        <span className="kz-help"> · {row.flightNumber}</span>
                      </td>
                      <td>
                        {formatDisplayDate(row.serviceDate)}
                        <span className="kz-help"> · {row.deliveryTime}</span>
                      </td>
                      <td>{row.lines.reduce((sum, line) => sum + line.quantity, 0)}</td>
                      <td>
                        <span className="kz-status" data-tone={statusTone(row.status)}>
                          {label(REQUEST_STATUS_LABELS[row.status])}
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

      {steps.length > 0 ? (
        <section className="kz-dashboard-section" aria-labelledby="your-work-title">
          <div className="kz-section-heading">
            <div>
              <h2 id="your-work-title">{common.yourWork}</h2>
              <p>{t.stepsIntro}</p>
            </div>
          </div>
          <div className="kz-quick-grid">
            {steps.map((step, index) => (
              <Link className="kz-quick-card" href={step.href} key={step.href}>
                <span className="kz-quick-card-top">
                  <span className="kz-quick-number">{String(index + 1).padStart(2, '0')}</span>
                </span>
                <span className="kz-quick-title">{step.title}</span>
                <span className="kz-quick-description">{step.description}</span>
                <span className="kz-quick-arrow" aria-hidden="true">
                  &gt;
                </span>
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

/** Each count the role may see, fetched together. A list that fails to load shows no tile. */
async function loadTiles(
  user: SessionUser,
): Promise<{ tiles: Tile[]; upcoming: ServiceRequestRecord[] }> {
  const role = user.role;
  const today = todayInRiyadh();
  const safe = <T,>(load: () => Promise<T>): Promise<T | null> => load().catch(() => null);
  const live = ['ACCEPTED', 'IN_PRODUCTION', 'DISPATCHED'];

  const [requests, rooms, low, billable, invoices, disputes, recipes] = await Promise.all([
    can(role, 'service_requests', 'R') ? safe(() => api.listRequests()) : null,
    canDecideRoomRequest(role) ? safe(() => api.listRoomRequests()) : null,
    can(role, 'stock', 'R') ? safe(() => api.listLowStock()) : null,
    can(role, 'invoices', 'C') ? safe(() => api.listBillableRequests()) : null,
    can(role, 'invoices', 'R') ? safe(() => api.listInvoices()) : null,
    can(role, 'disputes', 'R') ? safe(() => api.listDisputes()) : null,
    can(role, 'recipes', 'A') ? safe(() => api.listRecipes()) : null,
  ]);

  const tiles: Tile[] = [];
  const add = (tile: Tile) => tiles.push(tile);
  if (requests && can(role, 'service_requests', 'A')) {
    add({
      key: 'orders-waiting',
      label: 'tileOrdersWaiting',
      count: requests.filter((row) => row.status === 'SUBMITTED').length,
      href: '/requests',
      urgent: true,
    });
  }
  if (requests) {
    add({
      key: 'orders-today',
      label: 'tileOrdersToday',
      count: requests.filter((row) => row.serviceDate === today && live.includes(row.status))
        .length,
      href: '/requests',
      urgent: false,
    });
  }
  if (rooms) {
    add({
      key: 'rooms-waiting',
      label: 'tileRoomsWaiting',
      count: rooms.filter((row) => row.status === 'SUBMITTED').length,
      href: '/room-requests',
      urgent: true,
    });
  }
  if (low) {
    add({ key: 'low', label: 'tileLowStock', count: low.length, href: '/store', urgent: true });
  }
  if (billable) {
    add({
      key: 'to-invoice',
      label: 'tileToInvoice',
      count: billable.length,
      href: '/invoices',
      urgent: true,
    });
  }
  if (invoices) {
    add({
      key: 'overdue',
      label: 'tileOverdue',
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
    add({
      key: 'disputes',
      label: 'tileDisputes',
      count: disputes.filter((row) => row.status === 'OPEN').length,
      href: '/disputes',
      urgent: true,
    });
  }
  if (recipes) {
    add({
      key: 'recipes',
      label: 'tileRecipes',
      count: recipes.filter((row) => row.active && row.status === 'DRAFT').length,
      href: '/recipes',
      urgent: true,
    });
  }

  const upcoming = (requests ?? [])
    .filter((row) => row.serviceDate >= today && live.includes(row.status))
    .sort((left, right) =>
      `${left.serviceDate} ${left.deliveryTime}`.localeCompare(
        `${right.serviceDate} ${right.deliveryTime}`,
      ),
    )
    .slice(0, 6);

  return { tiles, upcoming };
}
