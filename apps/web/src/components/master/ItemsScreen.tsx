'use client';

import { ApiError } from '@knazawy/api-client';
import type { SessionUser } from '@knazawy/auth-client';
import { itemsCopy } from '@knazawy/i18n';
import {
  BASE_UNIT_LABELS,
  BASE_UNITS,
  STORAGE_TYPE_LABELS,
  STORAGE_TYPES,
  can,
} from '@knazawy/shared';
import type {
  ItemGroupRecord,
  ItemRecord,
  MajorGroupRecord,
  OverGroupRecord,
  SupplierRecord,
  UnitOfMeasureRecord,
} from '@knazawy/shared';
import { FormDialog, KaramLoader } from '@knazawy/ui-shell';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { fill, useCommon, useCopy, useLabel } from '../../lib/i18n';
import { api, clearSession, readSessionUser } from '../../lib/session';

import { CategoriesPanel, UomsPanel } from './CataloguePanels';
import { Field } from './Field';
import { masterApi } from './master-api';
import { MasterList } from './MasterList';
import { DASH, orDash } from './SetupParts';

interface ItemDraft {
  code: string;
  name: string;
  category: string;
  itemGroupId: string;
  baseUnit: (typeof BASE_UNITS)[number];
  purchaseUnit: string;
  conversionToBase: string;
  reorderLevel: string;
  shelfLifeDays: string;
  storageType: (typeof STORAGE_TYPES)[number];
  supplierIds: string[];
}

const empty: ItemDraft = {
  code: '',
  name: '',
  category: '',
  itemGroupId: '',
  baseUnit: BASE_UNITS[0],
  purchaseUnit: '',
  conversionToBase: '',
  reorderLevel: '0',
  shelfLifeDays: '0',
  storageType: STORAGE_TYPES[0],
  supplierIds: [],
};

function toDraft(item: ItemRecord): ItemDraft {
  return {
    code: item.code,
    name: item.name,
    category: item.category,
    itemGroupId: item.itemGroupId ?? '',
    baseUnit: item.baseUnit,
    purchaseUnit: item.purchaseUnit,
    conversionToBase: item.conversionToBase,
    reorderLevel: item.reorderLevel,
    shelfLifeDays: String(item.shelfLifeDays),
    storageType: item.storageType,
    supplierIds: item.supplierIds,
  };
}

