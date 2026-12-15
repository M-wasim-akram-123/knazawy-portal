'use client';

import type { SessionUser } from '@knazawy/auth-client';
import { issuesCopy } from '@knazawy/i18n';
import {
  BASE_UNIT_LABELS,
  STOCK_ISSUE_REASON_LABELS,
  can,
  formatDisplayDate,
  todayInRiyadh,
} from '@knazawy/shared';
import type {
  ItemRecord,
  LocationRecord,
  StockIssueReason,
  StockIssueRecord,
  StockOnHandRecord,
} from '@knazawy/shared';
import { FormDialog, KaramLoader, Pagination, usePage } from '@knazawy/ui-shell';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

import { explainApiError } from '../../lib/explain';
import { fill, useCommon, useCopy, useLabel } from '../../lib/i18n';
import { api, readSessionUser } from '../../lib/session';
import { Field } from '../master/Field';

import { ListSearch, choicesFrom, useListSearch } from './ListTools';
import { StockLinesTable, linesSummary } from './StockLines';

interface DraftLine {
  key: string;
  itemId: string;
  quantity: string;
}

const REASONS = Object.keys(STOCK_ISSUE_REASON_LABELS) as StockIssueReason[];

export function IssuesScreen() {
  const t = useCopy(issuesCopy);
  const common = useCommon();
  const label = useLabel();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [items, setItems] = useState<ItemRecord[]>([]);
  const [locations, setLocations] = useState<LocationRecord[]>([]);
  const [stock, setStock] = useState<StockOnHandRecord[]>([]);
  const [issues, setIssues] = useState<StockIssueRecord[]>([]);
  const [locationId, setLocationId] = useState('');
  const [issuedOn, setIssuedOn] = useState(todayInRiyadh());
  const [reason, setReason] = useState<StockIssueReason>('KITCHEN_USE');
  const [note, setNote] = useState('');
  const [lines, setLines] = useState<DraftLine[]>([]);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [saving, setSaving] = useState(false);
  const [ready, setReady] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    const session = readSessionUser();
    setUser(session);
    setReady(true);
    if (!session) return;
    void Promise.all([api.listItems(), api.listLocations(), api.listStock(), api.listIssues()])
      .then(([nextItems, nextLocations, nextStock, nextIssues]) => {
        const openItems = nextItems.filter((item) => item.active);
        const openLocations = nextLocations.filter((location) => location.active);
        setItems(openItems);
        setLocations(openLocations);
        setStock(nextStock);
        setIssues(nextIssues);
        setLocationId(openLocations[0]?.id ?? '');
        setLines([blankLine(openItems[0]?.id ?? '')]);
      })
      .catch((caught: unknown) => setError(explainApiError(caught, setUser)));
  }, []);

  const onHand = useMemo(() => {
    const totals = new Map<string, number>();
    for (const row of stock) {
      const key = `${row.itemId}:${row.locationId}`;
      totals.set(key, (totals.get(key) ?? 0) + Number(row.quantityBase));
    }
    return totals;
  }, [stock]);

  const filters = useListSearch(issues, issueText, issueLocation);
  const page = usePage(filters.shown, 15);
  const locationChoices = useMemo(
    () =>
      choicesFrom(
        issues,
        (row) => row.locationId,
        (row) => row.locationName,
      ),
    [issues],
  );

  if (!ready) return <KaramLoader label={t.loading} fullPage />;
  if (!user) {
    return (
      <p>
        <Link href="/login">{common.signIn}</Link> {t.signInSuffix}
      </p>
    );
  }

  const canIssue = can(user.role, 'stock', 'C');
  const opened = issues.find((row) => row.id === openId) ?? null;
  const itemById = new Map(items.map((item) => [item.id, item]));

  return (
    <section className="kz-stack">
      <div className="kz-page-head kz-page-action-head">
        <div>
          <h1>{common.menuIssueStock}</h1>
          <p>{t.intro}</p>
        </div>
        {canIssue ? (
          <button
            className="kz-button kz-form-dialog-trigger"
            type="button"
            aria-haspopup="dialog"
            onClick={() => {
              setError('');
              setDialogOpen(true);
            }}
          >
            {t.newIssue}
          </button>
        ) : null}
      </div>
      {!canIssue ? <p>{t.cannotIssue}</p> : null}
      {canIssue ? (
        <>
          {error && !dialogOpen ? (
            <p className="kz-error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="kz-workspace kz-workspace-single">
            <FormDialog
              buttonLabel={t.newIssue}
              title={t.newIssue}
              showTrigger={false}
              isOpen={dialogOpen}
              onOpenChange={setDialogOpen}
            >
              {({ close }) => (
                <form
                  className="kz-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    setError('');
                    setSaved('');
                    setSaving(true);
                    void api
                      .createIssue({
                        locationId,
                        issuedOn,
                        reason,
                        note: note.trim() || undefined,
                        lines: lines.map((line) => ({
                          itemId: line.itemId,
                          quantity: line.quantity,
                        })),
                      })
                      .then((issue) => {
                        setIssues((current) => [issue, ...current]);
                        setSaved(fill(t.posted, { number: issue.number }));
                        setLines([blankLine(items[0]?.id ?? '')]);
                        setNote('');
                        return api.listStock().then((nextStock) => {
                          setStock(nextStock);
                          close();
                        });
                      })
                      .catch((caught: unknown) => setError(explainApiError(caught, setUser)))
                      .finally(() => setSaving(false));
                  }}
                >
                  <Field label={t.fromLocation}>
                    <select
                      value={locationId}
                      onChange={(event) => setLocationId(event.target.value)}
                      required
                    >
                      {locations.map((location) => (
                        <option key={location.id} value={location.id}>
                          {location.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label={t.issueDate} hint={t.dateHint}>
                    <input
                      type="date"
                      value={issuedOn}
                      onChange={(event) => setIssuedOn(event.target.value)}
                      required
                    />
                  </Field>
                  <Field label={t.reason}>
                    <select
                      value={reason}
                      onChange={(event) => setReason(event.target.value as StockIssueReason)}
                    >
                      {REASONS.map((value) => (
                        <option key={value} value={value}>
                          {label(STOCK_ISSUE_REASON_LABELS[value])}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label={t.note} hint={t.noteHint}>
                    <input
                      value={note}
                      onChange={(event) => setNote(event.target.value)}
                      maxLength={200}
                    />
                  </Field>
                  <div className="kz-table-wrap">
                    <table className="kz-table">
                      <thead>
                        <tr>
                          <th>{t.item}</th>
                          <th>{t.quantity}</th>
                          <th>{t.onHand}</th>
                          <th></th>
                        </tr>
                      </thead>
                      <tbody>
                        {lines.map((line) => {
                          const item = itemById.get(line.itemId);
                          const unit = item ? label(BASE_UNIT_LABELS[item.baseUnit]) : '';
                          const available = item
                            ? (onHand.get(`${item.id}:${locationId}`) ?? 0)
                            : 0;
                          return (
                            <tr key={line.key}>
                              <td>
                                <select
                                  value={line.itemId}
                                  onChange={(event) =>
                                    updateLine(line.key, { itemId: event.target.value })
                                  }
                                  required
                                >
                                  {items.map((option) => (
                                    <option key={option.id} value={option.id}>
                                      {option.name}
                                    </option>
                                  ))}
                                </select>
                              </td>
                              <td>
                                <input
                                  inputMode="decimal"
                                  value={line.quantity}
                                  onChange={(event) =>
                                    updateLine(line.key, { quantity: event.target.value })
                                  }
                                  placeholder={unit ? fill(t.inUnit, { unit }) : ''}
                                  required
                                />
                              </td>
                              <td>{item ? `${available} ${unit}` : '—'}</td>
                              <td>
                                {lines.length > 1 ? (
                                  <button
                                    type="button"
                                    className="kz-button-quiet"
                                    onClick={() =>
                                      setLines((current) =>
                                        current.filter((entry) => entry.key !== line.key),
                                      )
                                    }
                                  >
                                    {t.remove}
                                  </button>
                                ) : null}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <button
                    type="button"
                    className="kz-button-quiet"
                    onClick={() =>
                      setLines((current) => [...current, blankLine(items[0]?.id ?? '')])
                    }
                  >
                    {t.addLine}
                  </button>
                  {error ? (
                    <p className="kz-error" role="alert">
                      {error}
                    </p>
                  ) : null}
                  <button
                    className="kz-button"
                    type="submit"
                    disabled={saving || lines.length === 0 || !locationId}
                  >
                    {saving ? t.issuing : t.issueStock}
                  </button>
                </form>
              )}
            </FormDialog>
            {saved ? <p role="status">{saved}</p> : null}
            <div className="kz-panel kz-table-wrap kz-stack">
              <h2>{t.issues}</h2>
              {issues.length === 0 ? (
                <p className="kz-empty">{t.noIssues}</p>
              ) : (
                <>
                  <ListSearch
                    filters={filters}
                    copy={t}
                    choiceLabel={t.location}
                    choiceAll={t.allLocations}
                    choices={locationChoices}
                    onChange={() => page.setPage(1)}
                  />
                  {filters.shown.length === 0 ? (
                    <p className="kz-empty">{t.noMatches}</p>
                  ) : (
                    <table className="kz-table">
                      <thead>
                        <tr>
                          <th>{t.number}</th>
                          <th>{t.date}</th>
                          <th>{t.location}</th>
                          <th>{t.reason}</th>
                          <th>{t.lines}</th>
                          <th className="kz-row-action">{t.action}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {page.rows.map((issue) => (
                          <tr
                            key={issue.id}
                            className="kz-row-clickable"
                            onClick={() => setOpenId(issue.id)}
                          >
                            <td className="kz-col-number">
                              <strong>{issue.number}</strong>
                            </td>
                            <td className="kz-nowrap">{formatDisplayDate(issue.issuedOn)}</td>
                            <td className="kz-col-place">{issue.locationName}</td>
                            <td className="kz-nowrap">
                              <span
                                className="kz-status"
                                data-tone={issue.reason === 'KITCHEN_USE' ? 'draft' : 'problem'}
                              >
                                {label(STOCK_ISSUE_REASON_LABELS[issue.reason])}
                              </span>
                            </td>
                            <td className="kz-nowrap">{linesSummary(issue.lines, t)}</td>
                            <td className="kz-row-action">
                              <button
                                type="button"
                                className="kz-button-quiet"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  setOpenId(issue.id);
                                }}
                              >
                                {t.open}
                              </button>
                            </td>
                          </tr>
                        ))}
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
                </>
              )}
            </div>
            <FormDialog
              buttonLabel={opened?.number ?? ''}
              title={opened ? fill(t.issueTitle, { number: opened.number }) : ''}
              showTrigger={false}
              isOpen={opened !== null}
              onOpenChange={(isOpen) => {
                if (!isOpen) setOpenId(null);
              }}
            >
              {() =>
                opened ? (
                  <div className="kz-stack">
                    <dl className="kz-facts">
                      <div>
                        <dt>{t.location}</dt>
                        <dd>{opened.locationName}</dd>
                      </div>
                      <div>
                        <dt>{t.date}</dt>
                        <dd>{formatDisplayDate(opened.issuedOn)}</dd>
                      </div>
                      <div>
                        <dt>{t.reason}</dt>
                        <dd>{label(STOCK_ISSUE_REASON_LABELS[opened.reason])}</dd>
                      </div>
                      {opened.note ? (
                        <div>
                          <dt>{t.note}</dt>
                          <dd>{opened.note}</dd>
                        </div>
                      ) : null}
                    </dl>
                    <StockLinesTable lines={opened.lines} copy={t} />
                  </div>
                ) : null
              }
            </FormDialog>
          </div>
        </>
      ) : null}
    </section>
  );

  function updateLine(key: string, patch: Partial<DraftLine>): void {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  }
}

function blankLine(itemId = ''): DraftLine {
  return { key: `${Date.now()}-${Math.random()}`, itemId, quantity: '' };
}

function issueText(row: StockIssueRecord): string {
  return [
    row.number,
    row.locationName,
    row.note ?? '',
    ...row.lines.map((line) => line.itemName),
  ].join(' ');
}

function issueLocation(row: StockIssueRecord): string {
  return row.locationId;
}
