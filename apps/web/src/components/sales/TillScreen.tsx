'use client';

import './till.css';

import type { SessionUser } from '@knazawy/auth-client';
import { salesTillCopy } from '@knazawy/i18n';
import {
  can,
  type OutletRecord,
  type PosCheckLineRecord,
  type PosCheckRecord,
  type PosCheckWithTickets,
  type PosFloorRecord,
  type PosFloorTable,
  type PosMenuItemRecord,
  type PosReasonRecord,
  type PosSettingsRecord,
  type PosWaiterRecord,
} from '@knazawy/shared';
import { KaramLoader } from '@knazawy/ui-shell';
import { useCallback, useEffect, useRef, useState } from 'react';

import { explainApiError } from '../../lib/explain';
import { fill, useCommon, useCopy } from '../../lib/i18n';
import { api, readSessionUser } from '../../lib/session';

import { TillCheck } from './TillCheck';
import {
  DiscountDialog,
  MoveDialog,
  OpenTableDialog,
  SettleDialog,
  VoidDialog,
} from './TillDialogs';
import { TillFloor } from './TillFloor';
import { TillMenu } from './TillMenu';
import { TillOpenBills } from './TillOpenBills';
import { PrintPreview, type PrintJob } from './TillPrint';

export type TillCopy = (typeof salesTillCopy)['en'];

type Dialog =
  | { kind: 'open'; table: PosFloorTable }
  | { kind: 'discount' }
  | { kind: 'voidLine'; line: PosCheckLineRecord }
  | { kind: 'voidCheck' }
  | { kind: 'settle' }
  | { kind: 'move' };

const WIDE_KEY = 'knazawy.till.wide';
const FLOOR_REFRESH_MS = 20_000;

function readWide(): boolean {
  try {
    return window.localStorage.getItem(WIDE_KEY) !== 'false';
  } catch {
    return true;
  }
}

/**
 * The restaurant till: tables on the left, the menu in the middle, the open bill on the right.
 * Every rule (totals, limits, approvals) is the API's; this screen only asks and shows.
 */
