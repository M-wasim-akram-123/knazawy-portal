'use client';

import { salesSettingsCopy } from '@knazawy/i18n';
import {
  ROUND_OFF_STEPS,
  formatRiyadhDateTime,
  posSettingsError,
  type PosSettingsInput,
  type PosSettingsRecord,
  type RoundOffStep,
} from '@knazawy/shared';
import { useEffect, useState } from 'react';

import { fill, useCopy } from '../../lib/i18n';
import { api } from '../../lib/session';
import { Field } from '../master/Field';

/**
 * The till's controls. Only an administrator can save; others see the values read-only. The
 * same check runs here for a quick message and again on the server, which is the one that counts.
 */
export function ControlsPanel({
  settings,
  canEdit,
  onSaved,
  explain,
}: {
  settings: PosSettingsRecord;
  canEdit: boolean;
  onSaved: (next: PosSettingsRecord) => void;
  explain: (caught: unknown) => string;
}) {
  const t = useCopy(salesSettingsCopy);
  const [draft, setDraft] = useState<PosSettingsInput>(settings);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => setDraft(settings), [settings]);

  function set<K extends keyof PosSettingsInput>(key: K, value: PosSettingsInput[K]): void {
    setNotice('');
    setDraft((current) => ({ ...current, [key]: value }));
  }

  async function save(): Promise<void> {
    const problem = posSettingsError(draft);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError('');
    try {
      const saved = await api.savePosSettings({
        vatRatePercent: draft.vatRatePercent,
        pricesIncludeVat: draft.pricesIncludeVat,
        cashierDiscountLimitPercent: draft.cashierDiscountLimitPercent,
        maxDiscountPercent: draft.maxDiscountPercent,
        voidAfterKotNeedsApproval: draft.voidAfterKotNeedsApproval,
        complimentaryNeedsApproval: draft.complimentaryNeedsApproval,
        roundOffStep: draft.roundOffStep,
        sellerName: draft.sellerName,
        sellerNameAr: draft.sellerNameAr,
        vatNumber: draft.vatNumber,
        receiptFooter: draft.receiptFooter,
      });
      onSaved(saved);
      setNotice(t.saved);
    } catch (caught: unknown) {
      setError(explain(caught));
    } finally {
      setBusy(false);
    }
  }

  const changed = settings.updatedAt
    ? fill(t.lastChanged, {
        name: settings.updatedByName ?? '—',
        when: formatRiyadhDateTime(new Date(settings.updatedAt)),
      })
    : t.neverChanged;

  return (
    <form
      className="kz-panel kz-stack kz-sales-controls"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <p className="kz-help">
        {changed}
        {canEdit ? '' : ` ${t.readOnly}`}
      </p>
      <fieldset disabled={!canEdit || busy} className="kz-stack">
        <h2>{t.sectionDiscounts}</h2>
        <div className="kz-form-row">
          <Field label={t.cashierLimit} hint={t.cashierLimitHint}>
            <input
              inputMode="decimal"
              value={draft.cashierDiscountLimitPercent}
              onChange={(event) => set('cashierDiscountLimitPercent', event.target.value)}
              required
            />
          </Field>
          <Field label={t.maxDiscount} hint={t.maxDiscountHint}>
            <input
              inputMode="decimal"
              value={draft.maxDiscountPercent}
              onChange={(event) => set('maxDiscountPercent', event.target.value)}
              required
            />
          </Field>
        </div>
        <label className="kz-check">
          <input
            type="checkbox"
            checked={draft.voidAfterKotNeedsApproval}
            onChange={(event) => set('voidAfterKotNeedsApproval', event.target.checked)}
          />
          {t.voidApproval}
        </label>
        <label className="kz-check">
          <input
            type="checkbox"
            checked={draft.complimentaryNeedsApproval}
            onChange={(event) => set('complimentaryNeedsApproval', event.target.checked)}
          />
          {t.compApproval}
        </label>

        <h2>{t.sectionTax}</h2>
        <div className="kz-form-row">
          <Field label={t.vatRate}>
            <input
              inputMode="decimal"
              value={draft.vatRatePercent}
              onChange={(event) => set('vatRatePercent', event.target.value)}
              required
            />
          </Field>
          <Field label={t.roundOff}>
            <select
              value={draft.roundOffStep}
              onChange={(event) => set('roundOffStep', event.target.value as RoundOffStep)}
            >
              {ROUND_OFF_STEPS.map((step) => (
                <option key={step} value={step}>
                  {step === '0.00' ? t.noRoundOff : `${step} SAR`}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <label className="kz-check" title={t.pricesIncludeVatHint}>
          <input
            type="checkbox"
            checked={draft.pricesIncludeVat}
            onChange={(event) => set('pricesIncludeVat', event.target.checked)}
          />
          {t.pricesIncludeVat}
        </label>
        <p className="kz-help">{t.pricesIncludeVatHint}</p>

        <h2>{t.sectionReceipt}</h2>
        <div className="kz-form-row">
          <Field label={t.sellerName}>
            <input
              value={draft.sellerName}
              onChange={(event) => set('sellerName', event.target.value)}
              required
            />
          </Field>
          <Field label={t.sellerNameAr}>
            <input
              dir="rtl"
              value={draft.sellerNameAr}
              onChange={(event) => set('sellerNameAr', event.target.value)}
            />
          </Field>
        </div>
        <div className="kz-form-row">
          <Field label={t.vatNumber} hint={t.vatNumberHint}>
            <input
              inputMode="numeric"
              maxLength={15}
              value={draft.vatNumber}
              onChange={(event) => set('vatNumber', event.target.value)}
            />
          </Field>
          <Field label={t.receiptFooter}>
            <input
              maxLength={200}
              value={draft.receiptFooter}
              onChange={(event) => set('receiptFooter', event.target.value)}
            />
          </Field>
        </div>
      </fieldset>
      {error ? (
        <p className="kz-error" role="alert">
          {error}
        </p>
      ) : null}
      {notice ? <p role="status">{notice}</p> : null}
      {canEdit ? (
        <div>
          <button className="kz-button" type="submit" disabled={busy}>
            {busy ? t.saving : t.saveSettings}
          </button>
        </div>
      ) : null}
    </form>
  );
}
