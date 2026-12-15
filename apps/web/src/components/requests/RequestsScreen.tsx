'use client';

import type { SessionUser } from '@knazawy/auth-client';
import { staffRequestsCopy } from '@knazawy/i18n';
import {
  BASE_UNIT_LABELS,
  DELIVERY_POINT_LABELS,
  RECIPE_KIND_LABELS,
  REQUEST_STATUS_LABELS,
  amendmentError,
  can,
  formatDisplayDate,
  formatRiyadhDateTime,
  isPastCutOff,
  passengerTotal,
  requestProgress,
  statusTone,
  type FulfilmentRecord,
  type RequestStatus,
  type ServiceRequestRecord,
} from '@knazawy/shared';
import {
  ConfirmDialog,
  FormDialog,
  KaramLoader,
  Pagination,
  ProgressSteps,
  RequestFilters,
  StatusTabs,
  usePage,
  useRequestFilters,
} from '@knazawy/ui-shell';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

import { explainApiError } from '../../lib/explain';
import { fill, useCommon, useCopy, useLabel } from '../../lib/i18n';
import { api, readSessionUser } from '../../lib/session';

type Queue = 'waiting' | 'accepted' | 'underway' | 'done' | 'closed' | 'all';

const QUEUE_STATUSES: Record<Exclude<Queue, 'all'>, readonly RequestStatus[]> = {
  waiting: ['SUBMITTED'],
  accepted: ['ACCEPTED'],
  underway: ['IN_PRODUCTION', 'DISPATCHED'],
  done: ['DELIVERED', 'INVOICED'],
  closed: ['REJECTED', 'CANCELLED'],
};

type Confirm = 'accept' | 'acceptShort' | 'cancel' | null;
type Mode = 'view' | 'reject' | 'edit';

