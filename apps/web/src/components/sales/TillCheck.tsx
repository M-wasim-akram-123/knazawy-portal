'use client';

import type { PosCheckLineRecord, PosCheckRecord, PosSettingsRecord } from '@knazawy/shared';

import { fill } from '../../lib/i18n';

import type { TillCopy } from './TillScreen';

import './ticket.css';

/** Drops trailing zeros from a VAT rate: 15.00 shows as 15. */
export function shortRate(rate: string): string {
  return String(Number(rate));
}

/** The open bill: who and where, its lines, the totals, and what to do next. */
export function TillCheck({
  t,
  check,
  settings,
  busy,
  error,
  notice,
  onQuantity,
  onVoidLine,
  onRemoveDiscount,
  onSend,
  onDiscount,
  onBill,
  onSettle,
  onVoidCheck,
  onMove,
  onStart,
}: {
  t: TillCopy;
  check: PosCheckRecord | null;
  settings: PosSettingsRecord;
  busy: boolean;
  error: string;
  notice: string;
  onQuantity: (line: PosCheckLineRecord, quantity: number) => void;
  onVoidLine: (line: PosCheckLineRecord) => void;
  onRemoveDiscount: (id: string) => void;
  onSend: () => void;
  onDiscount: () => void;
  onBill: () => void;
  onSettle: () => void;
  onVoidCheck: () => void;
  onMove: () => void;
  /** Starts a direct sale from the empty panel. */
  onStart?: () => void;
}) {
  const messages = (
    <div className="kz-till-messages" aria-live="polite">
      {error ? (
        <p className="kz-till-message" data-tone="problem" role="alert">
          {error}
        </p>
      ) : notice ? (
        <p className="kz-till-message" data-tone="done">
          {notice}
        </p>
      ) : null}
    </div>
  );

  if (!check) {
    return (
      <section id="till-check" className="kz-till-col kz-till-check" aria-label={t.bill}>
        {messages}
        <div className="kz-till-blank">
          <svg viewBox="0 0 48 48" aria-hidden="true">
            <path d="M12 6h24v36l-4-3-4 3-4-3-4 3-4-3-4 3V6Z" />
            <path d="M18 16h12M18 23h12M18 30h7" />
          </svg>
          <h2>{t.noCheck}</h2>
          <p>{t.noCheckHint}</p>
          {onStart ? (
            <button type="button" className="kz-button" disabled={busy} onClick={onStart}>
              + {t.newDirect}
            </button>
          ) : null}
        </div>
      </section>
    );
  }

  const totals = check.totals;
  const hasItems = check.itemCount > 0;
  const rate = shortRate(check.seller.vatRatePercent || settings.vatRatePercent);
  const pending = check.lines.filter((line) => line.status === 'PENDING').length;

  const live = check.lines.filter((line) => line.status !== 'VOIDED');

  return (
    <section id="till-check" className="kz-till-col kz-till-check kz-ticket" aria-label={t.bill}>
      <header className="kz-ticket-head">
        <div className="kz-ticket-title">
          <span className="kz-ticket-icon" aria-hidden="true">
            {check.tableName ? (
              <svg viewBox="0 0 24 24">
                <path d="M4 10h16M6 10v9M18 10v9M8 6h8l2 4H6z" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24">
                <path d="M6 8h12l-1 12H7zM9 8a3 3 0 0 1 6 0" />
              </svg>
            )}
          </span>
          <h2>{check.tableName ?? t.directSale}</h2>
          <span className="kz-ticket-status" data-status={check.status}>
            {check.status === 'BILLED' ? t.statusBilled : t.statusOpen}
          </span>
        </div>
        <div className="kz-ticket-pills">
          <span title={t.bill}>#{check.number}</span>
          <span title={t.waiter}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0" />
            </svg>
            {check.waiterName ?? t.noWaiter}
          </span>
          <span title={t.covers}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20a6 6 0 0 1 12 0M16 11a3 3 0 1 0 0-6M21 20a6 6 0 0 0-4-5.7" />
            </svg>
            {check.covers}
          </span>
        </div>
      </header>

      {messages}

      {pending > 0 ? (
        <button type="button" className="kz-ticket-kitchen" disabled={busy} onClick={onSend}>
          <span className="kz-ticket-kitchen-dot" aria-hidden="true" />
          <span>{fill(t.pendingBanner, { count: pending })}</span>
          <strong>
            {t.send} <kbd>F8</kbd>
          </strong>
        </button>
      ) : check.lines.some((line) => line.status === 'SENT') ? (
        <p className="kz-ticket-allsent">✓ {t.allSent}</p>
      ) : null}

      <div className="kz-till-scroll kz-ticket-lines">
        {check.lines.length === 0 ? <p className="kz-ticket-empty">{t.emptyCheck}</p> : null}
        <ul>
          {check.lines.map((line) => (
            <li key={line.id} className="kz-ticket-line" data-status={line.status}>
              {line.status === 'PENDING' ? (
                <div className="kz-ticket-qty">
                  <button
                    type="button"
                    aria-label={fill(t.decrease, { name: line.name })}
                    disabled={busy}
                    onClick={() => onQuantity(line, line.quantity - 1)}
                  >
                    −
                  </button>
                  <span aria-live="polite">{line.quantity}</span>
                  <button
                    type="button"
                    aria-label={fill(t.increase, { name: line.name })}
                    disabled={busy || line.quantity >= 999}
                    onClick={() => onQuantity(line, line.quantity + 1)}
                  >
                    +
                  </button>
                </div>
              ) : (
                <span className="kz-ticket-qty-fixed">{line.quantity}×</span>
              )}
              <div className="kz-ticket-info">
                <strong>{line.name}</strong>
                <span>
                  <i className="kz-ticket-dot" aria-hidden="true" />
                  {line.status === 'SENT'
                    ? line.kotNumber
                      ? `${t.statusKitchen} · ${fill(t.kot, { n: line.kotNumber })}`
                      : t.statusKitchen
                    : line.status === 'PENDING'
                      ? t.notSent
                      : `${t.voided}${line.voidReason ? ` · ${line.voidReason}` : ''}`}
                  <em>
                    {line.unitPrice} × {line.quantity}
                  </em>
                </span>
                {line.note ? <small className="kz-ticket-note">{line.note}</small> : null}
              </div>
              <span className="kz-ticket-amount">
                {line.status === 'VOIDED' ? (
                  <s>{(Number(line.unitPrice) * line.quantity).toFixed(2)}</s>
                ) : (
                  line.net
                )}
                {line.discount !== '0.00' ? <small>−{line.discount}</small> : null}
              </span>
              {line.status !== 'VOIDED' ? (
                <button
                  type="button"
                  className="kz-ticket-remove"
                  title={t.voidLine}
                  aria-label={`${t.voidLine} ${line.name}`}
                  disabled={busy}
                  onClick={() => onVoidLine(line)}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="m7 7 10 10M17 7 7 17" />
                  </svg>
                </button>
              ) : (
                <span />
              )}
            </li>
          ))}
        </ul>
      </div>

      <footer className="kz-ticket-foot">
        <dl className="kz-ticket-sums">
          <div>
            <dt>
              {t.subtotal} <small>· {fill(t.itemsCount, { n: live.reduce((sum, line) => sum + line.quantity, 0) })}</small>
            </dt>
            <dd>{totals.subtotal}</dd>
          </div>
          {check.discounts.map((discount) => (
            <div key={discount.id} className="kz-ticket-discount">
              <dt>
                <span className="kz-ticket-discount-tag">
                  {discount.kind === 'PERCENT'
                    ? `−${Number(discount.value)}%`
                    : `−SAR ${discount.value}`}
                  {discount.category ? ` · ${discount.category}` : ''}
                  {discount.scope === 'ITEM'
                    ? ` · ${check.lines.find((line) => line.id === discount.lineId)?.name ?? ''}`
                    : ''}
                  <small>
                    {discount.reason}
                    {discount.approvedByName ? ` · ✓ ${discount.approvedByName}` : ''}
                  </small>
                  <button
                    type="button"
                    aria-label={t.removeDiscount}
                    title={t.removeDiscount}
                    disabled={busy}
                    onClick={() => onRemoveDiscount(discount.id)}
                  >
                    ×
                  </button>
                </span>
              </dt>
            </div>
          ))}
          {totals.discount !== '0.00' ? (
            <div>
              <dt>{t.discount}</dt>
              <dd className="kz-ticket-minus">−{totals.discount}</dd>
            </div>
          ) : null}
          <div>
            <dt>{fill(t.vat, { rate })}</dt>
            <dd>{totals.vat}</dd>
          </div>
          {totals.roundOff !== '0.00' ? (
            <div>
              <dt>
                {t.cashPayable} ({t.roundOff} {totals.roundOff})
              </dt>
              <dd>{totals.cashPayable}</dd>
            </div>
          ) : null}
        </dl>

        <div className="kz-ticket-tools">
          <button type="button" onClick={onSend} disabled={busy || check.pendingCount === 0}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M4 11h16M6 11a6 6 0 0 1 12 0M12 5V3M5 15h14l-1.5 5h-11z" />
            </svg>
            <span>{t.sendShort}</span>
            <kbd>F8</kbd>
          </button>
          <button type="button" onClick={onDiscount} disabled={busy || !hasItems}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M20 12l-8 8-9-9V3h8zM7.5 7.5h.01M15 9l-6 6M9.5 9.5h.01M14.5 14.5h.01" />
            </svg>
            <span>{t.discountAction}</span>
            <kbd>F6</kbd>
          </button>
          <button type="button" onClick={onBill} disabled={busy || !hasItems}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M7 9V3h10v6M7 17H4v-7h16v7h-3M7 14h10v7H7z" />
            </svg>
            <span>{t.printBill}</span>
            <kbd>F9</kbd>
          </button>
        </div>

        <button
          type="button"
          className="kz-ticket-settle"
          onClick={onSettle}
          disabled={busy || !hasItems}
        >
          <span>
            {t.settle} <kbd>F10</kbd>
          </span>
          <strong>
            <small>SAR</small> {totals.total}
          </strong>
        </button>

        <div className="kz-ticket-minor">
          {check.mode === 'DINE_IN' || check.tableId ? (
            <button type="button" onClick={onMove} disabled={busy}>
              {t.move}
            </button>
          ) : null}
          <button type="button" data-tone="problem" onClick={onVoidCheck} disabled={busy}>
            {t.voidCheck}
          </button>
        </div>
      </footer>
    </section>
  );
}
