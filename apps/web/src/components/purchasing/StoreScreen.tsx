'use client';

import type { SessionUser } from '@knazawy/auth-client';
import { stockOnHandCopy } from '@knazawy/i18n';
import { BASE_UNIT_LABELS, can, formatDisplayDate, formatRiyadhDateTime } from '@knazawy/shared';
import type { GoodsReceiptRecord, LowStockRecord, StockOnHandRecord } from '@knazawy/shared';
import { FormDialog, KaramLoader, Pagination, StatusTabs, usePage } from '@knazawy/ui-shell';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

import { explainApiError } from '../../lib/explain';
import { fill, useCommon, useCopy, useLabel } from '../../lib/i18n';
import { api, readSessionUser } from '../../lib/session';
import { ListSearch, choicesFrom, formatMoney, useListSearch } from '../stock/ListTools';

type Tab = 'stock' | 'low' | 'received';

export function StoreScreen() {
  const t = useCopy(stockOnHandCopy);
  const common = useCommon();
  const label = useLabel();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [stock, setStock] = useState<StockOnHandRecord[]>([]);
  const [receipts, setReceipts] = useState<GoodsReceiptRecord[]>([]);
  const [low, setLow] = useState<LowStockRecord[]>([]);
  const [tab, setTab] = useState<Tab>('stock');
  const [openId, setOpenId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const session = readSessionUser();
    setUser(session);
    setReady(true);
    if (!session) return;
    void Promise.all([api.listStock(), api.listReceipts(), api.listLowStock()])
      .then(([nextStock, nextReceipts, nextLow]) => {
        setStock(nextStock);
        setReceipts(nextReceipts);
        setLow(nextLow);
      })
      .catch((caught: unknown) => setError(explainApiError(caught, setUser)));
  }, []);

  const sortedStock = useMemo(
    () =>
      [...stock].sort(
        (left, right) =>
          left.itemName.localeCompare(right.itemName) ||
          left.locationName.localeCompare(right.locationName),
      ),
    [stock],
  );
  const stockFilters = useListSearch(sortedStock, stockText, stockLocation);
  const stockPage = usePage(stockFilters.shown, 15);
  const lowFilters = useListSearch(low, lowText);
  const lowPage = usePage(lowFilters.shown, 15);
  const receiptFilters = useListSearch(receipts, receiptText, receiptLocation);
  const receiptPage = usePage(receiptFilters.shown, 15);

  const locationChoices = useMemo(
    () =>
      choicesFrom(
        [
          ...stock.map((row) => [row.locationId, row.locationName] as const),
          ...receipts.map((row) => [row.locationId, row.locationName] as const),
        ],
        (row) => row[0],
        (row) => row[1],
      ),
    [stock, receipts],
  );

  if (!ready) return <KaramLoader label={t.loading} fullPage />;
  if (!user) {
    return (
      <p>
        <Link href="/login">{common.signIn}</Link> {t.signInSuffix}
      </p>
    );
  }

  const unit = (baseUnit: StockOnHandRecord['baseUnit']) => label(BASE_UNIT_LABELS[baseUnit]);
  const opened = receipts.find((row) => row.id === openId) ?? null;
  const search = { search: t.search, clearFilters: t.clearFilters };

  const tabs = [
    { key: 'stock', label: t.tabStock, count: stock.length },
    { key: 'low', label: common.lowStock, count: low.length, tone: 'attention' as const },
    { key: 'received', label: t.goodsReceived, count: receipts.length },
  ];

  return (
    <section className="kz-stack">
      <div className="kz-page-head kz-page-action-head">
        <div>
          <h1>{common.menuStockOnHand}</h1>
          <p>{t.intro}</p>
        </div>
        {can(user.role, 'stock', 'C') ? (
          <div className="kz-dashboard-actions">
            <Link className="kz-button" href="/bills">
              {common.goodsIn}
            </Link>
            {can(user.role, 'purchases', 'R') ? (
              <Link className="kz-button kz-button-outline" href="/purchases">
                {common.purchaseOrders}
              </Link>
            ) : null}
          </div>
        ) : null}
      </div>
      {error ? (
        <p className="kz-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="kz-panel kz-table-wrap kz-stack">
        <StatusTabs
          tabs={tabs}
          active={tab}
          label={t.tabsLabel}
          onChange={(key) => setTab(key as Tab)}
        />

        {tab === 'stock' ? (
          <>
            <ListSearch
              filters={stockFilters}
              copy={{ ...search, searchPlaceholder: t.searchStock }}
              choiceLabel={t.location}
              choiceAll={t.allLocations}
              choices={locationChoices}
              onChange={() => stockPage.setPage(1)}
            />
            {stock.length === 0 ? (
              <p className="kz-empty">{t.nothingInStock}</p>
            ) : stockFilters.shown.length === 0 ? (
              <p className="kz-empty">{t.noMatches}</p>
            ) : (
              <table className="kz-table">
                <thead>
                  <tr>
                    <th>{t.item}</th>
                    <th>{t.location}</th>
                    <th className="kz-num">{t.quantity}</th>
                  </tr>
                </thead>
                <tbody>
                  {stockPage.rows.map((row) => (
                    <tr key={`${row.itemId}:${row.locationId}`}>
                      <td>
                        <strong>{row.itemName}</strong>
                      </td>
                      <td className="kz-col-place">{row.locationName}</td>
                      <td className="kz-num">
                        {row.quantityBase} {unit(row.baseUnit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <Pagination
              page={stockPage.page}
              pageCount={stockPage.pageCount}
              total={stockPage.total}
              from={stockPage.from}
              to={stockPage.to}
              onPage={stockPage.setPage}
              labels={common}
            />
          </>
        ) : null}

        {tab === 'low' ? (
          <>
            <p className="kz-help">{t.lowStockHelp}</p>
            {low.length > 0 ? (
              <ListSearch
                filters={lowFilters}
                copy={{ ...search, searchPlaceholder: t.searchLow }}
                onChange={() => lowPage.setPage(1)}
              />
            ) : null}
            {low.length === 0 ? (
              <p className="kz-empty">{t.nothingLow}</p>
            ) : lowFilters.shown.length === 0 ? (
              <p className="kz-empty">{t.noMatches}</p>
            ) : (
              <table className="kz-table">
                <thead>
                  <tr>
                    <th>{t.item}</th>
                    <th className="kz-num">{t.inStock}</th>
                    <th className="kz-num">{t.reorderLevel}</th>
                  </tr>
                </thead>
                <tbody>
                  {lowPage.rows.map((row) => (
                    <tr key={row.itemId}>
                      <td>
                        <strong>{row.itemName}</strong>
                      </td>
                      <td className="kz-num">
                        <span className="kz-stock-pill" data-tone="problem">
                          {row.onHand} {unit(row.baseUnit)}
                        </span>
                      </td>
                      <td className="kz-num">
                        {row.reorderLevel} {unit(row.baseUnit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <Pagination
              page={lowPage.page}
              pageCount={lowPage.pageCount}
              total={lowPage.total}
              from={lowPage.from}
              to={lowPage.to}
              onPage={lowPage.setPage}
              labels={common}
            />
          </>
        ) : null}

        {tab === 'received' ? (
          <>
            <ListSearch
              filters={receiptFilters}
              copy={{ ...search, searchPlaceholder: t.searchReceipts }}
              choiceLabel={t.location}
              choiceAll={t.allLocations}
              choices={locationChoices}
              onChange={() => receiptPage.setPage(1)}
            />
            {receipts.length === 0 ? (
              <p className="kz-empty">{t.noGoodsReceived}</p>
            ) : receiptFilters.shown.length === 0 ? (
              <p className="kz-empty">{t.noMatches}</p>
            ) : (
              <table className="kz-table">
                <thead>
                  <tr>
                    <th>{t.number}</th>
                    <th>{t.received}</th>
                    <th>{t.supplier}</th>
                    <th>{t.location}</th>
                    <th>{t.purchase}</th>
                    <th>{t.bill}</th>
                    <th>{t.items}</th>
                    <th className="kz-row-action">{t.action}</th>
                  </tr>
                </thead>
                <tbody>
                  {receiptPage.rows.map((receipt) => (
                    <tr
                      key={receipt.id}
                      className="kz-row-clickable"
                      onClick={() => setOpenId(receipt.id)}
                    >
                      <td className="kz-col-number">
                        <strong>{receipt.number}</strong>
                      </td>
                      <td className="kz-nowrap">{formatDisplayDate(receipt.receivedOn)}</td>
                      <td>{receipt.supplierName || <Dash />}</td>
                      <td className="kz-col-place">{receipt.locationName}</td>
                      <td className="kz-col-number">{receipt.purchaseNumber ?? <Dash />}</td>
                      <td className="kz-nowrap">{receipt.billNumber ?? <Dash />}</td>
                      <td className="kz-nowrap">{itemCount(receipt.lines.length)}</td>
                      <td className="kz-row-action">
                        <button
                          type="button"
                          className="kz-button-quiet"
                          onClick={(event) => {
                            event.stopPropagation();
                            setOpenId(receipt.id);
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
              page={receiptPage.page}
              pageCount={receiptPage.pageCount}
              total={receiptPage.total}
              from={receiptPage.from}
              to={receiptPage.to}
              onPage={receiptPage.setPage}
              labels={common}
            />
          </>
        ) : null}
      </div>

      <FormDialog
        buttonLabel={opened?.number ?? ''}
        title={opened ? fill(t.receiptTitle, { number: opened.number }) : ''}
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
                  <dt>{t.supplier}</dt>
                  <dd>{opened.supplierName || '—'}</dd>
                </div>
                <div>
                  <dt>{t.location}</dt>
                  <dd>{opened.locationName}</dd>
                </div>
                <div>
                  <dt>{t.received}</dt>
                  <dd>{formatDisplayDate(opened.receivedOn)}</dd>
                </div>
                <div>
                  <dt>{t.purchase}</dt>
                  <dd>{opened.purchaseNumber ?? '—'}</dd>
                </div>
                <div>
                  <dt>{t.bill}</dt>
                  <dd>{opened.billNumber ?? '—'}</dd>
                </div>
                <div>
                  <dt>{t.receivedBy}</dt>
                  <dd>
                    {opened.receivedByName ?? '—'}
                    {opened.receivedAt ? ` · ${formatRiyadhDateTime(new Date(opened.receivedAt))}` : ''}
                  </dd>
                </div>
                {opened.checkedByName ? (
                  <div>
                    <dt>{t.checkedBy}</dt>
                    <dd>{opened.checkedByName}</dd>
                  </div>
                ) : null}
                {opened.billTotal ? (
                  <div>
                    <dt>{t.billTotal}</dt>
                    <dd>{formatMoney(opened.billTotal)} SAR</dd>
                  </div>
                ) : null}
              </dl>
              <div className="kz-table-wrap">
                <table className="kz-table">
                  <thead>
                    <tr>
                      <th>{t.item}</th>
                      <th className="kz-num">{t.quantity}</th>
                      <th className="kz-num">{t.rejected}</th>
                      <th className="kz-num">{t.inStoreUnits}</th>
                      <th>{t.batchNumber}</th>
                      <th>{t.expiresOn}</th>
                      <th className="kz-num">{t.unitCost}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {opened.lines.map((line, index) => (
                      <tr key={`${line.itemName}-${index}`}>
                        <td>
                          <strong>{line.itemName}</strong>
                        </td>
                        <td className="kz-num">
                          {line.quantity} {line.purchaseUnit}
                        </td>
                        <td className="kz-num">
                          {Number(line.rejectedQuantity) > 0
                            ? `${line.rejectedQuantity} ${line.purchaseUnit} · ${line.rejectReason ?? ''}`
                            : '—'}
                        </td>
                        <td className="kz-num">
                          {line.quantityBase} {unit(line.baseUnit)}
                        </td>
                        <td>{line.batchNumber ?? '—'}</td>
                        <td>{line.expiresOn ? formatDisplayDate(line.expiresOn) : '—'}</td>
                        <td className="kz-num">{formatMoney(line.unitCost)} SAR</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {opened.hasBillFile ? (
                <div className="kz-row-actions">
                  <button
                    type="button"
                    className="kz-button kz-button-outline"
                    onClick={() => openBill(opened.id)}
                  >
                    {t.viewBill}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null
        }
      </FormDialog>
    </section>
  );

  function itemCount(count: number): string {
    return count === 1 ? t.oneItem : fill(t.itemCount, { count });
  }

  function openBill(receiptId: string): void {
    void api
      .billFile(receiptId)
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        window.open(url, '_blank', 'noopener');
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      })
      .catch((caught: unknown) => setError(explainApiError(caught, setUser)));
  }
}

function Dash() {
  return <span className="kz-muted-dash">—</span>;
}

function stockText(row: StockOnHandRecord): string {
  return `${row.itemName} ${row.locationName}`;
}

function stockLocation(row: StockOnHandRecord): string {
  return row.locationId;
}

function lowText(row: LowStockRecord): string {
  return row.itemName;
}

function receiptText(row: GoodsReceiptRecord): string {
  return [
    row.number,
    row.supplierName,
    row.billNumber ?? '',
    row.purchaseNumber ?? '',
    row.locationName,
    ...row.lines.map((line) => line.itemName),
  ].join(' ');
}

function receiptLocation(row: GoodsReceiptRecord): string {
  return row.locationId;
}
