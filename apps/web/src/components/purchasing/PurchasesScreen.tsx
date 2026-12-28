'use client';

import type { SessionUser } from '@knazawy/auth-client';
import { purchasesCopy } from '@knazawy/i18n';
import {
  ORDER_METHODS,
  PURCHASE_STATUS_LABELS,
  can,
  formatDisplayDate,
  purchaseStatusTone,
  todayInRiyadh,
} from '@knazawy/shared';
import type {
  ItemRecord,
  OrderMethod,
  PurchaseRecord,
  PurchaseStatus,
  SupplierRecord,
} from '@knazawy/shared';
import { ConfirmDialog, KaramLoader, Pagination, StatusTabs, usePage } from '@knazawy/ui-shell';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';

import { explainApiError } from '../../lib/explain';
import { fill, useCommon, useCopy, useLabel } from '../../lib/i18n';
import { api, readSessionUser } from '../../lib/session';
import { Field } from '../master/Field';
import { ListSearch, choicesFrom, formatMoney, useListSearch } from '../stock/ListTools';

type Queue = PurchaseStatus | 'all';

export function PurchasesScreen() {
  const router = useRouter();
  const t = useCopy(purchasesCopy);
  const common = useCommon();
  const label = useLabel();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [purchases, setPurchases] = useState<PurchaseRecord[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [items, setItems] = useState<ItemRecord[]>([]);
  const [supplierId, setSupplierId] = useState('');
  const [orderedOn, setOrderedOn] = useState(todayInRiyadh());
  const [orderMethod, setOrderMethod] = useState<OrderMethod>('PRINT_OUT');
  const [itemId, setItemId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unitPrice, setUnitPrice] = useState('');
  const [department, setDepartment] = useState('');
  const [discount, setDiscount] = useState('0');
  const [vatPercent, setVatPercent] = useState('15');
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const createDialog = useRef<HTMLDialogElement>(null);
  const [queue, setQueue] = useState<Queue | null>(null);
  const [sendId, setSendId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [saved, setSaved] = useState('');

  useEffect(() => {
    const session = readSessionUser();
    setUser(session);
    setReady(true);
    if (!session) return;
    void Promise.all([api.listPurchases(), api.listSuppliers(), api.listItems()])
      .then(([nextPurchases, nextSuppliers, nextItems]) => {
        setPurchases(nextPurchases);
        setSuppliers(nextSuppliers);
        setItems(nextItems);
        setSupplierId(nextSuppliers[0]?.id ?? '');
        setItemId(nextItems[0]?.id ?? '');
      })
      .catch((caught: unknown) => setError(explainApiError(caught, setUser)));
  }, []);

  useEffect(() => {
    const dialog = createDialog.current;
    if (!dialog) return;
    if (createOpen && !dialog.open) dialog.showModal();
    else if (!createOpen && dialog.open) dialog.close();
  }, [createOpen]);

  const counts = useMemo(() => {
    const out: Record<Queue, number> = {
      DRAFT: 0,
      SENT: 0,
      PART_RECEIVED: 0,
      RECEIVED: 0,
      CANCELLED: 0,
      all: purchases.length,
    };
    for (const row of purchases) out[row.status] += 1;
    return out;
  }, [purchases]);
  // Open on the first queue with work waiting: drafts to send, then orders to receive.
  const activeQueue: Queue =
    queue ??
    (counts.DRAFT > 0
      ? 'DRAFT'
      : counts.PART_RECEIVED > 0
        ? 'PART_RECEIVED'
        : counts.SENT > 0
          ? 'SENT'
          : 'all');
  const queueRows = useMemo(
    () =>
      [
        ...(activeQueue === 'all'
          ? purchases
          : purchases.filter((row) => row.status === activeQueue)),
      ].sort(
        (left, right) =>
          right.orderedOn.localeCompare(left.orderedOn) || right.number.localeCompare(left.number),
      ),
    [purchases, activeQueue],
  );
  const filters = useListSearch(queueRows, purchaseText, (row) => row.supplierId);
  const page = usePage(filters.shown, 15);
  const supplierChoices = useMemo(
    () =>
      choicesFrom(
        purchases,
        (row) => row.supplierId,
        (row) => row.supplierName,
      ),
    [purchases],
  );

  if (!ready) return <KaramLoader label={t.loading} fullPage />;
  if (!user) {
    return (
      <p>
        <Link href="/login">{common.signIn}</Link> {t.signInSuffix}
      </p>
    );
  }

  const canCreate = can(user.role, 'purchases', 'C');
  const canChange = can(user.role, 'purchases', 'U');
  const canReceive = can(user.role, 'stock', 'C');
  const sendingPurchase = purchases.find((row) => row.id === sendId) ?? null;
  const tabs = [
    { key: 'DRAFT', label: t.tabDraft, count: counts.DRAFT, tone: 'attention' as const },
    { key: 'SENT', label: t.tabSent, count: counts.SENT },
    {
      key: 'PART_RECEIVED',
      label: t.tabPartReceived,
      count: counts.PART_RECEIVED,
      tone: 'attention' as const,
    },
    { key: 'RECEIVED', label: t.tabReceived, count: counts.RECEIVED },
    { key: 'CANCELLED', label: t.tabCancelled, count: counts.CANCELLED },
    { key: 'all', label: t.tabAll, count: counts.all },
  ];

  return (
    <section className="kz-stack">
      <div className="kz-page-head kz-page-action-head">
        <div>
          <h1>{common.menuPurchaseOrders}</h1>
          <p>{t.intro}</p>
        </div>
        {canCreate ? (
          <button
            className="kz-button"
            type="button"
            onClick={() => {
              setError('');
              setCreateOpen(true);
            }}
          >
            {t.newPurchase}
          </button>
        ) : null}
      </div>
      {error && !createOpen ? (
        <p className="kz-error" role="alert">
          {error}
        </p>
      ) : null}
      {saved ? <p role="status">{saved}</p> : null}
      {purchases.length === 0 ? (
        <div className="kz-panel kz-purchase-empty-state">
          <p className="kz-empty">{t.noPurchases}</p>
        </div>
      ) : (
        <div className="kz-panel kz-table-wrap kz-stack">
          <StatusTabs
            tabs={tabs}
            active={activeQueue}
            label={t.tabsLabel}
            onChange={(key) => {
              setQueue(key as Queue);
              filters.clear();
              page.setPage(1);
            }}
          />
          <ListSearch
            filters={filters}
            copy={t}
            choiceLabel={t.supplier}
            choiceAll={t.allSuppliers}
            choices={supplierChoices}
            onChange={() => page.setPage(1)}
          />
          {queueRows.length === 0 ? (
            <p className="kz-empty">{t.nothingInTab}</p>
          ) : filters.shown.length === 0 ? (
            <p className="kz-empty">{t.noMatches}</p>
          ) : (
            <table className="kz-table">
              <thead>
                <tr>
                  <th>{t.number}</th>
                  <th>{t.supplier}</th>
                  <th>{t.ordered}</th>
                  <th>{t.lines}</th>
                  <th className="kz-num">{t.value}</th>
                  <th>{t.status}</th>
                  <th className="kz-row-action">{t.action}</th>
                </tr>
              </thead>
              <tbody>
                {page.rows.map((purchase) => {
                  const toSend = canChange && purchase.status === 'DRAFT';
                  const toReceive =
                    canReceive &&
                    (purchase.status === 'SENT' || purchase.status === 'PART_RECEIVED');
                  return (
                    <tr
                      key={purchase.id}
                      className="kz-row-clickable"
                      onClick={() => router.push(`/purchases/${purchase.id}`)}
                    >
                      <td className="kz-col-number">
                        <strong>{purchase.number}</strong>
                        {purchase.requestNumber ? <div>{purchase.requestNumber}</div> : null}
                      </td>
                      <td>{purchase.supplierName}</td>
                      <td className="kz-nowrap">{formatDisplayDate(purchase.orderedOn)}</td>
                      <td className="kz-nowrap">
                        {purchase.lines.length === 1
                          ? t.oneItem
                          : fill(t.itemCount, { count: purchase.lines.length })}
                      </td>
                      <td className="kz-num">{formatMoney(purchaseValue(purchase))} SAR</td>
                      <td className="kz-nowrap">
                        <span className="kz-status" data-tone={purchaseStatusTone(purchase.status)}>
                          {label(PURCHASE_STATUS_LABELS[purchase.status])}
                        </span>
                      </td>
                      <td className="kz-row-action" onClick={(event) => event.stopPropagation()}>
                        {toSend ? (
                          <button
                            type="button"
                            className="kz-button"
                            onClick={() => {
                              setError('');
                              setSendId(purchase.id);
                            }}
                          >
                            {t.send}
                          </button>
                        ) : toReceive ? (
                          <Link className="kz-button" href={`/purchases/${purchase.id}`}>
                            {t.receiveGoods}
                          </Link>
                        ) : (
                          <Link className="kz-button-quiet" href={`/purchases/${purchase.id}`}>
                            {t.open}
                          </Link>
                        )}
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
        </div>
      )}
      <ConfirmDialog
        open={sendingPurchase !== null}
        title={sendingPurchase ? fill(t.sendTitle, { number: sendingPurchase.number }) : ''}
        confirmLabel={t.send}
        cancelLabel={t.goBack}
        busy={sending}
        onCancel={() => setSendId(null)}
        onConfirm={() => {
          if (sendingPurchase) send(sendingPurchase);
        }}
      >
        <p>
          {sendingPurchase
            ? fill(t.sendBody, {
                supplier: sendingPurchase.supplierName,
                value: `${formatMoney(purchaseValue(sendingPurchase))} SAR`,
              })
            : null}
        </p>
      </ConfirmDialog>
      {canCreate ? (
        <dialog
          className="kz-purchase-dialog"
          ref={createDialog}
          aria-labelledby="kz-new-purchase-title"
          onClose={() => setCreateOpen(false)}
          onClick={(event) => {
            if (event.target === event.currentTarget) setCreateOpen(false);
          }}
        >
          <div className="kz-purchase-dialog-content">
            <div className="kz-purchase-dialog-header">
              <div>
                <p className="kz-eyebrow">{t.eyebrow}</p>
                <h2 id="kz-new-purchase-title">{t.newPurchase}</h2>
                <p>{t.dialogIntro}</p>
              </div>
              <button
                className="kz-button-quiet kz-purchase-close"
                type="button"
                aria-label={t.closeNewPurchase}
                onClick={() => setCreateOpen(false)}
              >
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="m6 6 12 12M18 6 6 18" />
                </svg>
              </button>
            </div>
            <form
              className="kz-form kz-purchase-form"
              onSubmit={(event) => {
                event.preventDefault();
                setError('');
                void api
                  .createPurchase({
                    supplierId,
                    orderedOn,
                    orderMethod,
                    department,
                    discount,
                    vatPercent,
                    lines: [{ itemId, quantity, unitPrice }],
                  })
                  .then((purchase) => router.push(`/purchases/${purchase.id}`))
                  .catch((caught: unknown) => setError(explainApiError(caught, setUser)));
              }}
            >
              <div className="kz-purchase-form-grid">
                <Field label={t.supplier}>
                  <select
                    value={supplierId}
                    onChange={(event) => setSupplierId(event.target.value)}
                    required
                  >
                    {suppliers.map((supplier) => (
                      <option key={supplier.id} value={supplier.id}>
                        {supplier.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t.orderDate} hint={t.orderDateHint}>
                  <input
                    type="date"
                    value={orderedOn}
                    onChange={(event) => setOrderedOn(event.target.value)}
                    required
                  />
                </Field>
                <Field label={t.orderMethod}>
                  <select
                    value={orderMethod}
                    onChange={(event) => setOrderMethod(event.target.value as OrderMethod)}
                  >
                    {ORDER_METHODS.map((method) => (
                      <option key={method} value={method}>
                        {method === 'EMAIL' ? t.methodEmail : t.methodPrintOut}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t.item}>
                  <select
                    value={itemId}
                    onChange={(event) => setItemId(event.target.value)}
                    required
                  >
                    {items.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t.quantity} hint={t.quantityHint}>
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
                <Field label={t.department} hint={t.departmentHint}>
                  <input
                    value={department}
                    maxLength={80}
                    onChange={(event) => setDepartment(event.target.value)}
                  />
                </Field>
                <Field label={t.discount} hint={t.discountHint}>
                  <input
                    inputMode="decimal"
                    value={discount}
                    onChange={(event) => setDiscount(event.target.value)}
                    required
                  />
                </Field>
                <Field label={t.vatPercent}>
                  <input
                    inputMode="decimal"
                    value={vatPercent}
                    onChange={(event) => setVatPercent(event.target.value)}
                    required
                  />
                </Field>
              </div>
              {error ? (
                <p className="kz-error" role="alert">
                  {error}
                </p>
              ) : null}
              <div className="kz-purchase-dialog-actions">
                <button
                  className="kz-button-quiet"
                  type="button"
                  onClick={() => setCreateOpen(false)}
                >
                  {t.cancel}
                </button>
                <button className="kz-button" type="submit">
                  {t.savePurchase}
                </button>
              </div>
            </form>
          </div>
        </dialog>
      ) : null}
    </section>
  );

  function send(purchase: PurchaseRecord): void {
    setSending(true);
    setSaved('');
    void api
      .sendPurchase(purchase.id)
      .then((next) => {
        setPurchases((current) => current.map((row) => (row.id === next.id ? next : row)));
        setSaved(fill(t.sentDone, { number: next.number, supplier: next.supplierName }));
      })
      .catch((caught: unknown) => setError(explainApiError(caught, setUser)))
      .finally(() => {
        setSending(false);
        setSendId(null);
      });
  }
}

/** What the order comes to, after discount and with VAT. */
function purchaseValue(purchase: PurchaseRecord): number {
  return Number(purchase.totals.total);
}

function purchaseText(row: PurchaseRecord): string {
  return [
    row.number,
    row.requestNumber ?? '',
    row.supplierName,
    ...row.lines.map((line) => line.itemName),
  ].join(' ');
}