export function RequestsScreen() {
  const t = useCopy(staffRequestsCopy);
  const common = useCommon();
  const label = useLabel();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [ready, setReady] = useState(false);
  const [requests, setRequests] = useState<ServiceRequestRecord[]>([]);
  const [queue, setQueue] = useState<Queue | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>('view');
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [reason, setReason] = useState('');
  const [changeReason, setChangeReason] = useState('');
  const [portions, setPortions] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);
  const [stock, setStock] = useState<FulfilmentRecord | null>(null);
  const [stockError, setStockError] = useState('');
  const [stockVersion, setStockVersion] = useState(0);
  const [showIngredients, setShowIngredients] = useState(false);

  useEffect(() => {
    const session = readSessionUser();
    setUser(session);
    setReady(true);
    if (!session) return;
    void api
      .listRequests()
      .then(setRequests)
      .catch((caught: unknown) => setError(explainApiError(caught, setUser)));
  }, []);

  const counts = useMemo(() => {
    const out = { waiting: 0, accepted: 0, underway: 0, done: 0, closed: 0, all: requests.length };
    for (const row of requests) {
      for (const [key, statuses] of Object.entries(QUEUE_STATUSES)) {
        if (statuses.includes(row.status)) out[key as Exclude<Queue, 'all'>] += 1;
      }
    }
    return out;
  }, [requests]);

  // Open on the work that is waiting; with nothing waiting, show everything.
  const activeQueue: Queue = queue ?? (counts.waiting > 0 ? 'waiting' : 'all');

  const queueRows = useMemo(() => {
    const rows =
      activeQueue === 'all'
        ? [...requests]
        : requests.filter((row) => QUEUE_STATUSES[activeQueue].includes(row.status));
    // Waiting orders: soonest service first, so the most urgent decision is on top.
    return rows.sort((left, right) => {
      const a = `${left.serviceDate} ${left.deliveryTime}`;
      const b = `${right.serviceDate} ${right.deliveryTime}`;
      return activeQueue === 'waiting' ? a.localeCompare(b) : b.localeCompare(a);
    });
  }, [requests, activeQueue]);

  const filters = useRequestFilters(queueRows, requestSearchText);
  const page = usePage(filters.shown, 10);

  const selectedStatus = requests.find((row) => row.id === selectedId)?.status ?? null;
  useEffect(() => {
    setStock(null);
    setStockError('');
    if (!selectedId || (selectedStatus !== 'SUBMITTED' && selectedStatus !== 'ACCEPTED')) return;
    let current = true;
    void api
      .requestFulfilment(selectedId)
      .then((record) => {
        if (current) setStock(record);
      })
      .catch((caught: unknown) => {
        if (current) setStockError(explainApiError(caught, setUser));
      });
    return () => {
      current = false;
    };
  }, [selectedId, selectedStatus, stockVersion]);

  if (!ready) return <KaramLoader label={t.loading} fullPage />;
  if (!user) {
    return (
      <p>
        <Link href="/login">{common.signIn}</Link> {t.signInToSee}
      </p>
    );
  }

  const canDecide = can(user.role, 'service_requests', 'A');
  const canChange = can(user.role, 'service_requests', 'U');
  const selected = requests.find((row) => row.id === selectedId) ?? null;
  const selectedStock = selected && stock?.requestId === selected.id ? stock : null;
  const shortIngredients = selectedStock?.ingredients.filter((row) => row.short !== '0') ?? [];
  const isShort = selectedStock !== null && !selectedStock.canFulfil;
  const changeable =
    selected !== null &&
    canChange &&
    amendmentError(
      selected.status,
      isPastCutOff(selected.serviceDate, selected.deliveryTime),
      true,
    ) === null;

  function open(row: ServiceRequestRecord) {
    setSelectedId(row.id);
    setMode('view');
    setConfirm(null);
    setReason('');
    setChangeReason('');
    setShowIngredients(false);
    setPortions(
      Object.fromEntries(row.lines.map((line) => [line.recipeId, String(line.quantity)])),
    );
    setSaved('');
    setError('');
  }

  function replace(record: ServiceRequestRecord) {
    setRequests((current) => current.map((row) => (row.id === record.id ? record : row)));
  }

  async function run(action: () => Promise<string>) {
    setBusy(true);
    setError('');
    setSaved('');
    try {
      const message = await action();
      setSaved(message);
      setMode('view');
      setConfirm(null);
      setStockVersion((version) => version + 1);
    } catch (caught: unknown) {
      setConfirm(null);
      setError(explainApiError(caught, setUser));
    } finally {
      setBusy(false);
    }
  }

  const accept = () =>
    run(async () => {
      const record = await api.acceptRequest(selected!.id);
      replace(record);
      return fill(t.accepted, { number: record.number });
    });

  const reject = () =>
    run(async () => {
      const record = await api.rejectRequest(selected!.id, reason.trim());
      replace(record);
      setReason('');
      return fill(t.rejected, { number: record.number });
    });

  const cancel = () =>
    run(async () => {
      const record = await api.cancelRequest(selected!.id, { acceptCharge: true });
      replace(record);
      return fill(t.cancelledMessage, { number: record.number });
    });

  const saveChange = () =>
    run(async () => {
      const current = selected!;
      const record = await api.amendRequest(current.id, {
        flightNumber: current.flightNumber,
        route: current.route,
        serviceDate: current.serviceDate,
        deliveryTime: current.deliveryTime,
        deliveryPoint: current.deliveryPoint,
        deliveryDetail: current.deliveryDetail ?? undefined,
        adults: current.passengers.adults,
        children: current.passengers.children,
        infants: current.passengers.infants,
        crew: current.passengers.crew,
        specialDiets: current.passengers.specialDiets,
        specialDietNote: current.specialDietNote ?? undefined,
        note: current.note ?? undefined,
        reason: changeReason.trim(),
        lines: current.lines
          .map((line) => ({
            recipeId: line.recipeId,
            quantity: Number(portions[line.recipeId] ?? line.quantity),
          }))
          .filter((line) => Number.isInteger(line.quantity) && line.quantity > 0),
      });
      replace(record);
      setChangeReason('');
      return fill(t.changed, { number: record.number });
    });

  const tabs = [
    { key: 'waiting', label: t.tabWaiting, count: counts.waiting, tone: 'attention' as const },
    { key: 'accepted', label: t.tabAccepted, count: counts.accepted },
    { key: 'underway', label: t.tabUnderway, count: counts.underway },
    { key: 'done', label: t.tabDone, count: counts.done },
    { key: 'closed', label: t.tabClosed, count: counts.closed },
    { key: 'all', label: t.tabAll, count: counts.all },
  ];

  return (
    <section className="kz-stack">
      <div className="kz-page-head">
        <h1>{common.menuAirlineOrders}</h1>
        <p>{t.intro}</p>
      </div>
      <div className="kz-panel kz-table-wrap kz-stack">
        <StatusTabs
          tabs={tabs}
          active={activeQueue}
          label={t.queueLabel}
          onChange={(key) => {
            setQueue(key as Queue);
            filters.clear();
            page.setPage(1);
          }}
        />
        <RequestFilters
          filters={filters}
          copy={t}
          statusLabel={(status) => label(REQUEST_STATUS_LABELS[status as RequestStatus])}
          onChange={() => page.setPage(1)}
        />
        {queueRows.length === 0 ? (
          <p className="kz-empty">{activeQueue === 'waiting' ? t.nothingWaiting : t.noRequests}</p>
        ) : filters.shown.length === 0 ? (
          <p className="kz-empty">{t.noMatches}</p>
        ) : (
          <table className="kz-table">
            <thead>
              <tr>
                <th>{t.number}</th>
                <th>{t.airline}</th>
                <th>{t.flight}</th>
                <th>{t.serviceDate}</th>
                <th>{t.items}</th>
                <th>{t.status}</th>
                <th className="kz-row-action">{t.action}</th>
              </tr>
            </thead>
            <tbody>
              {page.rows.map((row) => {
                const waiting = row.status === 'SUBMITTED' && canDecide;
                return (
                  <tr
                    key={row.id}
                    className="kz-row-clickable"
                    aria-selected={row.id === selectedId}
                    onClick={() => open(row)}
                  >
                    <td>
                      <strong>{row.number}</strong>
                    </td>
                    <td>{row.airlineName}</td>
                    <td>
                      {row.flightNumber}
                      <span className="kz-help"> · {row.route}</span>
                    </td>
                    <td>
                      {formatDisplayDate(row.serviceDate)}
                      <span className="kz-help"> · {row.deliveryTime}</span>
                    </td>
                    <td>{fill(t.mealsSnacks, countKinds(row))}</td>
                    <td>
                      <span className="kz-status" data-tone={statusTone(row.status)}>
                        {label(REQUEST_STATUS_LABELS[row.status])}
                      </span>
                    </td>
                    <td className="kz-row-action">
                      <button
                        type="button"
                        className={waiting ? 'kz-button' : 'kz-button-quiet'}
                        onClick={(event) => {
                          event.stopPropagation();
                          open(row);
                        }}
                      >
                        {waiting ? t.reviewDecide : t.review}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <Pagination
          page={page.page}
          pageCount={page.pageCount}
          total={page.total}
          from={page.from}
          to={page.to}
          onPage={page.setPage}
          labels={common}
        />
        {saved && !selected ? <p role="status">{saved}</p> : null}
        {error && !selected ? (
          <p className="kz-error" role="alert">
            {error}
          </p>
        ) : null}
      </div>

      <FormDialog
        buttonLabel={selected?.number ?? ''}
        title={selected ? `${selected.number} · ${selected.airlineName}` : ''}
        showTrigger={false}
        isOpen={selected !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) setSelectedId(null);
        }}
      >
        {() =>
          selected ? (
            <div className="kz-order">
              <div className="kz-order-head">
                <span className="kz-status" data-tone={statusTone(selected.status)}>
                  {label(REQUEST_STATUS_LABELS[selected.status])}
                </span>
                <strong className="kz-order-airline">{selected.airlineName}</strong>
                <span className="kz-order-flight">
                  {fill(t.flightRoute, { flight: selected.flightNumber, route: selected.route })}
                </span>
              </div>

              <ProgressSteps
                label={t.status}
                steps={requestProgress(selected.status).map((step) => ({
                  ...step,
                  label: label(step.label),
                }))}
              />

              <dl className="kz-order-facts">
                <div>
                  <dt>{t.factService}</dt>
                  <dd>
                    {formatDisplayDate(selected.serviceDate)} · {selected.deliveryTime}
                  </dd>
                </div>
                <div>
                  <dt>{t.factDelivery}</dt>
                  <dd>
                    {label(DELIVERY_POINT_LABELS[selected.deliveryPoint])}
                    {selected.deliveryDetail ? <small>{selected.deliveryDetail}</small> : null}
                  </dd>
                </div>
                <div>
                  <dt>{t.factCutOff}</dt>
                  <dd>
                    {selected.cutOffAt ? formatRiyadhDateTime(new Date(selected.cutOffAt)) : '—'}
                    <small>{t.factCutOffHint}</small>
                  </dd>
                </div>
                <div>
                  <dt>{t.factPassengers}</dt>
                  <dd>
                    {passengerTotal(selected.passengers)}
                    <small>
                      {fill(t.passengerSplit, {
                        adults: selected.passengers.adults,
                        children: selected.passengers.children,
                        infants: selected.passengers.infants,
                        crew: selected.passengers.crew,
                      })}
                    </small>
                  </dd>
                </div>
                <div>
                  <dt>{t.factSpecialDiets}</dt>
                  <dd>
                    {selected.passengers.specialDiets}
                    {selected.specialDietNote ? <small>{selected.specialDietNote}</small> : null}
                  </dd>
                </div>
                <div>
                  <dt>{t.totalPortions}</dt>
                  <dd>
                    {totalPortions(selected)}
                    <small>{fill(t.mealsSnacks, countKinds(selected))}</small>
                  </dd>
                </div>
              </dl>

              <section className="kz-order-section kz-stack">
                <h3>{t.itemsOrdered}</h3>
                <div className="kz-table-wrap">
                  <table className="kz-table">
                    <thead>
                      <tr>
                        <th>{t.item}</th>
                        <th>{t.type}</th>
                        <th>{t.ordered}</th>
                        {selectedStock ? (
                          <>
                            <th>{t.canMake}</th>
                            <th>{t.stockState}</th>
                          </>
                        ) : null}
                      </tr>
                    </thead>
                    <tbody>
                      {selected.lines.map((line) => {
                        const check = selectedStock?.lines.find(
                          (row) => row.recipeId === line.recipeId,
                        );
                        return (
                          <tr key={line.recipeId}>
                            <td>{line.recipeName}</td>
                            <td>{label(RECIPE_KIND_LABELS[line.kind])}</td>
                            <td>
                              {mode === 'edit' ? (
                                <input
                                  className="kz-qty-input"
                                  type="number"
                                  min={0}
                                  max={999}
                                  value={portions[line.recipeId] ?? String(line.quantity)}
                                  onChange={(event) =>
                                    setPortions((current) => ({
                                      ...current,
                                      [line.recipeId]: event.target.value,
                                    }))
                                  }
                                />
                              ) : (
                                <strong>{line.quantity}</strong>
                              )}
                            </td>
                            {selectedStock ? (
                              <>
                                <td>{check?.checked ? check.canMake : '—'}</td>
                                <td>
                                  {!check?.checked ? (
                                    <span className="kz-stock-pill" data-tone="draft">
                                      {t.noRecipe}
                                    </span>
                                  ) : check.canMake >= line.quantity ? (
                                    <span className="kz-stock-pill" data-tone="done">
                                      {t.enough}
                                    </span>
                                  ) : (
                                    <span className="kz-stock-pill" data-tone="problem">
                                      {fill(t.shortBy, { count: line.quantity - check.canMake })}
                                    </span>
                                  )}
                                </td>
                              </>
                            ) : null}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {selected.status === 'SUBMITTED' || selected.status === 'ACCEPTED' ? (
                  stockError ? (
                    <p className="kz-error" role="alert">
                      {fill(t.stockCheckFailed, { error: stockError })}
                    </p>
                  ) : !selectedStock ? (
                    <p className="kz-help">{t.checkingStock}</p>
                  ) : (
                    <div className="kz-stock-summary" data-tone={isShort ? 'problem' : 'done'}>
                      <div>
                        <strong>{isShort ? t.stockSummaryShort : t.stockSummaryOk}</strong>
                        <span>
                          {isShort
                            ? fill(t.stockSummaryShortText, { count: shortIngredients.length })
                            : t.stockSummaryOkText}
                        </span>{' '}
                        {selectedStock.ingredients.length > 0 ? (
                          <button
                            type="button"
                            className="kz-link-button"
                            onClick={() => setShowIngredients((value) => !value)}
                          >
                            {showIngredients
                              ? t.hideIngredients
                              : fill(t.showIngredients, {
                                  count: selectedStock.ingredients.length,
                                })}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  )
                ) : null}

                {showIngredients && selectedStock ? (
                  <IngredientTable stock={selectedStock} />
                ) : null}
              </section>

              {selected.note || selected.decisionNote || selected.amendments.length > 0 ? (
                <section className="kz-order-section">
                  <h3>{t.notesTitle}</h3>
                  <ul className="kz-order-notes">
                    {selected.note ? (
                      <li>
                        {fill(t.noteFrom, { airline: selected.airlineName, note: selected.note })}
                      </li>
                    ) : null}
                    {selected.decisionNote ? (
                      <li>{fill(t.reason, { reason: selected.decisionNote })}</li>
                    ) : null}
                    {selected.amendments.map((amendment) => (
                      <li key={amendment.id}>
                        <strong>{amendment.number}</strong> {amendment.reason}{' '}
                        <span className="kz-help">({amendment.createdByName})</span>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {error ? (
                <p className="kz-error" role="alert">
                  {error}
                </p>
              ) : null}
              {saved ? (
                <p className="kz-order-saved" role="status">
                  {saved}
                </p>
              ) : null}

              <DecisionBar
                selected={selected}
                mode={mode}
                busy={busy}
                canDecide={canDecide}
                changeable={changeable}
                isShort={isShort}
                reason={reason}
                changeReason={changeReason}
                onReason={setReason}
                onChangeReason={setChangeReason}
                onMode={(next) => {
                  setError('');
                  setSaved('');
                  setMode(next);
                  if (next !== 'edit') {
                    setPortions(
                      Object.fromEntries(
                        selected.lines.map((line) => [line.recipeId, String(line.quantity)]),
                      ),
                    );
                  }
                }}
                onAccept={() => setConfirm(isShort ? 'acceptShort' : 'accept')}
                onReject={() => void reject()}
                onSaveChange={() => void saveChange()}
                onCancel={() => setConfirm('cancel')}
              />

              <ConfirmDialog
                open={confirm === 'accept'}
                title={t.confirmAcceptTitle}
                confirmLabel={t.confirmAccept}
                cancelLabel={t.back}
                busy={busy}
                onConfirm={() => void accept()}
                onCancel={() => setConfirm(null)}
              >
                {fill(t.confirmAcceptText, {
                  number: selected.number,
                  airline: selected.airlineName,
                  portions: totalPortions(selected),
                  date: formatDisplayDate(selected.serviceDate),
                })}
              </ConfirmDialog>
              <ConfirmDialog
                open={confirm === 'acceptShort'}
                title={t.confirmShortTitle}
                confirmLabel={t.confirmAcceptAnyway}
                cancelLabel={t.back}
                tone="danger"
                busy={busy}
                onConfirm={() => void accept()}
                onCancel={() => setConfirm(null)}
              >
                <p>{t.confirmShortText}</p>
                <ul>
                  {shortIngredients.map((row) => (
                    <li key={row.itemId}>
                      <strong>{row.itemName}</strong>: {fill(t.shortBy, { count: row.short })}{' '}
                      {label(BASE_UNIT_LABELS[row.baseUnit])}
                    </li>
                  ))}
                </ul>
                <p>{t.confirmShortQuestion}</p>
              </ConfirmDialog>
              <ConfirmDialog
                open={confirm === 'cancel'}
                title={t.confirmCancelTitle}
                confirmLabel={t.confirmCancel}
                cancelLabel={t.back}
                tone="danger"
                busy={busy}
                onConfirm={() => void cancel()}
                onCancel={() => setConfirm(null)}
              >
                {fill(t.confirmCancelText, {
                  number: selected.number,
                  airline: selected.airlineName,
                })}
              </ConfirmDialog>
            </div>
          ) : null
        }
      </FormDialog>
    </section>
  );
}

/** The buttons at the foot of an open order: what can be done to it now, and nothing else. */
function DecisionBar({
  selected,
  mode,
  busy,
  canDecide,
  changeable,
  isShort,
  reason,
  changeReason,
  onReason,
  onChangeReason,
  onMode,
  onAccept,
  onReject,
  onSaveChange,
  onCancel,
}: {
  selected: ServiceRequestRecord;
  mode: Mode;
  busy: boolean;
  canDecide: boolean;
  changeable: boolean;
  isShort: boolean;
  reason: string;
  changeReason: string;
  onReason: (value: string) => void;
  onChangeReason: (value: string) => void;
  onMode: (mode: Mode) => void;
  onAccept: () => void;
  onReject: () => void;
  onSaveChange: () => void;
  onCancel: () => void;
}) {
  const t = useCopy(staffRequestsCopy);
  const label = useLabel();

  if (mode === 'reject') {
    return (
      <div className="kz-decision-bar">
        <form
          className="kz-decision-form"
          onSubmit={(event) => {
            event.preventDefault();
            onReject();
          }}
        >
          <label className="kz-field">
            <span className="kz-field-label">{t.rejectTitle}</span>
            <textarea
              rows={2}
              value={reason}
              maxLength={300}
              placeholder={t.rejectPlaceholder}
              autoFocus
              onChange={(event) => onReason(event.target.value)}
            />
          </label>
          <div className="kz-decision-bar-actions">
            <button
              type="button"
              className="kz-button kz-button-outline"
              onClick={() => onMode('view')}
            >
              {t.back}
            </button>
            <button
              type="submit"
              className="kz-button kz-button-danger"
              disabled={busy || reason.trim().length < 3}
            >
              {t.confirmReject}
            </button>
          </div>
        </form>
      </div>
    );
  }

  if (mode === 'edit') {
    return (
      <div className="kz-decision-bar">
        <form
          className="kz-decision-form"
          onSubmit={(event) => {
            event.preventDefault();
            onSaveChange();
          }}
        >
          <label className="kz-field">
            <span className="kz-field-label">{t.changeReason}</span>
            <input
              value={changeReason}
              maxLength={300}
              autoFocus
              onChange={(event) => onChangeReason(event.target.value)}
            />
          </label>
          <div className="kz-decision-bar-actions">
            <button
              type="button"
              className="kz-button kz-button-outline"
              onClick={() => onMode('view')}
            >
              {t.stopEditing}
            </button>
            <button
              type="submit"
              className="kz-button"
              disabled={busy || changeReason.trim().length < 3}
            >
              {t.saveChange}
            </button>
          </div>
        </form>
      </div>
    );
  }

  if (selected.status === 'SUBMITTED' && canDecide) {
    return (
      <div className="kz-decision-bar">
        <span className="kz-decision-bar-note" data-tone={isShort ? 'problem' : undefined}>
          {isShort ? t.decideShortHint : t.decideHint}
        </span>
        <div className="kz-decision-bar-actions">
          {changeable ? (
            <button type="button" className="kz-button-quiet" onClick={() => onMode('edit')}>
              {t.editQuantities}
            </button>
          ) : null}
          <button
            type="button"
            className="kz-button kz-button-outline"
            onClick={() => onMode('reject')}
          >
            {t.rejectOrder}
          </button>
          <button type="button" className="kz-button" disabled={busy} onClick={onAccept}>
            {isShort ? t.acceptAnyway : t.acceptOrder}
          </button>
        </div>
      </div>
    );
  }

  if (selected.status === 'ACCEPTED' && changeable) {
    return (
      <div className="kz-decision-bar">
        <span className="kz-decision-bar-note">
          {fill(t.statusNote, {
            status: label(REQUEST_STATUS_LABELS[selected.status]).toLowerCase(),
          })}
        </span>
        <div className="kz-decision-bar-actions">
          <button type="button" className="kz-button kz-button-outline" onClick={onCancel}>
            {t.cancelOrder}
          </button>
          <button type="button" className="kz-button" onClick={() => onMode('edit')}>
            {t.editQuantities}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="kz-decision-bar">
      <span className="kz-decision-bar-note">
        {fill(t.statusNote, {
          status: label(REQUEST_STATUS_LABELS[selected.status]).toLowerCase(),
        })}
      </span>
    </div>
  );
}

function IngredientTable({ stock }: { stock: FulfilmentRecord }) {
  const t = useCopy(staffRequestsCopy);
  const label = useLabel();
  return (
    <div className="kz-table-wrap">
      <table className="kz-table">
        <thead>
          <tr>
            <th>{t.ingredient}</th>
            <th>{t.needed}</th>
            <th>{t.inStock}</th>
            <th>{t.heldForOthers}</th>
            <th>{t.short}</th>
          </tr>
        </thead>
        <tbody>
          {stock.ingredients.map((row) => {
            const unit = label(BASE_UNIT_LABELS[row.baseUnit]);
            return (
              <tr key={row.itemId}>
                <td>{row.itemName}</td>
                <td>
                  {row.needed} {unit}
                </td>
                <td>
                  {row.onHand} {unit}
                </td>
                <td>
                  {row.promised} {unit}
                </td>
                <td>
                  {row.short === '0' ? (
                    <span className="kz-stock-pill" data-tone="done">
                      {t.none}
                    </span>
                  ) : (
                    <span className="kz-stock-pill" data-tone="problem">
                      {row.short} {unit}
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function countKinds(row: ServiceRequestRecord): { meals: number; snacks: number } {
  let meals = 0;
  let snacks = 0;
  for (const line of row.lines) {
    if (line.kind === 'SNACK') snacks += line.quantity;
    else meals += line.quantity;
  }
  return { meals, snacks };
}

function totalPortions(row: ServiceRequestRecord): number {
  return row.lines.reduce((sum, line) => sum + line.quantity, 0);
}

/** What the search box looks in. */
function requestSearchText(row: ServiceRequestRecord): string {
  return [row.number, row.airlineName, row.flightNumber, row.route].join(' ');
}
