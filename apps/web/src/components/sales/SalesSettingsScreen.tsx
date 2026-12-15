'use client';

import type { SessionUser } from '@knazawy/auth-client';
import { salesSettingsCopy } from '@knazawy/i18n';
import {
  POS_REASON_KINDS,
  can,
  type DiningTableRecord,
  type KitchenStationRecord,
  type LocationRecord,
  type MealSessionRecord,
  type OutletRecord,
  type PosMenuItemRecord,
  type PosReasonKind,
  type PosReasonRecord,
  type PosSettingsRecord,
  type PosWaiterRecord,
  type RecipeRecord,
} from '@knazawy/shared';
import { KaramLoader } from '@knazawy/ui-shell';
import { useCallback, useEffect, useState } from 'react';

import { explainApiError } from '../../lib/explain';
import { useCommon, useCopy } from '../../lib/i18n';
import { api, readSessionUser } from '../../lib/session';
import { Field } from '../master/Field';

import { ControlsPanel } from './ControlsPanel';
import { SetupList, type Draft } from './SetupList';

type Tab =
  'controls' | 'outlets' | 'tables' | 'sessions' | 'stations' | 'menu' | 'waiters' | 'reasons';

const OUTLET_TABS: readonly Tab[] = ['tables', 'sessions', 'stations', 'menu', 'waiters'];

const text = (draft: Draft, key: string): string => {
  const value = draft[key];
  return typeof value === 'string' ? value.trim() : '';
};

/** Only what changed, so a Change pop-up never resends a field it did not touch. */
function changes(draft: Draft, keys: string[]): Record<string, string | boolean> {
  const out: Record<string, string | boolean> = {};
  for (const key of keys) {
    if (key in draft) out[key] = typeof draft[key] === 'string' ? text(draft, key) : draft[key]!;
  }
  return out;
}

