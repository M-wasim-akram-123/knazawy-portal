'use client';

import type { SessionUser } from '@knazawy/auth-client';
import { reportsCopy } from '@knazawy/i18n';
import type {
  CountVarianceRow,
  InventoryDashboardSummary,
  IssueReportRow,
  PurchaseReportRow,
  ReceivingReportRow,
  StockValuationRow,
  TransferReportRow,
} from '@knazawy/shared';
import { KaramLoader } from '@knazawy/ui-shell';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

import { explainApiError } from '../../lib/explain';
import { useCommon, useCopy } from '../../lib/i18n';
import { api, readSessionUser } from '../../lib/session';

type ReportTab = 'purchases' | 'receiving' | 'valuation' | 'issues' | 'transfers' | 'variance';

function downloadCsv(filename: string, headers: string[], rows: string[][]): void {
  const escape = (cell: string) => `"${cell.replace(/"/g, '""')}"`;
  const lines = [headers.map(escape).join(','), ...rows.map((r) => r.map(escape).join(','))];
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function ReportsScreen() {
  const t = useCopy(reportsCopy);
  const common = useCommon();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [ready, setReady] = useState(false);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [tab, setTab] = useState<ReportTab>('purchases');
  const [error, setError] = useState('');
  const [summary, setSummary] = useState<InventoryDashboardSummary | null>(null);
  const [purchases, setPurchases] = useState<PurchaseReportRow[]>([]);
  const [receiving, setReceiving] = useState<ReceivingReportRow[]>([]);
  const [valuation, setValuation] = useState<StockValuationRow[]>([]);
  const [issues, setIssues] = useState<IssueReportRow[]>([]);
  const [transfers, setTransfers] = useState<TransferReportRow[]>([]);
  const [variance, setVariance] = useState<CountVarianceRow[]>([]);

  const load = useCallback(async (fromDate: string, toDate: string) => {
    setError('');
    try {
      const f = fromDate || undefined;
      const td = toDate || undefined;
      const [s, p, r, v, i, tr, cv] = await Promise.all([
        api.inventoryDashboard(f, td),
        api.purchaseReport(f, td),
        api.receivingReport(f, td),
        api.stockValuationReport(),
        api.issueReport(f, td),
        api.transferReport(f, td),
        api.countVarianceReport(f, td),
      ]);
      setSummary(s);
      setPurchases(p);
      setReceiving(r);
      setValuation(v);
      setIssues(i);
      setTransfers(tr);
      setVariance(cv);
    } catch (caught: unknown) {
      setError(explainApiError(caught, setUser));
    }
  }, []);

  useEffect(() => {
    const session = readSessionUser();
    setUser(session);
    setReady(true);
    if (!session) return;
    void load('', '');
  }, [load]);

  if (!ready) return <KaramLoader label={t.loading} fullPage />;
  if (!user) {
    return (
      <p>
        <Link href="/login">{common.signIn}</Link> {t.signInSuffix}
      </p>
    );
  }

  function exportCurrent(): void {
    if (tab === 'purchases') {
      downloadCsv(
        'purchase-report.csv',
        ['PO Number', 'Date', 'Supplier', 'Status', 'Method', 'Item Code', 'Item', 'Category', 'Ordered', 'Received', 'Unit Price (SAR)', 'Total (SAR)'],
        purchases.map((r) => [r.number, r.orderedOn, r.supplierName, r.status, r.orderMethod, r.itemCode, r.itemName, r.category, r.orderedQty, r.receivedQty, r.unitPrice, r.lineTotal]),
      );
    } else if (tab === 'receiving') {
      downloadCsv(
        'receiving-grn-report.csv',
        ['GRN Number', 'Date', 'PO Number', 'Supplier', 'Bill No', 'Location', 'Item Code', 'Item', 'Qty', 'Base Qty', 'Unit Cost (SAR)', 'Value (SAR)'],
        receiving.map((r) => [r.number, r.receivedOn, r.purchaseNumber ?? '', r.supplierName, r.billNumber ?? '', r.locationName, r.itemCode, r.itemName, r.quantity, r.quantityBase, r.unitCost, r.lineValue]),
      );
    } else if (tab === 'valuation') {
      downloadCsv(
        'stock-valuation-report.csv',
        ['Item Code', 'Item', 'Category', 'Location', 'Unit', 'On Hand', 'Reorder Level', 'Stock Value (SAR)', 'Low Stock'],
        valuation.map((r) => [r.itemCode, r.itemName, r.category, r.locationName, r.baseUnit, r.onHandQty, r.reorderLevel, r.stockValue, r.belowReorder ? 'YES' : 'NO']),
      );
    } else if (tab === 'issues') {
      downloadCsv(
        'store-issues-report.csv',
        ['Issue No', 'Date', 'Location', 'Reason', 'Item Code', 'Item', 'Unit', 'Qty', 'Cost (SAR)'],
        issues.map((r) => [r.number, r.issuedOn, r.locationName, r.reason, r.itemCode, r.itemName, r.baseUnit, r.quantityBase, r.totalCost]),
      );
    } else if (tab === 'transfers') {
      downloadCsv(
        'internal-transfers-report.csv',
        ['Transfer No', 'Sent On', 'Received On', 'From', 'To', 'Status', 'Item Code', 'Item', 'Unit', 'Qty'],
        transfers.map((r) => [r.number, r.sentOn, r.receivedOn ?? '', r.fromLocation, r.toLocation, r.status, r.itemCode, r.itemName, r.baseUnit, r.quantityBase]),
      );
    } else {
      downloadCsv(
        'stock-count-variance-report.csv',
        ['Count No', 'Date', 'Location', 'Status', 'Item Code', 'Item', 'Unit', 'System Qty', 'Counted Qty', 'Variance'],
        variance.map((r) => [r.number, r.countedOn, r.locationName, r.status, r.itemCode, r.itemName, r.baseUnit, r.systemQty, r.countedQty, r.varianceQty]),
      );
    }
  }

  return (
    <section className="kz-stack">
      <div className="kz-page-head kz-page-action-head">
        <div>
          <h1>{t.title}</h1>
          <p>{t.intro}</p>
        </div>
        <div className="kz-row">
          <button type="button" className="kz-button" onClick={exportCurrent}>
            {t.exportExcel}
          </button>
          <button type="button" className="kz-button-quiet" onClick={() => window.print()}>
            {t.printPdf}
          </button>
        </div>
      </div>

      <form
        className="kz-panel kz-row"
        onSubmit={(e) => {
          e.preventDefault();
          void load(from, to);
        }}
      >
        <label>
          {t.from}{' '}
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label>
          {t.to}{' '}
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        <button type="submit" className="kz-button">
          {t.apply}
        </button>
      </form>

      {error ? (
        <p className="kz-error" role="alert">
          {error}
        </p>
      ) : null}

      {summary ? (
        <div className="kz-grid">
          <div className="kz-card">
            <p className="kz-muted">{t.kpiPurchases}</p>
            <strong>{summary.totalPurchaseValue} SAR</strong>
          </div>
          <div className="kz-card">
            <p className="kz-muted">{t.kpiReceived}</p>
            <strong>{summary.totalGoodsReceivedValue} SAR</strong>
          </div>
          <div className="kz-card">
            <p className="kz-muted">{t.kpiPendingPos}</p>
            <strong>{summary.pendingPurchaseOrders}</strong>
          </div>
          <div className="kz-card">
            <p className="kz-muted">{t.kpiStockValue}</p>
            <strong>{summary.currentStockValue} SAR</strong>
          </div>
          <div className="kz-card">
            <p className="kz-muted">{t.kpiIssues}</p>
            <strong>{summary.totalIssueValue} SAR</strong>
          </div>
          <div className="kz-card">
            <p className="kz-muted">{t.kpiWastage}</p>
            <strong>{summary.wastageValue} SAR</strong>
          </div>
          <div className="kz-card">
            <p className="kz-muted">{t.kpiPendingTransfers}</p>
            <strong>{summary.pendingTransfers}</strong>
          </div>
          <div className="kz-card">
            <p className="kz-muted">{t.kpiLowStock}</p>
            <strong>{summary.belowReorderCount}</strong>
          </div>
        </div>
      ) : null}

      <div className="kz-row" role="tablist">
        {(
          [
            ['purchases', t.tabPurchases],
            ['receiving', t.tabReceiving],
            ['valuation', t.tabValuation],
            ['issues', t.tabIssues],
            ['transfers', t.tabTransfers],
            ['variance', t.tabVariance],
          ] as const
        ).map(([key, labelText]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={tab === key ? 'kz-button' : 'kz-button-quiet'}
            onClick={() => setTab(key)}
          >
            {labelText}
          </button>
        ))}
      </div>

      <div className="kz-panel kz-table-wrap">
        {tab === 'purchases' ? (
          purchases.length === 0 ? (
            <p className="kz-muted">{t.noRows}</p>
          ) : (
            <table className="kz-table">
              <thead>
                <tr>
                  <th>PO</th>
                  <th>Date</th>
                  <th>Supplier</th>
                  <th>Status</th>
                  <th>Method</th>
                  <th>Item</th>
                  <th>Ordered</th>
                  <th>Received</th>
                  <th>Total (SAR)</th>
                </tr>
              </thead>
              <tbody>
                {purchases.map((r, idx) => (
                  <tr key={`${r.number}-${r.itemCode}-${idx}`}>
                    <td>{r.number}</td>
                    <td>{r.orderedOn}</td>
                    <td>{r.supplierName}</td>
                    <td>{r.status}</td>
                    <td>{r.orderMethod}</td>
                    <td>{r.itemName}</td>
                    <td>{r.orderedQty}</td>
                    <td>{r.receivedQty}</td>
                    <td>{r.lineTotal}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        ) : null}

        {tab === 'receiving' ? (
          receiving.length === 0 ? (
            <p className="kz-muted">{t.noRows}</p>
          ) : (
            <table className="kz-table">
              <thead>
                <tr>
                  <th>GRN</th>
                  <th>Date</th>
                  <th>PO</th>
                  <th>Supplier</th>
                  <th>Location</th>
                  <th>Item</th>
                  <th>Qty</th>
                  <th>Value (SAR)</th>
                </tr>
              </thead>
              <tbody>
                {receiving.map((r, idx) => (
                  <tr key={`${r.number}-${r.itemCode}-${idx}`}>
                    <td>{r.number}</td>
                    <td>{r.receivedOn}</td>
                    <td>{r.purchaseNumber ?? '—'}</td>
                    <td>{r.supplierName}</td>
                    <td>{r.locationName}</td>
                    <td>{r.itemName}</td>
                    <td>{r.quantityBase}</td>
                    <td>{r.lineValue}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        ) : null}

        {tab === 'valuation' ? (
          valuation.length === 0 ? (
            <p className="kz-muted">{t.noRows}</p>
          ) : (
            <table className="kz-table">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Item</th>
                  <th>Category</th>
                  <th>Location</th>
                  <th>On Hand</th>
                  <th>Reorder</th>
                  <th>Value (SAR)</th>
                </tr>
              </thead>
              <tbody>
                {valuation.map((r) => (
                  <tr key={`${r.itemCode}-${r.locationName}`}>
                    <td>{r.itemCode}</td>
                    <td>{r.itemName}</td>
                    <td>{r.category}</td>
                    <td>{r.locationName}</td>
                    <td>
                      {r.onHandQty} {r.baseUnit}
                    </td>
                    <td>{r.reorderLevel}</td>
                    <td>{r.stockValue}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        ) : null}

        {tab === 'issues' ? (
          issues.length === 0 ? (
            <p className="kz-muted">{t.noRows}</p>
          ) : (
            <table className="kz-table">
              <thead>
                <tr>
                  <th>Issue</th>
                  <th>Date</th>
                  <th>Location</th>
                  <th>Reason</th>
                  <th>Item</th>
                  <th>Qty</th>
                  <th>Cost (SAR)</th>
                </tr>
              </thead>
              <tbody>
                {issues.map((r, idx) => (
                  <tr key={`${r.number}-${r.itemCode}-${idx}`}>
                    <td>{r.number}</td>
                    <td>{r.issuedOn}</td>
                    <td>{r.locationName}</td>
                    <td>{r.reason}</td>
                    <td>{r.itemName}</td>
                    <td>
                      {r.quantityBase} {r.baseUnit}
                    </td>
                    <td>{r.totalCost}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        ) : null}

        {tab === 'transfers' ? (
          transfers.length === 0 ? (
            <p className="kz-muted">{t.noRows}</p>
          ) : (
            <table className="kz-table">
              <thead>
                <tr>
                  <th>Transfer</th>
                  <th>Sent</th>
                  <th>Received</th>
                  <th>From</th>
                  <th>To</th>
                  <th>Status</th>
                  <th>Item</th>
                  <th>Qty</th>
                </tr>
              </thead>
              <tbody>
                {transfers.map((r, idx) => (
                  <tr key={`${r.number}-${r.itemCode}-${idx}`}>
                    <td>{r.number}</td>
                    <td>{r.sentOn}</td>
                    <td>{r.receivedOn ?? '—'}</td>
                    <td>{r.fromLocation}</td>
                    <td>{r.toLocation}</td>
                    <td>{r.status}</td>
                    <td>{r.itemName}</td>
                    <td>
                      {r.quantityBase} {r.baseUnit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        ) : null}

        {tab === 'variance' ? (
          variance.length === 0 ? (
            <p className="kz-muted">{t.noRows}</p>
          ) : (
            <table className="kz-table">
              <thead>
                <tr>
                  <th>Count</th>
                  <th>Date</th>
                  <th>Location</th>
                  <th>Status</th>
                  <th>Item</th>
                  <th>System</th>
                  <th>Counted</th>
                  <th>Variance</th>
                </tr>
              </thead>
              <tbody>
                {variance.map((r, idx) => (
                  <tr key={`${r.number}-${r.itemCode}-${idx}`}>
                    <td>{r.number}</td>
                    <td>{r.countedOn}</td>
                    <td>{r.locationName}</td>
                    <td>{r.status}</td>
                    <td>{r.itemName}</td>
                    <td>{r.systemQty}</td>
                    <td>{r.countedQty}</td>
                    <td>{r.varianceQty}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        ) : null}
      </div>
    </section>
  );
}
