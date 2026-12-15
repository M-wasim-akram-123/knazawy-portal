'use client';

import { ApiError } from '@knazawy/api-client';
import {
  POS_APPROVAL_NEEDED,
  cashChange,
  checkVoidNeedsApproval,
  isCardLast4,
  paymentCover,
  posDiscountDecision,
  posTotals,
  voidNeedsApproval,
  type DiscountKind,
  type DiscountScope,
  type PosApprovalInput,
  type PosCheckLineRecord,
  type PosCheckRecord,
  type PosCheckWithTickets,
  type PosFloorTable,
  type PosOpenStayRecord,
  type PosReasonRecord,
  type PosSettingsRecord,
  type PosTender,
  type PosWaiterRecord,
  type Role,
} from '@knazawy/shared';
import { FormDialog, PasswordInput } from '@knazawy/ui-shell';
import { useEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';

import { fill } from '../../lib/i18n';
import { api } from '../../lib/session';
import { Field } from '../master/Field';

import type { TillCopy } from './TillScreen';

type Explain = (caught: unknown) => string;

function isApprovalError(caught: unknown): boolean {
  return (
    caught instanceof ApiError &&
    caught.status === 403 &&
    caught.message.startsWith(POS_APPROVAL_NEEDED)
  );
}

/** Busy, error and "a manager must approve" state for one pop-up's submit. */
function useSubmit(explain: Explain) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [approvalAsked, setApprovalAsked] = useState(false);
  async function submit(work: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (caught: unknown) {
      if (isApprovalError(caught)) setApprovalAsked(true);
      setError(explain(caught));
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, approvalAsked, submit };
}

function TillDialog({
  title,
  description,
  onClose,
  children,
}: {
  title: string;
  description?: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const body = useRef<HTMLDivElement>(null);
  useDialogFocus(body);
  return (
    <FormDialog
      buttonLabel={title}
      title={title}
      description={description}
      showTrigger={false}
      isOpen
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {() => (
        <div className="kz-till-dialog" ref={body}>
          {children}
        </div>
      )}
    </FormDialog>
  );
}

/**
 * Opening a modal dialog moves focus to its close button. The till wants the field the
 * cashier types into next, so this moves focus to the element marked data-autofocus.
 */
export function useDialogFocus(body: RefObject<HTMLElement>): void {
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      body.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [body]);
}

function ErrorLine({ error }: { error: string }) {
  return error ? (
    <p className="kz-error" role="alert">
      {error}
    </p>
  ) : null;
}

function ApprovalFields({
  t,
  value,
  onChange,
  focusFirst = false,
}: {
  t: TillCopy;
  value: PosApprovalInput;
  onChange: (next: PosApprovalInput) => void;
  focusFirst?: boolean;
}) {
  return (
    <div className="kz-till-approval">
      <p>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 3 4 6v6c0 4.5 3.4 8.3 8 9 4.6-.7 8-4.5 8-9V6l-8-3Z" />
          <path d="M9 12l2 2 4-4" />
        </svg>
        {t.needsManager}
      </p>
      <div className="kz-till-two">
        <Field label={t.managerEmail}>
          <input
            type="email"
            autoComplete="off"
            data-autofocus={focusFirst ? true : undefined}
            value={value.email}
            required
            onChange={(event) => onChange({ ...value, email: event.target.value })}
          />
        </Field>
        <Field label={t.managerPassword}>
          <PasswordInput
            autoComplete="new-password"
            value={value.password}
            required
            onChange={(event) => onChange({ ...value, password: event.target.value })}
          />
        </Field>
      </div>
    </div>
  );
}

const NO_APPROVAL: PosApprovalInput = { email: '', password: '' };

// ---------------------------------------------------------------------------------------------

export function OpenTableDialog({
  t,
  table,
  waiters,
  explain,
  onClose,
  onOpen,
}: {
  t: TillCopy;
  table: PosFloorTable;
  waiters: PosWaiterRecord[];
  explain: Explain;
  onClose: () => void;
  onOpen: (input: { waiterId?: string; covers: number }) => Promise<void>;
}) {
  const [waiterId, setWaiterId] = useState(waiters.length === 1 ? waiters[0]!.id : '');
  const [covers, setCovers] = useState(String(Math.min(table.seats, 2)));
  const { busy, error, submit } = useSubmit(explain);
  const count = Number(covers);
  const valid = Number.isInteger(count) && count >= 1 && count <= 99;

  return (
    <TillDialog
      title={fill(t.openTitle, { table: table.name })}
      description={t.openDescription}
      onClose={onClose}
    >
      <form
        className="kz-form"
        onSubmit={(event) => {
          event.preventDefault();
          void submit(() => onOpen({ waiterId: waiterId || undefined, covers: count }));
        }}
      >
        {waiters.length > 0 ? (
          <div className="kz-field">
            <span className="kz-field-label">{t.waiter}</span>
            <div className="kz-till-pills" role="radiogroup" aria-label={t.waiter}>
              {waiters.map((waiter) => (
                <button
                  key={waiter.id}
                  type="button"
                  role="radio"
                  aria-checked={waiterId === waiter.id}
                  onClick={() => setWaiterId(waiter.id)}
                >
                  {waiter.name}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        <div className="kz-field">
          <span className="kz-field-label">{t.covers}</span>
          <div className="kz-till-covers">
            {[1, 2, 3, 4, 5, 6, 8].map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={count === n}
                onClick={() => setCovers(String(n))}
              >
                {n}
              </button>
            ))}
            <input
              type="number"
              min={1}
              max={99}
              value={covers}
              aria-label={t.covers}
              onChange={(event) => setCovers(event.target.value)}
            />
          </div>
        </div>
        <ErrorLine error={error} />
        <button
          className="kz-button kz-till-submit"
          type="submit"
          data-autofocus
          disabled={busy || !valid || (waiters.length > 0 && !waiterId)}
        >
          {busy ? t.working : t.openButton}
        </button>
      </form>
    </TillDialog>
  );
}

// ---------------------------------------------------------------------------------------------

export function DiscountDialog({
  t,
  check,
  settings,
  role,
  reasons,
  explain,
  onClose,
  onDone,
}: {
  t: TillCopy;
  check: PosCheckRecord;
  settings: PosSettingsRecord;
  role: Role;
  reasons: PosReasonRecord[];
  explain: Explain;
  onClose: () => void;
  onDone: (check: PosCheckRecord) => void;
}) {
  const live = check.lines.filter((line) => line.status !== 'VOIDED');
  const categories = [...new Set(live.map((line) => line.category))];
  const choices = reasons.filter(
    (reason) => reason.kind === 'DISCOUNT' || reason.kind === 'COMPLIMENTARY',
  );
  const [scope, setScope] = useState<DiscountScope>('BILL');
  const [kind, setKind] = useState<DiscountKind>('PERCENT');
  const [value, setValue] = useState('');
  const [category, setCategory] = useState(categories[0] ?? '');
  const [lineId, setLineId] = useState(live[0]?.id ?? '');
  const [reasonId, setReasonId] = useState(choices[0]?.id ?? '');
  const [approval, setApproval] = useState(NO_APPROVAL);
  const { busy, error, approvalAsked, submit } = useSubmit(explain);

  const reason = choices.find((row) => row.id === reasonId);
  const trimmed = value.trim();
  const preview = trimmed
    ? posTotals({
        lines: live.map((line) => ({
          key: line.id,
          category: line.category,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
        })),
        discounts: [
          ...check.discounts.map((discount) => ({
            scope: discount.scope,
            kind: discount.kind,
            value: discount.value,
            category: discount.category ?? undefined,
            lineKey: discount.lineId ?? undefined,
          })),
          {
            scope,
            kind,
            value: trimmed,
            category: scope === 'CATEGORY' ? category : undefined,
            lineKey: scope === 'ITEM' ? lineId : undefined,
          },
        ],
        vatRatePercent: settings.vatRatePercent,
        pricesIncludeVat: settings.pricesIncludeVat,
        roundOffStep: settings.roundOffStep,
      })
    : null;
  const decision =
    preview?.ok && reason
      ? posDiscountDecision({
          settings,
          discountPercent: preview.totals.discountPercent,
          role,
          complimentary: reason.kind === 'COMPLIMENTARY',
        })
      : null;
  const showApproval = decision === 'NEEDS_APPROVAL' || approvalAsked;
  const ready =
    preview?.ok === true &&
    decision !== 'TOO_HIGH' &&
    Boolean(reasonId) &&
    Number(trimmed) > 0 &&
    (!showApproval || (approval.email.trim() !== '' && approval.password !== ''));

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    void submit(async () => {
      const next = await api.addPosDiscount(check.id, {
        scope,
        kind,
        value: trimmed,
        category: scope === 'CATEGORY' ? category : undefined,
        lineId: scope === 'ITEM' ? lineId : undefined,
        reasonId,
        approval: showApproval ? approval : undefined,
      });
      onDone(next);
    });
  }

  return (
    <TillDialog
      title={fill(t.discountTitle, { number: check.number })}
      description={t.discountDescription}
      onClose={onClose}
    >
      <form className="kz-form" onSubmit={onSubmit}>
        <div className="kz-field">
          <span className="kz-field-label">{t.appliesTo}</span>
          <div className="kz-till-segments" role="radiogroup" aria-label={t.appliesTo}>
            {(
              [
                ['BILL', t.scopeBill],
                ['CATEGORY', t.scopeCategory],
                ['ITEM', t.scopeItem],
              ] as Array<[DiscountScope, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={scope === id}
                onClick={() => setScope(id)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        {scope === 'CATEGORY' ? (
          <div className="kz-field">
            <span className="kz-field-label">{t.chooseType}</span>
            <div className="kz-till-chips" role="radiogroup" aria-label={t.chooseType}>
              {categories.map((name) => (
                <button
                  key={name}
                  type="button"
                  role="radio"
                  aria-checked={category === name}
                  onClick={() => setCategory(name)}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {scope === 'ITEM' ? (
          <div className="kz-field">
            <span className="kz-field-label">{t.chooseDish}</span>
            <div className="kz-till-dish-pick" role="radiogroup" aria-label={t.chooseDish}>
              {live.map((line) => (
                <button
                  key={line.id}
                  type="button"
                  role="radio"
                  aria-checked={lineId === line.id}
                  onClick={() => setLineId(line.id)}
                >
                  <span>
                    {line.quantity} × {line.name}
                  </span>
                  <strong>{line.net}</strong>
                </button>
              ))}
            </div>
          </div>
        ) : null}
        <div className="kz-till-two">
          <div className="kz-field">
            <span className="kz-field-label">{t.kind}</span>
            <div className="kz-till-segments" role="radiogroup" aria-label={t.kind}>
              {(
                [
                  ['PERCENT', t.percent],
                  ['AMOUNT', t.amount],
                ] as Array<[DiscountKind, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={kind === id}
                  onClick={() => setKind(id)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <Field label={t.howMuch}>
            <input
              inputMode="decimal"
              data-autofocus
              value={value}
              placeholder={kind === 'PERCENT' ? '10' : '5.00'}
              onChange={(event) => setValue(event.target.value.replace(/[^\d.]/g, ''))}
            />
          </Field>
        </div>
        <div className="kz-till-chips kz-till-quick" role="group" aria-label={t.quickPick}>
          {(kind === 'PERCENT'
            ? ['5', '10', '15', '20', '25', '50']
            : ['5', '10', '20', '50', '100']
          ).map((amount) => (
            <button
              key={amount}
              type="button"
              aria-pressed={trimmed === amount}
              onClick={() => setValue(amount)}
            >
              {kind === 'PERCENT' ? `${amount}%` : `SAR ${amount}`}
            </button>
          ))}
        </div>
        <div className="kz-field">
          <span className="kz-field-label">{t.whyDiscount}</span>
          {choices.length === 0 ? <p className="kz-till-muted">{t.chooseReason}</p> : null}
          <div className="kz-till-chips" role="radiogroup" aria-label={t.whyDiscount}>
            {choices.map((row) => (
              <button
                key={row.id}
                type="button"
                role="radio"
                aria-checked={reasonId === row.id}
                onClick={() => setReasonId(row.id)}
              >
                {row.label}
              </button>
            ))}
          </div>
        </div>

        {preview && !preview.ok ? <p className="kz-error">{preview.error}</p> : null}
        <div
          className="kz-till-compare"
          data-tone={decision === 'TOO_HIGH' ? 'problem' : undefined}
        >
          <div>
            <span>{t.billNow}</span>
            <strong>{check.totals.total}</strong>
          </div>
          <span className="kz-till-compare-arrow" aria-hidden="true">
            →
          </span>
          <div>
            <span>{t.afterDiscount}</span>
            <strong>{preview?.ok ? preview.totals.total : check.totals.total}</strong>
          </div>
          <div className="kz-till-compare-save">
            <span>{t.guestSaves}</span>
            <strong>
              {preview?.ok
                ? (Number(check.totals.total) - Number(preview.totals.total)).toFixed(2)
                : '0.00'}
            </strong>
          </div>
        </div>
        {decision === 'TOO_HIGH' ? (
          <p className="kz-error">
            {fill(t.tooHigh, { max: Number(settings.maxDiscountPercent) })}
          </p>
        ) : null}
        {showApproval ? <ApprovalFields t={t} value={approval} onChange={setApproval} /> : null}
        <ErrorLine error={error} />
        <button className="kz-button kz-till-submit" type="submit" disabled={busy || !ready}>
          {busy ? t.working : t.applyDiscount}
        </button>
      </form>
    </TillDialog>
  );
}

// ---------------------------------------------------------------------------------------------

export function VoidDialog({
  t,
  check,
  line,
  settings,
  role,
  reasons,
  explain,
  onClose,
  onDone,
}: {
  t: TillCopy;
  check: PosCheckRecord;
  line: PosCheckLineRecord | null;
  settings: PosSettingsRecord;
  role: Role;
  reasons: PosReasonRecord[];
  explain: Explain;
  onClose: () => void;
  onDone: (check: PosCheckRecord) => void;
}) {
  const choices = reasons.filter((reason) => reason.kind === 'VOID');
  const [reasonId, setReasonId] = useState(choices[0]?.id ?? '');
  const [approval, setApproval] = useState(NO_APPROVAL);
  const { busy, error, approvalAsked, submit } = useSubmit(explain);
  const expected = line
    ? voidNeedsApproval({ settings, sentToKitchen: line.status === 'SENT', role })
    : checkVoidNeedsApproval({
        settings,
        lineStatuses: check.lines.map((row) => row.status),
        role,
      });
  const showApproval = expected || approvalAsked;
  const ready =
    Boolean(reasonId) &&
    (!showApproval || (approval.email.trim() !== '' && approval.password !== ''));

  return (
    <TillDialog
      title={
        line
          ? fill(t.voidLineTitle, { name: `${line.quantity} × ${line.name}` })
          : fill(t.voidCheckTitle, { number: check.number })
      }
      description={t.voidDescription}
      onClose={onClose}
    >
      <form
        className="kz-form"
        onSubmit={(event) => {
          event.preventDefault();
          void submit(async () => {
            const input = { reasonId, approval: showApproval ? approval : undefined };
            const next = line
              ? await api.voidPosLine(check.id, line.id, input)
              : await api.voidPosCheck(check.id, input);
            onDone(next);
          });
        }}
      >
        <div className="kz-field">
          <span className="kz-field-label">{t.reason}</span>
          <div className="kz-till-pills" role="radiogroup" aria-label={t.reason}>
            {choices.map((row) => (
              <button
                key={row.id}
                type="button"
                role="radio"
                aria-checked={reasonId === row.id}
                onClick={() => setReasonId(row.id)}
              >
                {row.label}
              </button>
            ))}
          </div>
          {choices.length === 0 ? <p className="kz-help">{t.chooseReason}</p> : null}
        </div>
        {showApproval ? (
          <ApprovalFields t={t} value={approval} onChange={setApproval} focusFirst={expected} />
        ) : null}
        <ErrorLine error={error} />
        <button
          className="kz-button kz-till-submit"
          data-tone="problem"
          type="submit"
          data-autofocus={showApproval ? undefined : true}
          disabled={busy || !ready}
        >
          {busy ? t.working : t.voidButton}
        </button>
      </form>
    </TillDialog>
  );
}

// ---------------------------------------------------------------------------------------------

/** Notes a customer is likely to hand over for this amount: the next 5, 10, 50, 100 and 500. */
function likelyNotes(due: string): string[] {
  const amount = Number(due);
  const notes = [5, 10, 50, 100, 500]
    .map((step) => Math.ceil(amount / step) * step)
    .filter((note) => note > amount);
  return [...new Set(notes)].slice(0, 4).map((note) => note.toFixed(2));
}

export function SettleDialog({
  t,
  check,
  explain,
  onClose,
  onDone,
}: {
  t: TillCopy;
  check: PosCheckRecord;
  explain: Explain;
  onClose: () => void;
  onDone: (result: PosCheckWithTickets) => void;
}) {
  const [tender, setTender] = useState<PosTender>('CASH');
  const [received, setReceived] = useState('');
  const [last4, setLast4] = useState('');
  const [stays, setStays] = useState<PosOpenStayRecord[] | null>(null);
  const [stayId, setStayId] = useState('');
  const [guestName, setGuestName] = useState('');
  const [reference, setReference] = useState('');
  const { busy, error, submit } = useSubmit(explain);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    if (tender !== 'ROOM_CHARGE' || stays !== null) return;
    api
      .listPosOpenStays()
      .then((rows) => {
        setStays(rows);
        if (rows.length === 1) setStayId(rows[0]!.stayId);
      })
      .catch((caught: unknown) => {
        setStays([]);
        setLoadError(explain(caught));
      });
  }, [tender, stays, explain]);

  const totals = check.totals;
  const due = tender === 'CASH' ? totals.cashPayable : totals.total;
  const cash = received.trim();
  const change = tender === 'CASH' ? cashChange(cash || due, due) : null;
  const payment = {
    tender,
    amount: due,
    ...(tender === 'CASH' && cash ? { tendered: cash } : {}),
  };
  const cover = paymentCover({
    total: totals.total,
    cashPayable: totals.cashPayable,
    payments: [payment],
  });
  const detailsReady =
    tender === 'CASH'
      ? change !== null
      : tender === 'CARD'
        ? isCardLast4(last4)
        : Boolean(stayId) && guestName.trim() !== '';
  const ready = cover.ok && detailsReady;
  const short = tender === 'CASH' && cash && change === null && Number(cash) < Number(due);

  return (
    <TillDialog
      title={fill(t.settleTitle, { number: check.number })}
      description={t.settleDescription}
      onClose={onClose}
    >
      <form
        className="kz-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!ready) return;
          void submit(async () => {
            const result = await api.settlePosCheck(check.id, {
              payments: [
                {
                  ...payment,
                  ...(tender === 'CARD' ? { cardLast4: last4.trim() } : {}),
                  ...(tender === 'ROOM_CHARGE'
                    ? { roomStayId: stayId, guestName: guestName.trim() }
                    : {}),
                  ...(reference.trim() ? { reference: reference.trim() } : {}),
                },
              ],
            });
            onDone(result);
          });
        }}
      >
        <div className="kz-till-due">
          <span>{t.amountDue}</span>
          <strong>
            <small>SAR</small> {due}
          </strong>
          {tender === 'CASH' && totals.roundOff !== '0.00' ? (
            <em>
              {t.roundOff} {totals.roundOff}
            </em>
          ) : null}
        </div>

        <div className="kz-till-tenders" role="radiogroup" aria-label={t.paidBy}>
          {(
            [
              ['CASH', t.cash],
              ['CARD', t.card],
              ['ROOM_CHARGE', t.roomCharge],
            ] as Array<[PosTender, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={tender === id}
              onClick={() => setTender(id)}
            >
              {label}
            </button>
          ))}
        </div>

        {tender === 'CASH' ? (
          <>
            <Field label={t.received}>
              <input
                className="kz-till-big-input"
                inputMode="decimal"
                autoFocus
                data-autofocus
                placeholder={due}
                value={received}
                onChange={(event) => setReceived(event.target.value.replace(/[^\d.]/g, ''))}
              />
            </Field>
            <div className="kz-till-notes">
              <button type="button" onClick={() => setReceived('')} aria-pressed={!cash}>
                {t.exact}
              </button>
              {likelyNotes(due).map((note) => (
                <button
                  key={note}
                  type="button"
                  aria-pressed={cash === note}
                  onClick={() => setReceived(note)}
                >
                  {note}
                </button>
              ))}
            </div>
            <div className="kz-till-change" data-tone={short ? 'problem' : 'done'}>
              <span>
                {short
                  ? fill(t.stillToPay, { amount: (Number(due) - Number(cash)).toFixed(2) })
                  : t.change}
              </span>
              <strong>{short ? '' : (change ?? '0.00')}</strong>
            </div>
          </>
        ) : null}

        {tender === 'CARD' ? (
          <Field label={t.cardLast4}>
            <input
              className="kz-till-big-input"
              inputMode="numeric"
              maxLength={4}
              autoFocus
              value={last4}
              placeholder="1234"
              onChange={(event) => setLast4(event.target.value.replace(/\D/g, '').slice(0, 4))}
            />
          </Field>
        ) : null}

        {tender === 'ROOM_CHARGE' ? (
          stays && stays.length === 0 ? (
            <p className="kz-till-muted">{loadError || t.noRooms}</p>
          ) : (
            <div className="kz-till-two">
              <Field label={t.room}>
                <select value={stayId} onChange={(event) => setStayId(event.target.value)}>
                  <option value="">{t.chooseRoom}</option>
                  {(stays ?? []).map((stay) => (
                    <option key={stay.stayId} value={stay.stayId}>
                      {stay.roomName} · {stay.floorName}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t.guestName}>
                <input value={guestName} onChange={(event) => setGuestName(event.target.value)} />
              </Field>
            </div>
          )
        ) : null}

        {tender !== 'CASH' ? (
          <Field label={t.reference}>
            <input
              value={reference}
              maxLength={60}
              onChange={(event) => setReference(event.target.value)}
            />
          </Field>
        ) : null}

        <ErrorLine error={error} />
        <button className="kz-button kz-till-submit" type="submit" disabled={busy || !ready}>
          {busy ? t.working : fill(t.settleButton, { amount: due })}
        </button>
      </form>
    </TillDialog>
  );
}

// ---------------------------------------------------------------------------------------------

export function MoveDialog({
  t,
  check,
  tables,
  explain,
  onClose,
  onDone,
}: {
  t: TillCopy;
  check: PosCheckRecord;
  tables: PosFloorTable[];
  explain: Explain;
  onClose: () => void;
  onDone: (check: PosCheckRecord) => void;
}) {
  const [tableId, setTableId] = useState('');
  const { busy, error, submit } = useSubmit(explain);
  return (
    <TillDialog title={fill(t.moveTitle, { number: check.number })} onClose={onClose}>
      <form
        className="kz-form"
        onSubmit={(event) => {
          event.preventDefault();
          void submit(async () => onDone(await api.transferPosCheck(check.id, tableId)));
        }}
      >
        {tables.length === 0 ? (
          <p className="kz-till-muted">{t.noFreeTables}</p>
        ) : (
          <div className="kz-field">
            <span className="kz-field-label">{t.moveTo}</span>
            <div className="kz-till-pills" role="radiogroup" aria-label={t.moveTo}>
              {tables.map((table) => (
                <button
                  key={table.id}
                  type="button"
                  role="radio"
                  aria-checked={tableId === table.id}
                  onClick={() => setTableId(table.id)}
                >
                  {table.name}
                </button>
              ))}
            </div>
          </div>
        )}
        <ErrorLine error={error} />
        <button className="kz-button kz-till-submit" type="submit" disabled={busy || !tableId}>
          {busy ? t.working : t.moveButton}
        </button>
      </form>
    </TillDialog>
  );
}
