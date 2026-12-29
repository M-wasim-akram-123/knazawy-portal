'use client';

import type { purchasesCopy } from '@knazawy/i18n';
import { formatDisplayDate, type PurchaseRecord } from '@knazawy/shared';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import { fill } from '../../lib/i18n';

import './purchase-print.css';

type PurchasesText = (typeof purchasesCopy)['en'];

/** The order as a sheet of paper. Hidden on screen; the only thing printed. */
export function PurchaseOrderPrint({
  purchase,
  t,
}: {
  purchase: PurchaseRecord;
  t: PurchasesText;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;

  return createPortal(
    <div className="kz-po-print-root">
      <header>
        <div>
          <h1>Karam Restaurant</h1>
          <h2>{t.printTitle}</h2>
        </div>
        <dl>
          <dt>{t.number}</dt>
          <dd>{purchase.number}</dd>
          {purchase.requestNumber ? (
            <>
              <dt>{t.requestNumber}</dt>
              <dd>{purchase.requestNumber}</dd>
            </>
          ) : null}
          <dt>{t.orderDate}</dt>
          <dd>{formatDisplayDate(purchase.orderedOn)}</dd>
        </dl>
      </header>
      <p>
        <strong>{purchase.supplierName}</strong>
        {purchase.supplierPhone ? <span> · {purchase.supplierPhone}</span> : null}
        {purchase.supplierEmail ? <span> · {purchase.supplierEmail}</span> : null}
        {purchase.supplierTaxNumber ? (
          <span>
            {' '}
            · {t.taxNumber} {purchase.supplierTaxNumber}
          </span>
        ) : null}
      </p>
      <table>
        <thead>
          <tr>
            <th>{t.item}</th>
            <th>{t.quantity}</th>
            <th>{t.price}</th>
            <th>{t.value}</th>
          </tr>
        </thead>
        <tbody>
          {purchase.lines.map((line) => (
            <tr key={line.id}>
              <td>{line.itemName}</td>
              <td>
                {line.quantity} {line.purchaseUnit}
              </td>
              <td>{Number(line.unitPrice).toFixed(2)}</td>
              <td>{(Number(line.quantity) * Number(line.unitPrice)).toFixed(2)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="kz-po-print-totals">
        <dt>{t.subtotal}</dt>
        <dd>{purchase.totals.subtotal} SAR</dd>
        <dt>{t.discount}</dt>
        <dd>{purchase.totals.discount} SAR</dd>
        <dt>{fill(t.vatAt, { percent: Number(purchase.vatPercent) })}</dt>
        <dd>{purchase.totals.vat} SAR</dd>
        <dt>{t.total}</dt>
        <dd>
          <strong>{purchase.totals.total} SAR</strong>
        </dd>
      </dl>
      <footer>
        {purchase.requestedByName ? (
          <p>
            {t.requestedBy}: {purchase.requestedByName}
          </p>
        ) : null}
        {purchase.approvals.map((approval) => (
          <p key={approval.id}>
            {approval.title}: {approval.approvedByName}
          </p>
        ))}
        {purchase.orderedByName ? (
          <p>
            {t.orderedBy}: {purchase.orderedByName}
          </p>
        ) : null}
      </footer>
    </div>,
    document.body,
  );
}

/** A link that opens the buyer's own mail program with the order written out. */
export function purchaseMailLink(purchase: PurchaseRecord, t: PurchasesText): string {
  const lines = purchase.lines.map(
    (line) =>
      `- ${line.itemName}: ${line.quantity} ${line.purchaseUnit} x ${Number(line.unitPrice).toFixed(2)} SAR`,
  );
  const body = [
    fill(t.mailGreeting, { supplier: purchase.supplierName }),
    '',
    fill(t.mailIntro, {
      number: purchase.number,
      date: formatDisplayDate(purchase.orderedOn),
    }),
    '',
    ...lines,
    '',
    `${t.discount}: ${purchase.totals.discount} SAR`,
    `${fill(t.vatAt, { percent: Number(purchase.vatPercent) })}: ${purchase.totals.vat} SAR`,
    `${t.total}: ${purchase.totals.total} SAR`,
    '',
    'Karam Restaurant',
  ].join('\r\n');
  const subject = fill(t.mailSubject, { number: purchase.number });
  return `mailto:${encodeURIComponent(purchase.supplierEmail ?? '')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
