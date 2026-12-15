'use client';

import {
  POS_TENDER_LABELS,
  formatRiyadhDateTime,
  type PosCheckRecord,
  type PosKotRecord,
  type PosPaymentRecord,
} from '@knazawy/shared';
import { FormDialog } from '@knazawy/ui-shell';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { fill, useLabel } from '../../lib/i18n';

import { shortRate } from './TillCheck';
import { useDialogFocus } from './TillDialogs';
import type { TillCopy } from './TillScreen';

/** The legal title of a Saudi simplified tax invoice, printed in English and Arabic always. */
const TAX_INVOICE_EN = 'Simplified Tax Invoice';
const TAX_INVOICE_AR = 'فاتورة ضريبية مبسطة';

export type PrintJob =
  | { kind: 'receipt'; check: PosCheckRecord; kots: PosKotRecord[] }
  | { kind: 'bill'; check: PosCheckRecord; kots: PosKotRecord[] }
  | { kind: 'kot'; check: PosCheckRecord; kots: PosKotRecord[] };

/**
 * Shows what will print, and prints it. The paper is also drawn straight into the page body,
 * so the print stylesheet can hide everything else and print only the paper.
 */
export function PrintPreview({
  t,
  job,
  cashierName,
  onClose,
  onKots,
}: {
  t: TillCopy;
  job: PrintJob;
  cashierName: string;
  onClose: () => void;
  onKots: (kots: PosKotRecord[]) => void;
}) {
  const [mounted, setMounted] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => setMounted(true), []);
  useDialogFocus(body);
  const title =
    job.kind === 'receipt' ? t.receiptTitle : job.kind === 'bill' ? t.billTitle : t.kotTitle;
  const paper = <Paper t={t} job={job} cashierName={cashierName} />;
  const extraKots = job.kind !== 'kot' && job.kots.length > 0;

  return (
    <>
      <FormDialog
        buttonLabel={title}
        title={`${title} · ${job.check.number}`}
        showTrigger={false}
        isOpen
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
      >
        {({ close }) => (
          <div className="kz-till-dialog kz-till-preview" ref={body}>
            <div className="kz-till-preview-sheet">{paper}</div>
            <div className="kz-till-preview-actions">
              <button
                type="button"
                className="kz-button kz-till-submit"
                data-autofocus
                onClick={() => window.print()}
              >
                {t.print} <kbd>Enter</kbd>
              </button>
              {extraKots ? (
                <button type="button" className="kz-till-minor" onClick={() => onKots(job.kots)}>
                  {t.kotTitle}
                </button>
              ) : null}
              <button type="button" className="kz-till-minor" onClick={close}>
                {t.close} <kbd>Esc</kbd>
              </button>
            </div>
          </div>
        )}
      </FormDialog>
      {mounted
        ? createPortal(<div className="kz-till-print-root">{paper}</div>, document.body)
        : null}
    </>
  );
}

function Paper({ t, job, cashierName }: { t: TillCopy; job: PrintJob; cashierName: string }) {
  if (job.kind === 'kot') {
    return (
      <>
        {job.kots.map((kot) => (
          <KotPaper key={kot.id} t={t} check={job.check} kot={kot} />
        ))}
      </>
    );
  }
  return (
    <ReceiptPaper
      t={t}
      check={job.check}
      final={job.kind === 'receipt'}
      cashierName={job.check.settledByName ?? cashierName}
    />
  );
}