export function TillScreen() {
  const t = useCopy(salesTillCopy);
  const common = useCommon();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState<PosSettingsRecord | null>(null);
  const [outlets, setOutlets] = useState<OutletRecord[]>([]);
  const [outletId, setOutletId] = useState('');
  const [floor, setFloor] = useState<PosFloorRecord | null>(null);
  const [menu, setMenu] = useState<PosMenuItemRecord[]>([]);
  const [waiters, setWaiters] = useState<PosWaiterRecord[]>([]);
  const [reasons, setReasons] = useState<PosReasonRecord[]>([]);
  const [check, setCheck] = useState<PosCheckRecord | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [printJob, setPrintJob] = useState<PrintJob | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [wide, setWide] = useState(true);
  const searchRef = useRef<HTMLInputElement>(null);

  const explain = useCallback((caught: unknown) => explainApiError(caught, setUser), []);
  const canUse = user ? can(user.role, 'pos', 'R') : false;

  useEffect(() => {
    const session = readSessionUser();
    setUser(session);
    setWide(readWide());
    setReady(true);
    if (!session || !can(session.role, 'pos', 'R')) return;
    void (async () => {
      try {
        const [nextSettings, nextOutlets, nextReasons] = await Promise.all([
          api.getPosSettings(),
          api.listOutlets(),
          api.listPosReasons(),
        ]);
        const active = nextOutlets.filter((row) => row.active);
        setSettings(nextSettings);
        setOutlets(active);
        setReasons(nextReasons.filter((row) => row.active));
        setOutletId((current) => current || active[0]?.id || '');
      } catch (caught: unknown) {
        setError(explainApiError(caught, setUser));
      }
    })();
  }, []);

  const loadFloor = useCallback(
    async (id: string) => {
      if (!id) return;
      try {
        setFloor(await api.getPosFloor(id));
      } catch (caught: unknown) {
        setError(explain(caught));
      }
    },
    [explain],
  );

  useEffect(() => {
    if (!outletId) return;
    setCheck(null);
    void (async () => {
      try {
        const [nextFloor, nextMenu, nextWaiters] = await Promise.all([
          api.getPosFloor(outletId),
          api.listPosMenu(outletId),
          api.listPosWaiters(outletId),
        ]);
        setFloor(nextFloor);
        setMenu(nextMenu.filter((row) => row.active));
        setWaiters(nextWaiters.filter((row) => row.active));
      } catch (caught: unknown) {
        setError(explain(caught));
      }
    })();
    const timer = window.setInterval(() => void loadFloor(outletId), FLOOR_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [outletId, explain, loadFloor]);

  /** Runs one till action: shows that it is working, and any refusal in plain words. */
  const run = useCallback(
    async <T,>(work: () => Promise<T>): Promise<T | undefined> => {
      setBusy(true);
      setError('');
      try {
        return await work();
      } catch (caught: unknown) {
        setError(explain(caught));
        return undefined;
      } finally {
        setBusy(false);
      }
    },
    [explain],
  );

  const flash = useCallback((message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice((current) => (current === message ? '' : current)), 4000);
  }, []);

  /** A changed check replaces the one on screen, and the floor catches up. */
  const show = useCallback(
    (next: PosCheckRecord) => {
      setCheck(next.status === 'OPEN' || next.status === 'BILLED' ? next : null);
      void loadFloor(next.outletId);
    },
    [loadFloor],
  );

  const ticketsText = (result: PosCheckWithTickets) =>
    result.kots
      .map((kot) => `${fill(t.kot, { n: kot.number })} · ${kot.stationName ?? t.allStations}`)
      .join(', ');

  async function selectCheck(id: string) {
    const next = await run(() => api.getPosCheck(id));
    if (next) setCheck(next);
  }

  function pickTable(table: PosFloorTable) {
    if (table.check) {
      void selectCheck(table.check.id);
      return;
    }
    setDialog({ kind: 'open', table });
  }

  async function startDirectSale() {
    // An empty direct sale already open is reused, so tapping twice never leaves blank bills.
    const empty = floor?.openChecks.find(
      (row) => row.mode === 'DIRECT' && row.itemCount === 0 && row.status === 'OPEN',
    );
    if (empty) {
      await selectCheck(empty.id);
      searchRef.current?.focus();
      return;
    }
    const next = await run(() => api.openPosCheck({ outletId, mode: 'DIRECT', covers: 1 }));
    if (next) {
      show(next);
      searchRef.current?.focus();
    }
  }

  async function addItem(item: PosMenuItemRecord, quantity: number) {
    if (!check) {
      setError(t.pickTableFirst);
      return;
    }
    const next = await run(() => api.addPosLine(check.id, { menuItemId: item.id, quantity }));
    if (next) {
      show(next);
      flash(fill(t.addedNotice, { name: quantity > 1 ? `${quantity} × ${item.name}` : item.name }));
    }
  }

  async function changeQuantity(line: PosCheckLineRecord, quantity: number) {
    if (!check) return;
    if (quantity < 1) {
      setDialog({ kind: 'voidLine', line });
      return;
    }
    const next = await run(() => api.updatePosLine(check.id, line.id, { quantity }));
    if (next) show(next);
  }

  async function removeDiscount(discountId: string) {
    if (!check) return;
    const next = await run(() => api.removePosDiscount(check.id, discountId));
    if (next) show(next);
  }

  async function send() {
    if (!check || check.pendingCount === 0 || busy) return;
    const result = await run(() => api.sendPosCheck(check.id));
    if (!result) return;
    show(result.check);
    flash(fill(t.sentNotice, { tickets: ticketsText(result) }));
    setPrintJob({ kind: 'kot', check: result.check, kots: result.kots });
  }

  async function printBill() {
    if (!check || check.itemCount === 0 || busy) return;
    const result = await run(() => api.billPosCheck(check.id));
    if (!result) return;
    show(result.check);
    setPrintJob({ kind: 'bill', check: result.check, kots: result.kots });
  }

  const openDialog = (next: Dialog) => {
    if (!check || busy) return;
    if ((next.kind === 'discount' || next.kind === 'settle') && check.itemCount === 0) return;
    setError('');
    setDialog(next);
  };

  // Function keys work anywhere on the till; typing a letter or digit goes to the search box.
  const keys = useRef<(event: KeyboardEvent) => void>(() => undefined);
  keys.current = (event: KeyboardEvent) => {
    if (dialog || printJob) return;
    const target = event.target as HTMLElement | null;
    const typing =
      target instanceof HTMLInputElement ||
      target instanceof HTMLTextAreaElement ||
      target instanceof HTMLSelectElement;
    const actions: Record<string, () => void> = {
      F2: () => searchRef.current?.focus(),
      F6: () => openDialog({ kind: 'discount' }),
      F8: () => void send(),
      F9: () => void printBill(),
      F10: () => openDialog({ kind: 'settle' }),
    };
    const action = actions[event.key];
    if (action) {
      event.preventDefault();
      action();
      return;
    }
    if (
      !typing &&
      event.key.length === 1 &&
      /[\p{L}\p{N}*]/u.test(event.key) &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      searchRef.current?.focus();
    }
  };

  useEffect(() => {
    const listener = (event: KeyboardEvent) => keys.current(event);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  function toggleWide() {
    setWide((current) => {
      try {
        window.localStorage.setItem(WIDE_KEY, String(!current));
      } catch {
        // A private window keeps the choice for this visit only.
      }
      return !current;
    });
  }

  if (!ready) return <KaramLoader label={t.loading} fullPage />;
  if (!user) {
    const [before, after] = t.signInToSee.split('{signIn}');
    return (
      <p>
        {before}
        <a href="/login">{common.signIn}</a>
        {after}
      </p>
    );
  }
  if (!canUse) return <p>{t.notForRole}</p>;
  if (!settings) {
    return error ? (
      <p className="kz-error" role="alert">
        {error}
      </p>
    ) : (
      <KaramLoader label={t.loading} fullPage />
    );
  }
  if (outlets.length === 0) return <p className="kz-empty">{t.noOutlet}</p>;

  const freeTables = (floor?.tables ?? []).filter((table) => table.status === 'FREE');

  return (
    <div className="kz-till-page" data-wide={wide}>
      <TillOpenBills
        t={t}
        checks={floor?.openChecks ?? []}
        currentId={check?.id ?? null}
        busy={busy}
        onCheck={(id) => void selectCheck(id)}
        onDirectSale={() => void startDirectSale()}
      />
      <section className="kz-till" data-wide={wide} aria-busy={busy}>
        <TillFloor
          t={t}
          outlets={outlets}
          outletId={outletId}
          onOutlet={setOutletId}
          floor={floor}
          currentId={check?.id ?? null}
          wide={wide}
          onToggleWide={toggleWide}
          onRefresh={() => void loadFloor(outletId)}
          onTable={pickTable}
        />
        <TillMenu
          t={t}
          menu={menu}
          searchRef={searchRef}
          hasCheck={check !== null}
          inBill={inBillCounts(check)}
          onAdd={(item, quantity) => void addItem(item, quantity)}
        />
        <TillCheck
          t={t}
          check={check}
          settings={settings}
          busy={busy}
          error={error}
          notice={notice}
          onQuantity={(line, quantity) => void changeQuantity(line, quantity)}
          onVoidLine={(line) => openDialog({ kind: 'voidLine', line })}
          onRemoveDiscount={(id) => void removeDiscount(id)}
          onSend={() => void send()}
          onDiscount={() => openDialog({ kind: 'discount' })}
          onBill={() => void printBill()}
          onSettle={() => openDialog({ kind: 'settle' })}
          onVoidCheck={() => openDialog({ kind: 'voidCheck' })}
          onMove={() => openDialog({ kind: 'move' })}
          onStart={() => void startDirectSale()}
        />

        {check ? (
          <a className="kz-till-mobilebar" href="#till-check">
            <span>
              {check.tableName ?? check.number} ·{' '}
              {check.lines.filter((line) => line.status !== 'VOIDED').length}
            </span>
            <strong>
              {t.total} {check.totals.total} SAR ↓
            </strong>
          </a>
        ) : null}

        {dialog?.kind === 'open' ? (
          <OpenTableDialog
            t={t}
            table={dialog.table}
            waiters={waiters}
            explain={explain}
            onClose={() => setDialog(null)}
            onOpen={async (input) => {
              const next = await api.openPosCheck({
                outletId,
                mode: 'DINE_IN',
                tableId: dialog.table.id,
                ...input,
              });
              setDialog(null);
              show(next);
              searchRef.current?.focus();
            }}
          />
        ) : null}
        {check && dialog?.kind === 'discount' ? (
          <DiscountDialog
            t={t}
            check={check}
            settings={settings}
            role={user.role}
            reasons={reasons}
            explain={explain}
            onClose={() => setDialog(null)}
            onDone={(next) => {
              setDialog(null);
              show(next);
            }}
          />
        ) : null}
        {check && (dialog?.kind === 'voidLine' || dialog?.kind === 'voidCheck') ? (
          <VoidDialog
            t={t}
            check={check}
            line={dialog.kind === 'voidLine' ? dialog.line : null}
            settings={settings}
            role={user.role}
            reasons={reasons}
            explain={explain}
            onClose={() => setDialog(null)}
            onDone={(next) => {
              setDialog(null);
              show(next);
              if (next.status === 'VOIDED') flash(fill(t.voidedNotice, { number: next.number }));
            }}
          />
        ) : null}
        {check && dialog?.kind === 'settle' ? (
          <SettleDialog
            t={t}
            check={check}
            explain={explain}
            onClose={() => setDialog(null)}
            onDone={(result) => {
              setDialog(null);
              show(result.check);
              flash(fill(t.settledNotice, { number: result.check.number }));
              setPrintJob({ kind: 'receipt', check: result.check, kots: result.kots });
            }}
          />
        ) : null}
        {check && dialog?.kind === 'move' ? (
          <MoveDialog
            t={t}
            check={check}
            tables={freeTables}
            explain={explain}
            onClose={() => setDialog(null)}
            onDone={(next) => {
              setDialog(null);
              show(next);
              flash(fill(t.movedNotice, { number: next.number, table: next.tableName ?? '' }));
            }}
          />
        ) : null}
        {printJob ? (
          <PrintPreview
            t={t}
            job={printJob}
            cashierName={user.name}
            onClose={() => {
              setPrintJob(null);
              searchRef.current?.focus();
            }}
            onKots={(kots) => setPrintJob({ kind: 'kot', check: printJob.check, kots })}
          />
        ) : null}
      </section>
    </div>
  );
}

/** How many of each dish the open bill holds, voided lines left out. */
function inBillCounts(check: PosCheckRecord | null): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const line of check?.lines ?? []) {
    if (line.status === 'VOIDED') continue;
    counts[line.menuItemId] = (counts[line.menuItemId] ?? 0) + line.quantity;
  }
  return counts;
}
