'use client';

import type { SessionUser } from '@knazawy/auth-client';
import { purchasesCopy } from '@knazawy/i18n';
import {
  BASE_UNIT_LABELS,
  PURCHASE_STATUS_LABELS,
  approvalError,
  can,
  formatDisplayDate,
  nextApprovalStep,
  purchaseStatusTone,
  todayInRiyadh,
} from '@knazawy/shared';
import type {
  ApprovalLevelRecord,
  ItemRecord,
  LocationRecord,
  PurchaseRecord,
} from '@knazawy/shared';
import { KaramLoader } from '@knazawy/ui-shell';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { explainApiError } from '../../lib/explain';
import { fill, useCommon, useCopy, useLabel } from '../../lib/i18n';
import { api, readSessionUser } from '../../lib/session';
import { Field } from '../master/Field';

import { PurchaseDraftForm } from './PurchaseDraftForm';
import { PurchaseOrderPrint, purchaseMailLink } from './PurchaseOrderPrint';

export function PurchaseDetailScreen({ purchaseId }: { purchaseId: string }) {
  const t = useCopy(purchasesCopy);
  const common = useCommon();
  const label = useLabel();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [purchase, setPurchase] = useState<PurchaseRecord | null>(null);
  const [approvalLevels, setApprovalLevels] = useState<ApprovalLevelRecord[]>([]);
  const [items, setItems] = useState<ItemRecord[]>([]);
  const [locations, setLocations] = useState<LocationRecord[]>([]);
  const [itemId, setItemId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unitPrice, setUnitPrice] = useState('');
  const [locationId, setLocationId] = useState('');
  const [receivedOn, setReceivedOn] = useState(todayInRiyadh());
  const [receiveQty, setReceiveQty] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const session = readSessionUser();
    setUser(session);
    setReady(true);
    if (!session) return;
    void Promise.all([
      api.getPurchase(purchaseId),
      api.listItems().catch(() => [] as ItemRecord[]),
      api.listLocations().catch(() => [] as LocationRecord[]),
      api.listApprovalLevels(false).catch(() => [] as ApprovalLevelRecord[]),
    ])
      .then(([nextPurchase, nextItems, nextLocations, nextLevels]) => {
        setPurchase(nextPurchase);
        setItems(nextItems);
        setLocations(nextLocations);
        setApprovalLevels(nextLevels);
        setItemId(nextItems[0]?.id ?? '');
        setLocationId(nextLocations[0]?.id ?? '');
        setReceiveQty(defaultQuantities(nextPurchase));
      })
      .catch((caught: unknown) => setError(explainApiError(caught, setUser)));
  }, [purchaseId]);

  if (!ready) return <KaramLoader label={t.loadingPurchase} fullPage />;
  if (!user) {
    return (
      <p>
        <Link href="/login">{common.signIn}</Link> {t.signInSuffixDetail}
      </p>
    );
  }
  if (!purchase) {
    return error ? (
      <p className="kz-error" role="alert">
        {error}
      </p>
    ) : (
      <KaramLoader label={t.loadingPurchase} fullPage />
    );
  }

  const canChange = can(user.role, 'purchases', 'U');
  const canReceive = can(user.role, 'stock', 'C');
  const open = purchase.status === 'SENT' || purchase.status === 'PART_RECEIVED';
  const nextPendingLevel = nextApprovalStep(approvalLevels, purchase.approvals);
  const canApprove =
    nextPendingLevel !== null &&
    approvalError({
      step: nextPendingLevel,
      done: purchase.approvals,
      requestedById: purchase.requestedById,
      actor: user,
    }) === null;
  const ordered = purchase.status !== 'DRAFT' && purchase.status !== 'CANCELLED';
  const methodLabel = purchase.orderMethod === 'EMAIL' ? t.methodEmail : t.methodPrintOut;

  function apply(next: PurchaseRecord) {
    setPurchase(next);
    setReceiveQty(defaultQuantities(next));
    setQuantity('');
    setUnitPrice('');
  }

  return (
    <section className="kz-stack">
      <p>
        <Link href="/purchases">{t.backToPurchases}</Link>
      </p>
      <div className="kz-page-head">
        <h1>
          {purchase.number} · {purchase.supplierName}
        </h1>
        <p>
          <span className="kz-status" data-tone={purchaseStatusTone(purchase.status)}>
            {label(PURCHASE_STATUS_LABELS[purchase.status])}
          </span>
          {fill(t.orderedOn, { date: formatDisplayDate(purchase.orderedOn) })} · {t.orderMethod}:{' '}
          <strong>{methodLabel}</strong>
        </p>
        <p>
          {[
            purchase.requestNumber ? `${t.requestNumber}: ${purchase.requestNumber}` : '',
            purchase.department ? `${t.department}: ${purchase.department}` : '',
            purchase.requestedByName ? `${t.requestedBy}: ${purchase.requestedByName}` : '',
            purchase.orderedByName ? `${t.orderedBy}: ${purchase.orderedByName}` : '',
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
      </div>
      {ordered ? (
        <div className="kz-stack">
          <div className="kz-actions">
            <button className="kz-button-quiet" type="button" onClick={() => window.print()}>
              {t.printOrder}
            </button>
            {purchase.supplierEmail ? (
              <a className="kz-button-quiet" href={purchaseMailLink(purchase, t)}>
                {t.emailOrder}
              </a>
            ) : null}
          </div>
          {purchase.orderMethod === 'EMAIL' ? (
            <p className="kz-help">{purchase.supplierEmail ? t.emailNote : t.noSupplierEmail}</p>
          ) : null}
          <PurchaseOrderPrint purchase={purchase} t={t} />
        </div>
      ) : null}
      {approvalLevels.length > 0 ? (
        <div className="kz-panel kz-stack">
          <h2>{t.approvals}</h2>
          <ul>
            {approvalLevels.map((lvl) => {
              const record = purchase.approvals.find((a) => a.levelNumber === lvl.levelNumber);
              return (
                <li key={lvl.id}>
                  {record
                    ? fill(t.approvedBy, {
                        level: String(lvl.levelNumber),
                        title: lvl.title,
                        approver: lvl.approverName,
                        user: record.approvedByName,
                      })
                    : fill(t.pendingApproval, {
                        level: String(lvl.levelNumber),
                        title: lvl.title,
                        approver: lvl.approverName,
                      })}
                </li>
              );
            })}
          </ul>
          {canApprove && purchase.status === 'DRAFT' && nextPendingLevel ? (
            <div>
              <button
                className="kz-button"
                type="button"
                onClick={() => {
                  setError('');
                  void api
                    .approvePurchase(purchase.id)
                    .then(apply)
                    .catch((caught: unknown) => setError(explainApiError(caught, setUser)));
                }}
              >
                {fill(t.approveNext, {
                  level: String(nextPendingLevel.levelNumber),
                  title: nextPendingLevel.title,
                })}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
      <div className="kz-panel kz-table-wrap">
        <table className="kz-table">
          <thead>
            <tr>
              <th>{t.item}</th>
              <th>{t.ordered}</th>
              <th>{t.price}</th>
              <th>{t.received}</th>
              {canChange && purchase.status === 'DRAFT' ? <th>{t.action}</th> : null}
            </tr>
          </thead>
          <tbody>
            {purchase.lines.map((line) => (
              <tr key={line.id}>
                <td>{line.itemName}</td>
                <td>
                  {line.quantity} {line.purchaseUnit}
                </td>
                <td>{line.unitPrice} SAR</td>
                <td>
                  {line.receivedQuantity} {line.purchaseUnit}
                </td>
                {canChange && purchase.status === 'DRAFT' ? (
                  <td>
                    <button
                      className="kz-button-quiet"
                      type="button"
                      disabled={purchase.lines.length === 1}
                      onClick={() => {
                        setError('');
                        void api
                          .removePurchaseLine(purchase.id, line.id)
                          .then(apply)
                          .catch((caught: unknown) => setError(explainApiError(caught, setUser)));
                      }}
                    >
                      {t.remove}
                    </button>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          {t.subtotal}: {purchase.totals.subtotal} · {t.discount}: {purchase.totals.discount} ·{' '}
          {fill(t.vatAt, { percent: Number(purchase.vatPercent) })}: {purchase.totals.vat} ·{' '}
          <strong>
            {t.total}: {purchase.totals.total} SAR
          </strong>
        </p>
      </div>
      {error ? (
        <p className="kz-error" role="alert">
          {error}
        </p>
      ) : null}
      {canChange && purchase.status === 'DRAFT' ? (
        <PurchaseDraftForm
          purchase={purchase}
          t={t}
          onSave={(change) => {
            setError('');
            void api
              .updatePurchase(purchase.id, change)
              .then(apply)
              .catch((caught: unknown) => setError(explainApiError(caught, setUser)));
          }}
        />
      ) : null}
      {canChange && purchase.status === 'DRAFT' ? (
        <form
          className="kz-panel kz-form"
          onSubmit={(event) => {
            event.preventDefault();
            setError('');
            void api
              .addPurchaseLine(purchase.id, { itemId, quantity, unitPrice })
              .then(apply)
              .catch((caught: unknown) => setError(explainApiError(caught, setUser)));
          }}
        >
          <Field label={t.addItem}>
            <select value={itemId} onChange={(event) => setItemId(event.target.value)} required>
              {items.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t.quantity}>
            <input
              inputMode="decimal"
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              required
            />
          </Field>
          <Field label={t.price} hint={t.priceHint}>
            <input
              inputMode="decimal"
              value={unitPrice}
              onChange={(event) => setUnitPrice(event.target.value)}
              required
            />
          </Field>
          <button className="kz-button" type="submit">
            {t.addLine}
          </button>
        </form>
      ) : null}
      {canChange && (purchase.status === 'DRAFT' || purchase.status === 'SENT') ? (
        <div className="kz-actions">
          {purchase.status === 'DRAFT' ? (
            <button
              className="kz-button"
              type="button"
              onClick={() => {
                setError('');
                void api
                  .sendPurchase(purchase.id)
                  .then(apply)
                  .catch((caught: unknown) => setError(explainApiError(caught, setUser)));
              }}
            >
              {t.sendPurchase}
            </button>
          ) : null}
          <button
            className="kz-button-quiet"
            type="button"
            onClick={() => {
              setError('');
              void api
                .cancelPurchase(purchase.id)
                .then(apply)
                .catch((caught: unknown) => setError(explainApiError(caught, setUser)));
            }}
          >
            {t.cancelPurchase}
          </button>
        </div>
      ) : null}
      {canReceive && open ? (
        <form
          className="kz-panel kz-form"
          onSubmit={(event) => {
            event.preventDefault();
            const lines = purchase.lines
              .filter((line) => Number(receiveQty[line.id] ?? '') > 0)
              .map((line) => ({ purchaseLineId: line.id, quantity: receiveQty[line.id] ?? '' }));
            if (lines.length === 0) {
              setError(t.enterQuantity);
              return;
            }
            setError('');
            void api
              .createReceipt({
                purchaseId: purchase.id,
                locationId,
                receivedOn,
                lines,
              })
              .then(() => api.getPurchase(purchase.id))
              .then(apply)
              .catch((caught: unknown) => setError(explainApiError(caught, setUser)));
          }}
        >
          <h2>{t.goodsReceived}</h2>
          <Field label={t.location}>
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
          <Field label={t.receivedOn}>
            <input
              type="date"
              value={receivedOn}
              onChange={(event) => setReceivedOn(event.target.value)}
              required
            />
          </Field>
          {purchase.lines.map((line) =>
            Number(line.quantity) > Number(line.receivedQuantity) ? (
              <Field
                key={line.id}
                label={fill(t.lineReceived, { item: line.itemName })}
                hint={fill(t.lineReceivedHint, {
                  purchaseUnit: line.purchaseUnit,
                  unit: label(BASE_UNIT_LABELS[line.baseUnit]),
                })}
              >
                <input
                  inputMode="decimal"
                  value={receiveQty[line.id] ?? ''}
                  onChange={(event) =>
                    setReceiveQty({ ...receiveQty, [line.id]: event.target.value })
                  }
                />
              </Field>
            ) : null,
          )}
          <button className="kz-button" type="submit">
            {t.receiveGoods}
          </button>
        </form>
      ) : null}
    </section>
  );
}

function defaultQuantities(purchase: PurchaseRecord): Record<string, string> {
  return Object.fromEntries(
    purchase.lines.map((line) => {
      const left = Number(line.quantity) - Number(line.receivedQuantity);
      return [line.id, left > 0 ? String(left) : ''];
    }),
  );
}