export function ItemsScreen() {
  const t = useCopy(itemsCopy);
  const common = useCommon();
  const label = useLabel();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [items, setItems] = useState<ItemRecord[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [overGroups, setOverGroups] = useState<OverGroupRecord[]>([]);
  const [majorGroups, setMajorGroups] = useState<MajorGroupRecord[]>([]);
  const [itemGroups, setItemGroups] = useState<ItemGroupRecord[]>([]);
  const [uoms, setUoms] = useState<UnitOfMeasureRecord[]>([]);
  const [section, setSection] = useState<'items' | 'categories' | 'uoms'>('items');
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);

  async function reload(): Promise<void> {
    const [nextItems, nextSuppliers, nextOver, nextMajor, nextGroups, nextUoms] =
      await Promise.all([
        masterApi.listItems(),
        api.listSuppliers().catch(() => [] as SupplierRecord[]),
        api.listOverGroups(true).catch(() => [] as OverGroupRecord[]),
        api.listMajorGroups(true).catch(() => [] as MajorGroupRecord[]),
        api.listItemGroups(true).catch(() => [] as ItemGroupRecord[]),
        api.listUoms(true).catch(() => [] as UnitOfMeasureRecord[]),
      ]);
    setItems(nextItems);
    setSuppliers(nextSuppliers);
    setOverGroups(nextOver);
    setMajorGroups(nextMajor);
    setItemGroups(nextGroups);
    setUoms(nextUoms);
  }

  useEffect(() => {
    const session = readSessionUser();
    setUser(session);
    setReady(true);
    if (!session) return;
    void reload().catch((caught: unknown) => setError(explain(caught, setUser, t)));
  }, []);

  if (!ready) return <KaramLoader label={t.loading} fullPage />;
  if (!user) {
    const [beforeLink, afterLink] = t.signInToSee.split('{signIn}');
    return (
      <p>
        {beforeLink}
        <Link href="/login">{common.signIn}</Link>
        {afterLink}
      </p>
    );
  }

  const canCreate = can(user.role, 'stock', 'C');
  const canChange = can(user.role, 'stock', 'U');
  const unit = (item: ItemRecord) => label(BASE_UNIT_LABELS[item.baseUnit]);

  async function setActive(item: ItemRecord, active: boolean) {
    try {
      await masterApi.updateItem(item.id, { active });
      await reload();
    } catch (caught: unknown) {
      throw new Error(explain(caught, setUser, t));
    }
  }

  return (
    <section className="kz-stack kz-setup-scope">
      <div className="kz-page-head kz-page-action-head">
        <div>
          <h1>{common.menuItems}</h1>
          <p>{t.intro}</p>
        </div>
        {canCreate && section === 'items' ? (
          <FormDialog buttonLabel={t.newItem} title={t.newItem}>
            {({ close }) => (
              <ItemForm
                initial={empty}
                suppliers={suppliers}
                itemGroups={itemGroups.filter((g) => g.active)}
                uoms={uoms.filter((u) => u.active)}
                submitLabel={t.saveItem}
                onSubmit={async (draft) => {
                  try {
                    await api.createItem({
                      ...draft,
                      itemGroupId: draft.itemGroupId || null,
                      shelfLifeDays: Number(draft.shelfLifeDays),
                    });
                    await reload();
                    close();
                    return '';
                  } catch (caught: unknown) {
                    return explain(caught, setUser, t);
                  }
                }}
              />
            )}
          </FormDialog>
        ) : null}
      </div>
      <div className="kz-row" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={section === 'items'}
          className={section === 'items' ? 'kz-button' : 'kz-button-quiet'}
          onClick={() => setSection('items')}
        >
          {t.sectionItems} ({items.filter((i) => i.active).length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === 'categories'}
          className={section === 'categories' ? 'kz-button' : 'kz-button-quiet'}
          onClick={() => setSection('categories')}
        >
          {t.sectionCategories} ({itemGroups.filter((g) => g.active).length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === 'uoms'}
          className={section === 'uoms' ? 'kz-button' : 'kz-button-quiet'}
          onClick={() => setSection('uoms')}
        >
          {t.sectionUoms} ({uoms.filter((u) => u.active).length})
        </button>
      </div>
      {error ? (
        <p className="kz-error" role="alert">
          {error}
        </p>
      ) : null}
      {section === 'categories' ? (
        <CategoriesPanel
          t={t}
          canCreate={canCreate}
          canChange={canChange}
          overGroups={overGroups}
          majorGroups={majorGroups}
          itemGroups={itemGroups}
          onReload={reload}
          onError={setError}
        />
      ) : null}
      {section === 'uoms' ? (
        <UomsPanel
          t={t}
          canCreate={canCreate}
          canChange={canChange}
          uoms={uoms}
          onReload={reload}
          onError={setError}
        />
      ) : null}
      {section === 'items' ? (
      <MasterList
        rows={items}
        copy={t}
        emptyText={t.noItems}
        canEdit={canChange}
        canArchive={canChange}
        rowName={(item) => item.name}
        searchText={(item) =>
          `${item.code} ${item.name} ${item.category} ${item.overGroupName ?? ''} ${item.majorGroupName ?? ''} ${item.itemGroupName ?? ''}`
        }
        columns={[
          { label: t.code, cell: (item) => <strong>{item.code}</strong> },
          { label: t.name, cell: (item) => item.name },
          {
            label: t.category,
            cell: (item) =>
              item.overGroupName && item.majorGroupName && item.itemGroupName
                ? `${item.overGroupName} › ${item.majorGroupName} › ${item.itemGroupName}`
                : orDash(item.category),
          },
          {
            label: t.unit,
            cell: (item) => `${item.conversionToBase} ${unit(item)} / ${item.purchaseUnit}`,
          },
          { label: t.storage, cell: (item) => label(STORAGE_TYPE_LABELS[item.storageType]) },
          {
            label: t.reorder,
            cell: (item) =>
              Number(item.reorderLevel) > 0 ? `${item.reorderLevel} ${unit(item)}` : DASH,
          },
        ]}
        onArchive={(item) => setActive(item, false)}
        onRestore={(item) => setActive(item, true)}
        renderEdit={(item, done) => (
          <ItemForm
            key={item.id}
            initial={toDraft(item)}
            suppliers={suppliers}
            itemGroups={itemGroups.filter((g) => g.active)}
            uoms={uoms.filter((u) => u.active)}
            submitLabel={t.saveChanges}
            onSubmit={async (draft) => {
              try {
                const { supplierIds, ...fields } = draft;
                const sameSuppliers =
                  supplierIds.length === item.supplierIds.length &&
                  supplierIds.every((id) => item.supplierIds.includes(id));
                await masterApi.updateItem(item.id, {
                  ...fields,
                  itemGroupId: draft.itemGroupId || null,
                  shelfLifeDays: Number(draft.shelfLifeDays),
                  // Unchanged links are left alone. An archived supplier cannot be linked
                  // again, so only open ones are sent.
                  ...(sameSuppliers
                    ? {}
                    : {
                        supplierIds: supplierIds.filter((id) =>
                          suppliers.some((supplier) => supplier.id === id),
                        ),
                      }),
                });
                await reload();
                done(fill(t.updated, { name: draft.name }));
                return '';
              } catch (caught: unknown) {
                return explain(caught, setUser, t);
              }
            }}
          />
        )}
      />
      ) : null}
    </section>
  );
}

/** The item fields, for a new item and for an edit. `onSubmit` returns an error, or ''. */
function ItemForm({
  initial,
  suppliers,
  itemGroups,
  uoms,
  submitLabel,
  onSubmit,
}: {
  initial: ItemDraft;
  suppliers: SupplierRecord[];
  itemGroups: ItemGroupRecord[];
  uoms: UnitOfMeasureRecord[];
  submitLabel: string;
  onSubmit: (draft: ItemDraft) => Promise<string>;
}) {
  const t = useCopy(itemsCopy);
  const label = useLabel();
  const [form, setForm] = useState(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="kz-form kz-form-grid"
      onSubmit={(event) => {
        event.preventDefault();
        setBusy(true);
        setError('');
        void onSubmit(form)
          .then((problem) => {
            setError(problem);
            if (!problem) setForm(initial);
          })
          .finally(() => setBusy(false));
      }}
    >
      <Field label={t.code}>
        <input
          value={form.code}
          onChange={(event) => setForm({ ...form, code: event.target.value })}
          required
        />
      </Field>
      <Field label={t.name}>
        <input
          value={form.name}
          onChange={(event) => setForm({ ...form, name: event.target.value })}
          required
        />
      </Field>
      {itemGroups.length > 0 ? (
        <Field label={t.itemGroup}>
          <select
            value={form.itemGroupId}
            onChange={(event) => {
              const id = event.target.value;
              const picked = itemGroups.find((g) => g.id === id);
              setForm({
                ...form,
                itemGroupId: id,
                category: picked ? picked.name : form.category,
              });
            }}
          >
            <option value="">{t.chooseItemGroup}</option>
            {itemGroups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.overGroupName} › {g.majorGroupName} › {g.name}
              </option>
            ))}
          </select>
        </Field>
      ) : null}
      <Field label={t.category}>
        <input
          value={form.category}
          onChange={(event) => setForm({ ...form, category: event.target.value })}
          required
        />
      </Field>
      <Field label={t.baseUnit}>
        <select
          value={form.baseUnit}
          onChange={(event) =>
            setForm({ ...form, baseUnit: event.target.value as (typeof BASE_UNITS)[number] })
          }
        >
          {BASE_UNITS.map((option) => (
            <option key={option} value={option}>
              {label(BASE_UNIT_LABELS[option])}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t.purchaseUnit} hint={t.purchaseUnitHint}>
        <input
          list="kz-uom-codes"
          value={form.purchaseUnit}
          onChange={(event) => setForm({ ...form, purchaseUnit: event.target.value })}
          required
        />
        <datalist id="kz-uom-codes">
          {uoms.map((u) => (
            <option key={u.id} value={u.code}>
              {u.description}
            </option>
          ))}
        </datalist>
      </Field>
      <Field label={t.conversion} hint={t.conversionHint}>
        <input
          inputMode="decimal"
          value={form.conversionToBase}
          onChange={(event) => setForm({ ...form, conversionToBase: event.target.value })}
          required
        />
      </Field>
      <Field label={t.reorderLevel} hint={t.reorderLevelHint}>
        <input
          inputMode="decimal"
          value={form.reorderLevel}
          onChange={(event) => setForm({ ...form, reorderLevel: event.target.value })}
          required
        />
      </Field>
      <Field label={t.shelfLife}>
        <input
          inputMode="numeric"
          value={form.shelfLifeDays}
          onChange={(event) => setForm({ ...form, shelfLifeDays: event.target.value })}
          required
        />
      </Field>
      <Field label={t.storage}>
        <select
          value={form.storageType}
          onChange={(event) =>
            setForm({ ...form, storageType: event.target.value as (typeof STORAGE_TYPES)[number] })
          }
        >
          {STORAGE_TYPES.map((storage) => (
            <option key={storage} value={storage}>
              {label(STORAGE_TYPE_LABELS[storage])}
            </option>
          ))}
        </select>
      </Field>
      {suppliers.length > 0 ? (
        <fieldset className="kz-field kz-span-2 kz-check-grid">
          <legend>{t.suppliers}</legend>
          {suppliers.map((supplier) => (
            <label key={supplier.id} className="kz-check">
              <input
                type="checkbox"
                checked={form.supplierIds.includes(supplier.id)}
                onChange={(event) => {
                  const supplierIds = event.target.checked
                    ? [...form.supplierIds, supplier.id]
                    : form.supplierIds.filter((id) => id !== supplier.id);
                  setForm({ ...form, supplierIds });
                }}
              />
              {supplier.name}
            </label>
          ))}
        </fieldset>
      ) : null}
      {error ? (
        <p className="kz-error kz-span-2" role="alert">
          {error}
        </p>
      ) : null}
      <button className="kz-button kz-span-2" type="submit" disabled={busy}>
        {busy ? t.saving : submitLabel}
      </button>
    </form>
  );
}

function explain(
  error: unknown,
  setUser: (user: SessionUser | null) => void,
  t: { signInToContinue: string; somethingWentWrong: string },
): string {
  if (error instanceof ApiError && error.status === 401) {
    clearSession();
    setUser(null);
    return t.signInToContinue;
  }
  return error instanceof Error ? error.message : t.somethingWentWrong;
}
