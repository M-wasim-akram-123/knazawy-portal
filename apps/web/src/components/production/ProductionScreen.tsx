'use client';

import type { SessionUser } from '@knazawy/auth-client';
import { productionCopy } from '@knazawy/i18n';
import {
  BASE_UNIT_LABELS,
  can,
  formatDisplayDate,
  recipeIngredientQuantity,
  recipeStockYield,
  todayInRiyadh,
} from '@knazawy/shared';
import type {
  LocationRecord,
  ProductionRecord,
  RecipeRecord,
  StockOnHandRecord,
} from '@knazawy/shared';
import { FormDialog, KaramLoader, Pagination, usePage } from '@knazawy/ui-shell';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

import { explainApiError } from '../../lib/explain';
import { fill, useCopy, useCommon, useLabel } from '../../lib/i18n';
import { api, readSessionUser } from '../../lib/session';
import { Field } from '../master/Field';
import { ListSearch, choicesFrom, formatMoney, useListSearch } from '../stock/ListTools';

const batchText = (row: ProductionRecord): string =>
  [row.number, row.recipeName, row.locationName].join(' ');
const batchLocation = (row: ProductionRecord): string => row.locationId;

export function ProductionScreen() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [recipes, setRecipes] = useState<RecipeRecord[]>([]);
  const [locations, setLocations] = useState<LocationRecord[]>([]);
  const [stock, setStock] = useState<StockOnHandRecord[]>([]);
  const [batches, setBatches] = useState<ProductionRecord[]>([]);
  const [recipeId, setRecipeId] = useState('');
  const [locationId, setLocationId] = useState('');
  const [producedOn, setProducedOn] = useState(todayInRiyadh());
  const [plannedPortions, setPlannedPortions] = useState('');
  const [actualPortions, setActualPortions] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [saving, setSaving] = useState(false);
  const [ready, setReady] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const filters = useListSearch(batches, batchText, batchLocation);
  const page = usePage(filters.shown, 10);
  const t = useCopy(productionCopy);
  const common = useCommon();
  const label = useLabel();

  useEffect(() => {
    const session = readSessionUser();
    setUser(session);
    setReady(true);
    if (!session) return;
    void Promise.all([
      api.listRecipes(),
      api.listLocations(),
      api.listStock(),
      api.listProduction(),
    ])
      .then(([nextRecipes, nextLocations, nextStock, nextBatches]) => {
        const cookable = nextRecipes.filter(
          (recipe) => recipe.active && recipe.status === 'APPROVED',
        );
        const openLocations = nextLocations.filter((location) => location.active);
        setRecipes(cookable);
        setLocations(openLocations);
        setStock(nextStock);
        setBatches(nextBatches);
        setRecipeId(cookable[0]?.id ?? '');
        setLocationId(openLocations[0]?.id ?? '');
      })
      .catch((caught: unknown) => setError(explainApiError(caught, setUser)));
  }, []);

  const onHand = useMemo(() => {
    const totals = new Map<string, string>();
    for (const row of stock) totals.set(`${row.itemId}:${row.locationId}`, row.quantityBase);
    return totals;
  }, [stock]);

  if (!ready) return <KaramLoader label={t.loading} fullPage />;
  if (!user) {
    return (
      <p>
        <Link href="/login">{common.signIn}</Link> {t.signInSuffix}
      </p>
    );
  }

  const canRecord = can(user.role, 'recipes', 'C');
  const opened = batches.find((row) => row.id === openId) ?? null;
  const recipe = recipes.find((row) => row.id === recipeId) ?? null;
  const stockYield =
    recipe && locationId
      ? recipeStockYield({
          wastagePercent: recipe.wastagePercent,
          lines: recipe.lines.map((line) => ({
            itemName: line.itemName,
            quantityPerPortion: line.quantityPerPortion,
            available: onHand.get(`${line.itemId}:${locationId}`) ?? '0',
          })),
        })
      : null;
  const preview =
    recipe && actualPortions.trim() !== ''
      ? recipe.lines.map((line) => {
          const batch = recipeIngredientQuantity({
            quantityPerPortion: line.quantityPerPortion,
            portions: actualPortions.trim(),
            wastagePercent: recipe.wastagePercent,
          });
          const unit = label(BASE_UNIT_LABELS[line.baseUnit]);
          const available = onHand.get(`${line.itemId}:${locationId}`) ?? '0';
          const short = batch.ok ? Number(available) < Number(batch.batch) : false;
          return {
            itemId: line.itemId,
            itemName: line.itemName,
            unit,
            needed: batch.ok ? `${batch.batch} ${unit}` : '—',
            available: `${available} ${unit}`,
            short,
          };
        })
      : [];

  return (
    <section className="kz-stack">
      <div className="kz-page-head kz-page-action-head">
        <div>
          <h1>{common.menuProduction}</h1>
          <p>{t.intro}</p>
        </div>
        {canRecord ? (
          <button
            className="kz-button kz-form-dialog-trigger"
            type="button"
            aria-haspopup="dialog"
            onClick={() => {
              setError('');
              setDialogOpen(true);
            }}
          >
            {t.newBatch}
          </button>
        ) : null}
      </div>
      {error && !dialogOpen ? (
        <p className="kz-error" role="alert">
          {error}
        </p>
      ) : null}
      {saved ? <p role="status">{saved}</p> : null}
      <div className="kz-workspace kz-workspace-single">
        {canRecord ? (
          <FormDialog
            buttonLabel={t.newBatch}
            title={t.newBatch}
            showTrigger={false}
            isOpen={dialogOpen}
            onOpenChange={setDialogOpen}
          >
            {({ close }) => (
              <form
                className="kz-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  setError('');
                  setSaved('');
                  setSaving(true);
                  void api
                    .createProduction({
                      recipeId,
                      locationId,
                      producedOn,
                      plannedPortions: plannedPortions.trim(),
                      actualPortions: actualPortions.trim(),
                      note: note.trim() || undefined,
                    })
                    .then(async (batch) => {
                      setBatches((current) => [batch, ...current]);
                      setSaved(
                        fill(t.recorded, {
                          number: batch.number,
                          portions: batch.actualPortions,
                          cost: batch.costPerPortion,
                        }),
                      );
                      setPlannedPortions('');
                      setActualPortions('');
                      setNote('');
                      setStock(await api.listStock());
                      close();
                    })
                    .catch((caught: unknown) => setError(explainApiError(caught, setUser)))
                    .finally(() => setSaving(false));
                }}
              >
                <Field label={t.recipe}>
                  <select
                    value={recipeId}
                    onChange={(event) => setRecipeId(event.target.value)}
                    required
                  >
                    {recipes.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t.cookedAt}>
                  <select
                    value={locationId}
                    onChange={(event) => setLocationId(event.target.value)}
                    required
                  >
                    {locations.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={t.cookedOn} hint={t.dateHint}>
                  <input
                    type="date"
                    value={producedOn}
                    onChange={(event) => setProducedOn(event.target.value)}
                    required
                  />
                </Field>
                {stockYield?.ok ? (
                  <p role="status">
                    {fill(t.canMake, { portions: stockYield.portions })}
                    {fill(stockYield.portions === '0' ? t.notEnoughForOne : t.limitedBy, {
                      items: stockYield.limitingIngredients.join(t.listSeparator),
                    })}
                  </p>
                ) : null}
                <Field label={t.plannedPortions}>
                  <input
                    inputMode="numeric"
                    value={plannedPortions}
                    onChange={(event) => setPlannedPortions(event.target.value)}
                    required
                  />
                </Field>
                <Field label={t.portionsMade} hint={t.portionsMadeHint}>
                  <input
                    inputMode="numeric"
                    value={actualPortions}
                    onChange={(event) => setActualPortions(event.target.value)}
                    required
                  />
                </Field>
                <Field label={t.note}>
                  <input
                    value={note}
                    maxLength={200}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder={t.optional}
                  />
                </Field>
                {preview.length > 0 ? (
                  <div className="kz-table-wrap">
                    <table className="kz-table">
                      <thead>
                        <tr>
                          <th>{t.ingredient}</th>
                          <th>{t.needed}</th>
                          <th>{t.inThisLocation}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {preview.map((row) => (
                          <tr key={row.itemId}>
                            <td>{row.itemName}</td>
                            <td>{row.needed}</td>
                            <td>
                              {row.available}
                              {row.short ? t.notEnoughSuffix : ''}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : null}
                {error ? (
                  <p className="kz-error" role="alert">
                    {error}
                  </p>
                ) : null}
                <button
                  className="kz-button"
                  type="submit"
                  disabled={saving || recipes.length === 0 || locations.length === 0}
                >
                  {saving ? t.recording : t.recordBatch}
                </button>
                {recipes.length === 0 ? <p>{t.approveFirst}</p> : null}
              </form>
            )}
          </FormDialog>
        ) : null}
        <div className="kz-panel kz-table-wrap kz-stack">
          <h2>{t.batches}</h2>
          {batches.length === 0 ? (
            <p className="kz-empty">{t.noBatches}</p>
          ) : (
            <>
              <ListSearch
                filters={filters}
                copy={t}
                onChange={() => page.setPage(1)}
                choiceLabel={t.location}
                choiceAll={t.allLocations}
                choices={choicesFrom(batches, batchLocation, (row) => row.locationName)}
              />
              {filters.shown.length === 0 ? (
                <p className="kz-empty">{t.noMatches}</p>
              ) : (
                <table className="kz-table">
                  <thead>
                    <tr>
                      <th>{t.number}</th>
                      <th>{t.recipe}</th>
                      <th>{t.location}</th>
                      <th>{t.cooked}</th>
                      <th className="kz-num">{t.portions}</th>
                      <th className="kz-num">{t.ingredientCost}</th>
                      <th className="kz-num">{t.costPerPortion}</th>
                      <th className="kz-row-action">{t.action}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {page.rows.map((batch) => (
                      <tr
                        key={batch.id}
                        className="kz-row-clickable"
                        aria-selected={batch.id === openId}
                        onClick={() => setOpenId(batch.id)}
                      >
                        <td className="kz-col-number">
                          <strong>{batch.number}</strong>
                        </td>
                        <td>{batch.recipeName}</td>
                        <td className="kz-col-place">{batch.locationName}</td>
                        <td className="kz-nowrap">{formatDisplayDate(batch.producedOn)}</td>
                        <td className="kz-num">
                          {batch.actualPortions}
                          {batch.actualPortions !== batch.plannedPortions ? (
                            <span className="kz-help">
                              {fill(t.plannedSuffix, { count: batch.plannedPortions })}
                            </span>
                          ) : null}
                        </td>
                        <td className="kz-num">{formatMoney(batch.totalCost)} SAR</td>
                        <td className="kz-num">{formatMoney(batch.costPerPortion)} SAR</td>
                        <td className="kz-row-action">
                          <button
                            type="button"
                            className="kz-button-quiet"
                            onClick={(event) => {
                              event.stopPropagation();
                              setOpenId(batch.id);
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
                page={page.page}
                pageCount={page.pageCount}
                total={page.total}
                from={page.from}
                to={page.to}
                onPage={page.setPage}
                labels={common}
              />
            </>
          )}
        </div>
      </div>
      <FormDialog
        buttonLabel={opened?.number ?? ''}
        title={opened ? `${opened.number} · ${opened.recipeName}` : ''}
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
                  <dt>{t.cookedAt}</dt>
                  <dd>{opened.locationName}</dd>
                </div>
                <div>
                  <dt>{t.cookedOn}</dt>
                  <dd>{formatDisplayDate(opened.producedOn)}</dd>
                </div>
                <div>
                  <dt>{t.plannedPortions}</dt>
                  <dd>{opened.plannedPortions}</dd>
                </div>
                <div>
                  <dt>{t.portionsMade}</dt>
                  <dd>{opened.actualPortions}</dd>
                </div>
                <div>
                  <dt>{t.costPerPortion}</dt>
                  <dd>{formatMoney(opened.costPerPortion)} SAR</dd>
                </div>
                {opened.note ? (
                  <div>
                    <dt>{t.note}</dt>
                    <dd>{opened.note}</dd>
                  </div>
                ) : null}
              </dl>
              <h3>{t.ingredientsTaken}</h3>
              <div className="kz-table-wrap">
                <table className="kz-table">
                  <thead>
                    <tr>
                      <th>{t.ingredient}</th>
                      <th className="kz-num">{t.quantity}</th>
                      <th className="kz-num">{t.cost}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {opened.lines.map((line, index) => (
                      <tr key={`${line.itemName}-${index}`}>
                        <td>{line.itemName}</td>
                        <td className="kz-num">
                          {line.quantityBase} {label(BASE_UNIT_LABELS[line.baseUnit])}
                        </td>
                        <td className="kz-num">{formatMoney(line.cost)} SAR</td>
                      </tr>
                    ))}
                    <tr>
                      <td>
                        <strong>{t.total}</strong>
                      </td>
                      <td />
                      <td className="kz-num">
                        <strong>{formatMoney(opened.totalCost)} SAR</strong>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          ) : null
        }
      </FormDialog>
    </section>
  );
}
