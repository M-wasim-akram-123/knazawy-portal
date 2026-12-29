'use client';

import type { PurchaseChange } from '@knazawy/api-client';
import type { purchasesCopy } from '@knazawy/i18n';
import { ORDER_METHODS, type OrderMethod, type PurchaseRecord } from '@knazawy/shared';
import { useState } from 'react';

import { Field } from '../master/Field';

/** The parts of a request that can change before it is sent. */
export function PurchaseDraftForm({
  purchase,
  t,
  onSave,
}: {
  purchase: PurchaseRecord;
  t: (typeof purchasesCopy)['en'];
  onSave: (change: PurchaseChange) => void;
}) {
  const [orderedOn, setOrderedOn] = useState(purchase.orderedOn);
  const [orderMethod, setOrderMethod] = useState<OrderMethod>(purchase.orderMethod);
  const [department, setDepartment] = useState(purchase.department ?? '');
  const [discount, setDiscount] = useState(purchase.totals.discount);
  const [vatPercent, setVatPercent] = useState(purchase.vatPercent);

  return (
    <form
      className="kz-panel kz-form"
      onSubmit={(event) => {
        event.preventDefault();
        onSave({ orderedOn, orderMethod, department, discount, vatPercent });
      }}
    >
      <h2>{t.orderDetails}</h2>
      <p className="kz-help">{t.changeNote}</p>
      <Field label={t.orderDate}>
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
      <button className="kz-button" type="submit">
        {t.saveChanges}
      </button>
    </form>
  );
}