export function SalesSettingsScreen() {
  const t = useCopy(salesSettingsCopy);
  const common = useCommon();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<Tab>('controls');
  const [error, setError] = useState('');
  const [settings, setSettings] = useState<PosSettingsRecord | null>(null);
  const [outlets, setOutlets] = useState<OutletRecord[]>([]);
  const [outletId, setOutletId] = useState('');
  const [kitchens, setKitchens] = useState<LocationRecord[]>([]);
  const [recipes, setRecipes] = useState<RecipeRecord[]>([]);
  const [reasons, setReasons] = useState<PosReasonRecord[]>([]);
  const [tables, setTables] = useState<DiningTableRecord[]>([]);
  const [sessions, setSessions] = useState<MealSessionRecord[]>([]);
  const [stations, setStations] = useState<KitchenStationRecord[]>([]);
  const [menu, setMenu] = useState<PosMenuItemRecord[]>([]);
  const [waiters, setWaiters] = useState<PosWaiterRecord[]>([]);

  const explain = useCallback((caught: unknown) => explainApiError(caught, setUser), []);
  const canRead = user ? can(user.role, 'pos_setup', 'R') || can(user.role, 'pos', 'R') : false;
  const canEdit = user ? can(user.role, 'pos_setup', 'U') : false;

  useEffect(() => {
    const session = readSessionUser();
    setUser(session);
    setReady(true);
    if (!session || !(can(session.role, 'pos_setup', 'R') || can(session.role, 'pos', 'R'))) return;
    void (async () => {
      try {
        const editor = can(session.role, 'pos_setup', 'U');
        const [nextSettings, nextOutlets, nextReasons, locations, allRecipes] = await Promise.all([
          api.getPosSettings(),
          api.listOutlets(),
          api.listPosReasons(),
          editor ? api.listLocations() : Promise.resolve([] as LocationRecord[]),
          editor ? api.listRecipes() : Promise.resolve([] as RecipeRecord[]),
        ]);
        setSettings(nextSettings);
        setOutlets(nextOutlets);
        setOutletId((current) => current || nextOutlets[0]?.id || '');
        setReasons(nextReasons);
        setKitchens(locations.filter((row) => row.type === 'KITCHEN' && row.active));
        setRecipes(allRecipes.filter((row) => row.status === 'APPROVED' && row.active));
      } catch (caught: unknown) {
        setError(explainApiError(caught, setUser));
      }
    })();
  }, []);

  const loadOutlet = useCallback(
    async (id: string) => {
      if (!id) return;
      try {
        const [nextTables, nextSessions, nextStations, nextMenu, nextWaiters] = await Promise.all([
          api.listDiningTables(id),
          api.listMealSessions(id),
          api.listKitchenStations(id),
          api.listPosMenu(id),
          api.listPosWaiters(id),
        ]);
        setTables(nextTables);
        setSessions(nextSessions);
        setStations(nextStations);
        setMenu(nextMenu);
        setWaiters(nextWaiters);
      } catch (caught: unknown) {
        setError(explain(caught));
      }
    },
    [explain],
  );

  useEffect(() => {
    void loadOutlet(outletId);
  }, [outletId, loadOutlet]);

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
  if (!canRead) return <p>{t.notForRole}</p>;

  const tabs: Array<[Tab, string]> = [
    ['controls', t.tabControls],
    ['outlets', t.tabOutlets],
    ['tables', t.tabTables],
    ['sessions', t.tabSessions],
    ['stations', t.tabStations],
    ['menu', t.tabMenu],
    ['waiters', t.tabWaiters],
    ['reasons', t.tabReasons],
  ];
  const kindLabel = (kind: PosReasonKind) => t[`kind${kind}`];
  const needsOutlet = OUTLET_TABS.includes(tab);
  const activeStations = stations.filter((row) => row.active);

  return (
    <section className="kz-stack">
      <div className="kz-page-head">
        <h1>{t.title}</h1>
        <p>{t.intro}</p>
      </div>
      {error ? (
        <p className="kz-error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="kz-tabs" role="tablist">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={tab === id ? 'kz-tab-on' : ''}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {needsOutlet ? (
        outlets.length === 0 ? (
          <p className="kz-empty">{t.noOutlet}</p>
        ) : (
          <div className="kz-form-row">
            <Field label={t.outlet}>
              <select value={outletId} onChange={(event) => setOutletId(event.target.value)}>
                {outlets.map((outlet) => (
                  <option key={outlet.id} value={outlet.id}>
                    {outlet.name} · {outlet.code}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        )
      ) : null}

      {tab === 'controls' && settings ? (
        <ControlsPanel
          settings={settings}
          canEdit={canEdit}
          onSaved={setSettings}
          explain={explain}
        />
      ) : null}

      {tab === 'outlets' ? (
        <SetupList<OutletRecord>
          rows={outlets}
          canEdit={canEdit}
          explain={explain}
          addLabel={t.addOutlet}
          editLabel={t.editOutlet}
          emptyText={canEdit && kitchens.length === 0 ? t.noKitchen : undefined}
          searchText={(row) => `${row.code} ${row.name} ${row.nameAr ?? ''}`}
          columns={[
            { label: t.code, cell: (row) => row.code },
            { label: t.name, cell: (row) => row.name },
            { label: t.nameAr, cell: (row) => <span dir="rtl">{row.nameAr ?? ''}</span> },
            { label: t.kitchen, cell: (row) => row.kitchenLocationName },
            { label: t.receiptPrinter, cell: (row) => row.receiptPrinter ?? '—' },
          ]}
          fields={[
            { key: 'code', label: t.code, type: 'text', required: true, createOnly: true },
            { key: 'name', label: t.name, type: 'text', required: true },
            { key: 'nameAr', label: t.nameAr, type: 'text', dir: 'rtl' },
            {
              key: 'kitchenLocationId',
              label: t.kitchen,
              hint: t.kitchenHint,
              type: 'select',
              required: true,
              options: kitchens.map((row) => ({ value: row.id, label: row.name })),
            },
            { key: 'receiptPrinter', label: t.receiptPrinter, type: 'text' },
          ]}
          toDraft={(row) => ({
            code: row?.code ?? '',
            name: row?.name ?? '',
            nameAr: row?.nameAr ?? '',
            kitchenLocationId: row?.kitchenLocationId ?? kitchens[0]?.id ?? '',
            receiptPrinter: row?.receiptPrinter ?? '',
          })}
          onCreate={async (draft) => {
            const created = await api.createOutlet({
              code: text(draft, 'code'),
              name: text(draft, 'name'),
              nameAr: text(draft, 'nameAr'),
              kitchenLocationId: text(draft, 'kitchenLocationId'),
              receiptPrinter: text(draft, 'receiptPrinter'),
            });
            setOutlets((current) => [...current, created]);
            setOutletId((current) => current || created.id);
          }}
          onUpdate={async (row, draft) => {
            const updated = await api.updateOutlet(
              row.id,
              changes(draft, ['name', 'nameAr', 'kitchenLocationId', 'receiptPrinter', 'active']),
            );
            setOutlets((current) => current.map((item) => (item.id === row.id ? updated : item)));
          }}
        />
      ) : null}

      {tab === 'tables' && outletId ? (
        <SetupList<DiningTableRecord>
          rows={tables}
          canEdit={canEdit}
          explain={explain}
          addLabel={t.addTable}
          editLabel={t.editTable}
          searchText={(row) => `${row.area} ${row.name}`}
          columns={[
            { label: t.area, cell: (row) => row.area },
            { label: t.table, cell: (row) => row.name },
            { label: t.seats, cell: (row) => row.seats },
          ]}
          fields={[
            { key: 'area', label: t.area, type: 'text', required: true },
            { key: 'name', label: t.table, type: 'text', required: true },
            { key: 'seats', label: t.seats, type: 'number', required: true },
          ]}
          toDraft={(row) => ({
            area: row?.area ?? tables.at(-1)?.area ?? '',
            name: row?.name ?? '',
            seats: String(row?.seats ?? 4),
          })}
          onCreate={async (draft) => {
            const created = await api.createDiningTable(outletId, {
              area: text(draft, 'area'),
              name: text(draft, 'name'),
              seats: Number(text(draft, 'seats')),
            });
            setTables((current) => [...current, created]);
          }}
          onUpdate={async (row, draft) => {
            const change = changes(draft, ['area', 'name', 'active']);
            const updated = await api.updateDiningTable(row.id, {
              ...change,
              ...('seats' in draft ? { seats: Number(text(draft, 'seats')) } : {}),
            });
            setTables((current) => current.map((item) => (item.id === row.id ? updated : item)));
          }}
        />
      ) : null}

      {tab === 'sessions' && outletId ? (
        <SetupList<MealSessionRecord>
          rows={sessions}
          canEdit={canEdit}
          explain={explain}
          hint={t.sessionHint}
          addLabel={t.addSession}
          editLabel={t.editSession}
          searchText={(row) => row.name}
          columns={[
            { label: t.session, cell: (row) => row.name },
            { label: t.startsAt, cell: (row) => row.startsAt },
            { label: t.endsAt, cell: (row) => row.endsAt },
          ]}
          fields={[
            { key: 'name', label: t.session, type: 'text', required: true },
            { key: 'startsAt', label: t.startsAt, type: 'time', required: true },
            { key: 'endsAt', label: t.endsAt, type: 'time', required: true },
          ]}
          toDraft={(row) => ({
            name: row?.name ?? '',
            startsAt: row?.startsAt ?? '12:00',
            endsAt: row?.endsAt ?? '16:00',
          })}
          onCreate={async (draft) => {
            const created = await api.createMealSession(outletId, {
              name: text(draft, 'name'),
              startsAt: text(draft, 'startsAt'),
              endsAt: text(draft, 'endsAt'),
            });
            setSessions((current) => [...current, created]);
          }}
          onUpdate={async (row, draft) => {
            const updated = await api.updateMealSession(
              row.id,
              changes(draft, ['name', 'startsAt', 'endsAt', 'active']),
            );
            setSessions((current) => current.map((item) => (item.id === row.id ? updated : item)));
          }}
        />
      ) : null}

      {tab === 'stations' && outletId ? (
        <SetupList<KitchenStationRecord>
          rows={stations}
          canEdit={canEdit}
          explain={explain}
          addLabel={t.addStation}
          editLabel={t.editStation}
          searchText={(row) => `${row.name} ${row.printer ?? ''}`}
          columns={[
            { label: t.station, cell: (row) => row.name },
            { label: t.printer, cell: (row) => row.printer ?? '—' },
          ]}
          fields={[
            { key: 'name', label: t.station, type: 'text', required: true },
            { key: 'printer', label: t.printer, type: 'text' },
          ]}
          toDraft={(row) => ({ name: row?.name ?? '', printer: row?.printer ?? '' })}
          onCreate={async (draft) => {
            const created = await api.createKitchenStation(outletId, {
              name: text(draft, 'name'),
              printer: text(draft, 'printer'),
            });
            setStations((current) => [...current, created]);
          }}
          onUpdate={async (row, draft) => {
            const updated = await api.updateKitchenStation(
              row.id,
              changes(draft, ['name', 'printer', 'active']),
            );
            setStations((current) => current.map((item) => (item.id === row.id ? updated : item)));
          }}
        />
      ) : null}

      {tab === 'menu' && outletId ? (
        <SetupList<PosMenuItemRecord>
          rows={menu}
          canEdit={canEdit}
          explain={explain}
          addLabel={t.addMenuItem}
          editLabel={t.editMenuItem}
          searchText={(row) => `${row.code} ${row.name} ${row.nameAr ?? ''} ${row.category}`}
          columns={[
            { label: t.code, cell: (row) => row.code },
            { label: t.name, cell: (row) => row.name },
            { label: t.category, cell: (row) => row.category },
            { label: t.price, cell: (row) => row.price },
            { label: t.station, cell: (row) => row.stationName ?? t.noStation },
            { label: t.recipe, cell: (row) => row.recipeName },
          ]}
          fields={[
            {
              key: 'recipeId',
              label: t.recipe,
              hint: t.recipeHint,
              type: 'select',
              required: true,
              createOnly: true,
              options: recipes.map((row) => ({ value: row.id, label: row.name })),
            },
            { key: 'code', label: t.code, type: 'text', required: true, createOnly: true },
            { key: 'name', label: t.name, type: 'text', required: true },
            { key: 'nameAr', label: t.nameAr, type: 'text', dir: 'rtl' },
            { key: 'category', label: t.category, type: 'text', required: true },
            {
              key: 'price',
              label: t.price,
              hint: settings?.pricesIncludeVat ? t.priceHintIncl : t.priceHintExcl,
              type: 'money',
              required: true,
            },
            {
              key: 'stationId',
              label: t.station,
              type: 'select',
              options: [
                { value: '', label: t.noStation },
                ...activeStations.map((row) => ({ value: row.id, label: row.name })),
              ],
            },
          ]}
          toDraft={(row) => ({
            recipeId: row?.recipeId ?? recipes[0]?.id ?? '',
            code: row?.code ?? '',
            name: row?.name ?? '',
            nameAr: row?.nameAr ?? '',
            category: row?.category ?? '',
            price: row?.price ?? '',
            stationId: row?.stationId ?? activeStations[0]?.id ?? '',
          })}
          onCreate={async (draft) => {
            const created = await api.createPosMenuItem(outletId, {
              recipeId: text(draft, 'recipeId'),
              code: text(draft, 'code'),
              name: text(draft, 'name'),
              nameAr: text(draft, 'nameAr'),
              category: text(draft, 'category'),
              price: text(draft, 'price'),
              stationId: text(draft, 'stationId') || undefined,
            });
            setMenu((current) => [...current, created]);
          }}
          onUpdate={async (row, draft) => {
            const updated = await api.updatePosMenuItem(
              row.id,
              changes(draft, ['name', 'nameAr', 'category', 'price', 'stationId', 'active']),
            );
            setMenu((current) => current.map((item) => (item.id === row.id ? updated : item)));
          }}
        />
      ) : null}

      {tab === 'waiters' && outletId ? (
        <SetupList<PosWaiterRecord>
          rows={waiters}
          canEdit={canEdit}
          explain={explain}
          hint={t.waitersHint}
          addLabel={t.addWaiter}
          editLabel={t.editWaiter}
          searchText={(row) => row.name}
          columns={[{ label: t.name, cell: (row) => row.name }]}
          fields={[{ key: 'name', label: t.name, type: 'text', required: true }]}
          toDraft={(row) => ({ name: row?.name ?? '' })}
          onCreate={async (draft) => {
            const created = await api.createPosWaiter(outletId, { name: text(draft, 'name') });
            setWaiters((current) => [...current, created]);
          }}
          onUpdate={async (row, draft) => {
            const updated = await api.updatePosWaiter(row.id, changes(draft, ['name', 'active']));
            setWaiters((current) => current.map((item) => (item.id === row.id ? updated : item)));
          }}
        />
      ) : null}

      {tab === 'reasons' ? (
        <SetupList<PosReasonRecord>
          rows={reasons}
          canEdit={canEdit}
          explain={explain}
          addLabel={t.addReason}
          editLabel={t.editReason}
          searchText={(row) => `${kindLabel(row.kind)} ${row.label} ${row.labelAr ?? ''}`}
          columns={[
            { label: t.usedFor, cell: (row) => kindLabel(row.kind) },
            { label: t.reason, cell: (row) => row.label },
            { label: t.reasonAr, cell: (row) => <span dir="rtl">{row.labelAr ?? ''}</span> },
          ]}
          fields={[
            {
              key: 'kind',
              label: t.usedFor,
              type: 'select',
              required: true,
              createOnly: true,
              options: POS_REASON_KINDS.map((kind) => ({ value: kind, label: kindLabel(kind) })),
            },
            { key: 'label', label: t.reason, type: 'text', required: true },
            { key: 'labelAr', label: t.reasonAr, type: 'text', dir: 'rtl' },
          ]}
          toDraft={(row) => ({
            kind: row?.kind ?? 'DISCOUNT',
            label: row?.label ?? '',
            labelAr: row?.labelAr ?? '',
          })}
          onCreate={async (draft) => {
            const created = await api.createPosReason({
              kind: text(draft, 'kind') as PosReasonKind,
              label: text(draft, 'label'),
              labelAr: text(draft, 'labelAr'),
            });
            setReasons((current) => [...current, created]);
          }}
          onUpdate={async (row, draft) => {
            const updated = await api.updatePosReason(
              row.id,
              changes(draft, ['label', 'labelAr', 'active']),
            );
            setReasons((current) => current.map((item) => (item.id === row.id ? updated : item)));
          }}
        />
      ) : null}
    </section>
  );
}