function ReceiptPaper({
  t,
  check,
  final,
  cashierName,
}: {
  t: TillCopy;
  check: PosCheckRecord;
  final: boolean;
  cashierName: string;
}) {
  const label = useLabel();
  const totals = check.totals;
  const when = new Date(
    (final ? check.settledAt : check.billedAt) ?? check.billedAt ?? new Date().toISOString(),
  );
  const lines = check.lines.filter((line) => line.status !== 'VOIDED');
  const rate = shortRate(check.seller.vatRatePercent);

  return (
    <article className="kz-till-paper">
      <header className="kz-till-paper-head">
        <strong>{check.seller.name}</strong>
        {check.seller.nameAr ? (
          <strong dir="rtl" lang="ar">
            {check.seller.nameAr}
          </strong>
        ) : null}
        <span>
          {check.outletName}
          {check.outletNameAr ? ` · ${check.outletNameAr}` : ''}
        </span>
        {final ? (
          <p className="kz-till-paper-title">
            <span>{TAX_INVOICE_EN}</span>
            <span dir="rtl" lang="ar">
              {TAX_INVOICE_AR}
            </span>
          </p>
        ) : (
          <p className="kz-till-paper-title">{t.proforma}</p>
        )}
        {check.seller.vatNumber ? (
          <span>
            {t.vatNumber}: {check.seller.vatNumber}
          </span>
        ) : null}
      </header>

      <dl className="kz-till-paper-meta">
        <div>
          <dt>{t.billNumber}</dt>
          <dd>{check.number}</dd>
        </div>
        <div>
          <dt>{t.date}</dt>
          <dd>{formatRiyadhDateTime(when)}</dd>
        </div>
        <div>
          <dt>{t.cashier}</dt>
          <dd>{cashierName}</dd>
        </div>
        <div>
          <dt>{t.table}</dt>
          <dd>{check.tableName ?? t.directSale}</dd>
        </div>
        {check.waiterName ? (
          <div>
            <dt>{t.waiter}</dt>
            <dd>{check.waiterName}</dd>
          </div>
        ) : null}
        <div>
          <dt>{t.covers}</dt>
          <dd>{check.covers}</dd>
        </div>
      </dl>

      <table className="kz-till-paper-lines">
        <thead>
          <tr>
            <th>{t.item}</th>
            <th>{t.qty}</th>
            <th>{t.lineAmount}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr key={line.id}>
              <td>
                {line.name}
                {line.nameAr ? (
                  <span dir="rtl" lang="ar">
                    {line.nameAr}
                  </span>
                ) : null}
                <small>@ {line.unitPrice}</small>
              </td>
              <td>{line.quantity}</td>
              <td>{line.net}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl className="kz-till-paper-totals">
        <div>
          <dt>{t.subtotal}</dt>
          <dd>{totals.subtotal}</dd>
        </div>
        {totals.discount !== '0.00' ? (
          <div>
            <dt>{t.discount}</dt>
            <dd>−{totals.discount}</dd>
          </div>
        ) : null}
        <div>
          <dt>{fill(t.vat, { rate })}</dt>
          <dd>{totals.vat}</dd>
        </div>
        <div className="kz-till-paper-grand">
          <dt>{t.total} (SAR)</dt>
          <dd>{totals.total}</dd>
        </div>
        {totals.roundOff !== '0.00' ? (
          <div>
            <dt>{t.roundOff}</dt>
            <dd>{totals.roundOff}</dd>
          </div>
        ) : null}
      </dl>

      {final && check.payments.length > 0 ? (
        <dl className="kz-till-paper-totals kz-till-paper-pay">
          {check.payments.map((payment) => (
            <PaymentRows
              key={payment.id}
              t={t}
              payment={payment}
              tenderLabel={label(POS_TENDER_LABELS[payment.tender])}
            />
          ))}
        </dl>
      ) : null}

      {check.seller.footer ? <p className="kz-till-paper-foot">{check.seller.footer}</p> : null}
    </article>
  );
}

function PaymentRows({
  t,
  payment,
  tenderLabel,
}: {
  t: TillCopy;
  payment: PosPaymentRecord;
  tenderLabel: string;
}) {
  const detail =
    payment.tender === 'CARD' && payment.cardLast4
      ? ` •••• ${payment.cardLast4}`
      : payment.tender === 'ROOM_CHARGE'
        ? ` · ${payment.roomName ?? ''} · ${payment.guestName ?? ''}`
        : '';
  return (
    <>
      <div>
        <dt>
          {t.paidBy}: {tenderLabel}
          {detail}
        </dt>
        <dd>{payment.tendered ?? payment.amount}</dd>
      </div>
      {payment.change && payment.change !== '0.00' ? (
        <div>
          <dt>{t.change}</dt>
          <dd>{payment.change}</dd>
        </div>
      ) : null}
    </>
  );
}

function KotPaper({ t, check, kot }: { t: TillCopy; check: PosCheckRecord; kot: PosKotRecord }) {
  return (
    <article className="kz-till-paper kz-till-kot">
      <header className="kz-till-paper-head">
        <strong className="kz-till-kot-number">{fill(t.kot, { n: kot.number })}</strong>
        <span className="kz-till-kot-station">{kot.stationName ?? t.allStations}</span>
      </header>
      <dl className="kz-till-paper-meta">
        <div>
          <dt>{t.table}</dt>
          <dd className="kz-till-kot-table">{check.tableName ?? t.directSale}</dd>
        </div>
        <div>
          <dt>{t.billNumber}</dt>
          <dd>{check.number}</dd>
        </div>
        {check.waiterName ? (
          <div>
            <dt>{t.waiter}</dt>
            <dd>{check.waiterName}</dd>
          </div>
        ) : null}
        <div>
          <dt>{t.covers}</dt>
          <dd>{check.covers}</dd>
        </div>
        <div>
          <dt>{t.sentAt}</dt>
          <dd>{formatRiyadhDateTime(new Date(kot.createdAt))}</dd>
        </div>
      </dl>
      <ul className="kz-till-kot-lines">
        {kot.lines.map((line, index) => (
          <li key={`${kot.id}-${index}`}>
            <b>{line.quantity}</b>
            <span>
              {line.name}
              {line.nameAr ? (
                <span dir="rtl" lang="ar">
                  {line.nameAr}
                </span>
              ) : null}
              {line.note ? <em>{line.note}</em> : null}
            </span>
          </li>
        ))}
      </ul>
    </article>
  );
}
