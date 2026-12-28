'use client';

import type { itemsCopy } from '@knazawy/i18n';
import {
  BASE_UNITS,
  BASE_UNIT_LABELS,
  UOM_CATEGORIES,
  type ItemGroupRecord,
  type MajorGroupRecord,
  type OverGroupRecord,
  type UnitOfMeasureRecord,
} from '@knazawy/shared';
import { useState } from 'react';

import { useLabel } from '../../lib/i18n';
import { api } from '../../lib/session';

import { Field } from './Field';

type ItemsText = (typeof itemsCopy)['en'];

interface CategoriesPanelProps {
  t: ItemsText;
  canCreate: boolean;
  canChange: boolean;
  overGroups: OverGroupRecord[];
  majorGroups: MajorGroupRecord[];
  itemGroups: ItemGroupRecord[];
  onReload: () => Promise<void>;
  onError: (message: string) => void;
}

export function CategoriesPanel({
  t,
  canCreate,
  canChange,
  overGroups,
  majorGroups,
  itemGroups,
  onReload,
  onError,
}: CategoriesPanelProps) {
  const [overName, setOverName] = useState('');
  const [majorOverId, setMajorOverId] = useState('');
  const [majorName, setMajorName] = useState('');
  const [itemMajorId, setItemMajorId] = useState('');
  const [itemName, setItemName] = useState('');
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    onError('');
    try {
      await action();
      await onReload();
    } catch (caught: unknown) {
      onError(caught instanceof Error ? caught.message : t.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="kz-stack">
      <div className="kz-card kz-stack">
        <h2>{t.overGroups}</h2>
        {canCreate ? (
          <form
            className="kz-row"
            onSubmit={(e) => {
              e.preventDefault();
              if (!overName.trim()) return;
              void run(async () => {
                await api.createOverGroup({ name: overName.trim() });
                setOverName('');
              });
            }}
          >
            <input
              value={overName}
              onChange={(e) => setOverName(e.target.value)}
              placeholder={t.overGroup}
              required
            />
            <button className="kz-button" type="submit" disabled={busy}>
              {t.addOverGroup}
            </button>
          </form>
        ) : null}
        {overGroups.length === 0 ? (
          <p className="kz-muted">{t.noOverGroups}</p>
        ) : (
          <table className="kz-table">
            <thead>
              <tr>
                <th>{t.name}</th>
                <th>{t.status}</th>
                {canChange ? <th>{t.action}</th> : null}
              </tr>
            </thead>
            <tbody>
              {overGroups.map((og) => (
                <tr key={og.id}>
                  <td>
                    <strong>{og.name}</strong>
                  </td>
                  <td>{og.active ? t.statusActive : t.statusArchived}</td>
                  {canChange ? (
                    <td>
                      <button
                        type="button"
                        className="kz-button-quiet"
                        disabled={busy}
                        onClick={() =>
                          void run(async () => {
                            await api.updateOverGroup(og.id, { active: !og.active });
                          })
                        }
                      >
                        {og.active ? t.archiveButton : t.restoreButton}
                      </button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="kz-card kz-stack">
        <h2>{t.majorGroups}</h2>
        {canCreate ? (
          <form
            className="kz-row"
            onSubmit={(e) => {
              e.preventDefault();
              if (!majorOverId || !majorName.trim()) return;
              void run(async () => {
                await api.createMajorGroup({ overGroupId: majorOverId, name: majorName.trim() });
                setMajorName('');
              });
            }}
          >
            <select
              value={majorOverId}
              onChange={(e) => setMajorOverId(e.target.value)}
              required
            >
              <option value="">{t.chooseOverGroup}</option>
              {overGroups
                .filter((og) => og.active)
                .map((og) => (
                  <option key={og.id} value={og.id}>
                    {og.name}
                  </option>
                ))}
            </select>
            <input
              value={majorName}
              onChange={(e) => setMajorName(e.target.value)}
              placeholder={t.majorGroup}
              required
            />
            <button className="kz-button" type="submit" disabled={busy}>
              {t.addMajorGroup}
            </button>
          </form>
        ) : null}
        {majorGroups.length === 0 ? (
          <p className="kz-muted">{t.noMajorGroups}</p>
        ) : (
          <table className="kz-table">
            <thead>
              <tr>
                <th>{t.overGroup}</th>
                <th>{t.majorGroup}</th>
                <th>{t.status}</th>
                {canChange ? <th>{t.action}</th> : null}
              </tr>
            </thead>
            <tbody>
              {majorGroups.map((mg) => (
                <tr key={mg.id}>
                  <td>{mg.overGroupName}</td>
                  <td>
                    <strong>{mg.name}</strong>
                  </td>
                  <td>{mg.active ? t.statusActive : t.statusArchived}</td>
                  {canChange ? (
                    <td>
                      <button
                        type="button"
                        className="kz-button-quiet"
                        disabled={busy}
                        onClick={() =>
                          void run(async () => {
                            await api.updateMajorGroup(mg.id, { active: !mg.active });
                          })
                        }
                      >
                        {mg.active ? t.archiveButton : t.restoreButton}
                      </button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="kz-card kz-stack">
        <h2>{t.itemGroups}</h2>
        {canCreate ? (
          <form
            className="kz-row"
            onSubmit={(e) => {
              e.preventDefault();
              if (!itemMajorId || !itemName.trim()) return;
              void run(async () => {
                await api.createItemGroup({ majorGroupId: itemMajorId, name: itemName.trim() });
                setItemName('');
              });
            }}
          >
            <select
              value={itemMajorId}
              onChange={(e) => setItemMajorId(e.target.value)}
              required
            >
              <option value="">{t.chooseMajorGroup}</option>
              {majorGroups
                .filter((mg) => mg.active)
                .map((mg) => (
                  <option key={mg.id} value={mg.id}>
                    {mg.overGroupName} — {mg.name}
                  </option>
                ))}
            </select>
            <input
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder={t.itemGroup}
              required
            />
            <button className="kz-button" type="submit" disabled={busy}>
              {t.addItemGroup}
            </button>
          </form>
        ) : null}
        {itemGroups.length === 0 ? (
          <p className="kz-muted">{t.noItemGroups}</p>
        ) : (
          <table className="kz-table">
            <thead>
              <tr>
                <th>{t.overGroup}</th>
                <th>{t.majorGroup}</th>
                <th>{t.itemGroup}</th>
                <th>{t.status}</th>
                {canChange ? <th>{t.action}</th> : null}
              </tr>
            </thead>
            <tbody>
              {itemGroups.map((ig) => (
                <tr key={ig.id}>
                  <td>{ig.overGroupName}</td>
                  <td>{ig.majorGroupName}</td>
                  <td>
                    <strong>{ig.name}</strong>
                  </td>
                  <td>{ig.active ? t.statusActive : t.statusArchived}</td>
                  {canChange ? (
                    <td>
                      <button
                        type="button"
                        className="kz-button-quiet"
                        disabled={busy}
                        onClick={() =>
                          void run(async () => {
                            await api.updateItemGroup(ig.id, { active: !ig.active });
                          })
                        }
                      >
                        {ig.active ? t.archiveButton : t.restoreButton}
                      </button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

interface UomsPanelProps {
  t: ItemsText;
  canCreate: boolean;
  canChange: boolean;
  uoms: UnitOfMeasureRecord[];
  onReload: () => Promise<void>;
  onError: (message: string) => void;
}

export function UomsPanel({
  t,
  canCreate,
  canChange,
  uoms,
  onReload,
  onError,
}: UomsPanelProps) {
  const label = useLabel();
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<(typeof UOM_CATEGORIES)[number]>('GENERAL');
  const [baseUnit, setBaseUnit] = useState<(typeof BASE_UNITS)[number]>('PIECE');
  const [conversionFactor, setConversionFactor] = useState('1');
  const [busy, setBusy] = useState(false);

  const catLabel = (cat: (typeof UOM_CATEGORIES)[number]) =>
    cat === 'WEIGHT'
      ? t.catWeight
      : cat === 'LIQUID'
        ? t.catLiquid
        : cat === 'KITCHEN'
          ? t.catKitchen
          : t.catGeneral;

  async function run(action: () => Promise<void>) {
    setBusy(true);
    onError('');
    try {
      await action();
      await onReload();
    } catch (caught: unknown) {
      onError(caught instanceof Error ? caught.message : t.somethingWentWrong);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="kz-card kz-stack">
      <h2>{t.sectionUoms}</h2>
      {canCreate ? (
        <form
          className="kz-form-grid"
          onSubmit={(e) => {
            e.preventDefault();
            if (!code.trim() || !description.trim()) return;
            void run(async () => {
              await api.createUom({
                code: code.trim(),
                description: description.trim(),
                category,
                baseUnit,
                conversionFactor,
              });
              setCode('');
              setDescription('');
              setConversionFactor('1');
            });
          }}
        >
          <Field label={t.uomCode}>
            <input value={code} onChange={(e) => setCode(e.target.value)} required />
          </Field>
          <Field label={t.uomDescription}>
            <input value={description} onChange={(e) => setDescription(e.target.value)} required />
          </Field>
          <Field label={t.uomCategory}>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as (typeof UOM_CATEGORIES)[number])}
            >
              {UOM_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {catLabel(c)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t.baseUnit}>
            <select
              value={baseUnit}
              onChange={(e) => setBaseUnit(e.target.value as (typeof BASE_UNITS)[number])}
            >
              {BASE_UNITS.map((u) => (
                <option key={u} value={u}>
                  {label(BASE_UNIT_LABELS[u])}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t.uomFactor}>
            <input
              value={conversionFactor}
              onChange={(e) => setConversionFactor(e.target.value)}
              inputMode="decimal"
              required
            />
          </Field>
          <div style={{ alignSelf: 'end' }}>
            <button className="kz-button" type="submit" disabled={busy}>
              {t.addUom}
            </button>
          </div>
        </form>
      ) : null}

      {uoms.length === 0 ? (
        <p className="kz-muted">{t.noUoms}</p>
      ) : (
        <table className="kz-table">
          <thead>
            <tr>
              <th>{t.uomCode}</th>
              <th>{t.uomDescription}</th>
              <th>{t.uomCategory}</th>
              <th>{t.baseUnit}</th>
              <th>{t.uomFactor}</th>
              <th>{t.status}</th>
              {canChange ? <th>{t.action}</th> : null}
            </tr>
          </thead>
          <tbody>
            {uoms.map((u) => (
              <tr key={u.id}>
                <td>
                  <strong>{u.code}</strong>
                </td>
                <td>{u.description}</td>
                <td>{catLabel(u.category)}</td>
                <td>{label(BASE_UNIT_LABELS[u.baseUnit])}</td>
                <td>{u.conversionFactor}</td>
                <td>{u.active ? t.statusActive : t.statusArchived}</td>
                {canChange ? (
                  <td>
                    <button
                      type="button"
                      className="kz-button-quiet"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          await api.updateUom(u.id, { active: !u.active });
                        })
                      }
                    >
                      {u.active ? t.archiveButton : t.restoreButton}
                    </button>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
