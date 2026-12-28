'use client';

import type { ReceiptInput } from '@knazawy/api-client';
import type { purchasesCopy } from '@knazawy/i18n';
import {
  BASE_UNIT_LABELS,
  todayInRiyadh,
  type LocationRecord,
  type PurchaseRecord,
} from '@knazawy/shared';
import { useState } from 'react';

import { fill, useLabel } from '../../lib/i18n';
import { Field } from '../master/Field';

interface LineDraft {
  accepted: string;
  rejected: string;
  reason: string;
  batch: string;
  expires: string;
}

/** Goods arriving against an order: what was accepted, what was turned away, batch and expiry. */
export function ReceiveGoodsForm({
  purchase,
  locations,
  t,
  onReceive,
  onError,
}: {
  purchase: PurchaseRecord;
  locations: LocationRecord[];
  t: (typeof purchasesCopy)['en'];
  onReceive: (input: ReceiptInput) => void;
  onError: (message: string) => void;
}) {
  const label = useLabel();
  const open = purchase.lines.filter(
    (line) => Number(line.quantity) > Number(line.receivedQuantity),
  );
  const [locationId, setLocationId] = useState(locations[0]?.id ?? '');
  const [receivedOn, setReceivedOn] = useState(todayInRiyadh());
  const [checkedBy, setCheckedBy] = useState('');
  const [drafts, setDrafts] = useState<Record<string, LineDraft>>(() =>
    Object.fromEntries(
      open.map((line) => [
        line.id,
        {
          accepted: String(
            Number((Number(line.quantity) - Number(line.receivedQuantity)).toFixed(3)),
          ),
          rejected: '',
          reason: '',
          batch: '',
          expires: '',
        },
      ]),
    ),
  );

  function change(id: string, patch: Partial<LineDraft>): void {
    setDrafts((current) => {
      const line = current[id];
      return line ? { ...current, [id]: { ...line, ...patch } } : current;
    });
  }

  return (
    <form
      className="kz-panel kz-stack"
      onSubmit={(event) => {
        event.preventDefault();
        const lines = open.flatMap((line) => {
          const draft = drafts[line.id];
          if (!draft || (!(Number(draft.accepted) > 0) && !(Number(draft.rejected) > 0))) return [];
          return [
            {
              purchaseLineId: line.id,
              quantity: draft.accepted.trim() || '0',
              ...(draft.rejected.trim() ? { rejectedQuantity: draft.rejected } : {}),
              ...(draft.reason.trim() ? { rejectReason: draft.reason } : {}),
              ...(draft.batch.trim() ? { batchNumber: draft.batch } : {}),
              ...(draft.expires ? { expiresOn: draft.expires } : {}),
            },
          ];
        });
        if (lines.length === 0) {
          onError(t.enterQuantity);
          return;
        }
        onReceive({
          purchaseId: purchase.id,
          locationId,
          receivedOn,
          ...(checkedBy.trim() ? { checkedByName: checkedBy } : {}),
          lines,
        });
      }}
    >
      <h2>{t.goodsReceived}</h2>
      <div className="kz-form">
        <Field label={t.location}>
          <select
            value={locationId}
            onChange={(event) => setLocationId(event.target.value)}
            required
          >
            {locations.map((location) => (
              <option key={location.id} value={location.id}>
                {location.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t.receivedOn}>
          <input
            type="date"
            value={receivedOn}
            onChange={(event) => setReceivedOn(event.target.value)}
            required
          />
        </Field>
        <Field label={t.checkedBy} hint={t.checkedByHint}>
          <input
            value={checkedBy}
            maxLength={120}
            onChange={(event) => setCheckedBy(event.target.value)}
          />
        </Field>
      </div>
      <div className="kz-table-wrap">
        <table className="kz-table">
          <thead>
            <tr>
              <th>{t.item}</th>
              <th>{t.accepted}</th>
              <th>{t.rejected}</th>
              <th>{t.rejectReason}</th>
              <th>{t.batchNumber}</th>
              <th>{t.expiresOn}</th>
            </tr>
          </thead>
          <tbody>
            {open.map((line) => {
              const draft = drafts[line.id];
              if (!draft) return null;
              return (
                <tr key={line.id}>
                  <td>
                    <strong>{line.itemName}</strong>
                    <div className="kz-help">
                      {fill(t.lineReceivedHint, {
                        purchaseUnit: line.purchaseUnit,
                        unit: label(BASE_UNIT_LABELS[line.baseUnit]),
                      })}
                    </div>
                  </td>
                  <td>
                    <input
                      inputMode="decimal"
                      aria-label={`${line.itemName} · ${t.accepted}`}
                      value={draft.accepted}
                      onChange={(event) => change(line.id, { accepted: event.target.value })}
                    />
                  </td>
                  <td>
                    <input
                      inputMode="decimal"
                      aria-label={`${line.itemName} · ${t.rejected}`}
                      value={draft.rejected}
                      onChange={(event) => change(line.id, { rejected: event.target.value })}
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`${line.itemName} · ${t.rejectReason}`}
                      value={draft.reason}
                      maxLength={200}
                      required={Number(draft.rejected) > 0}
                      onChange={(event) => change(line.id, { reason: event.target.value })}
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`${line.itemName} · ${t.batchNumber}`}
                      value={draft.batch}
                      maxLength={60}
                      onChange={(event) => change(line.id, { batch: event.target.value })}
                    />
                  </td>
                  <td>
                    <input
                      type="date"
                      aria-label={`${line.itemName} · ${t.expiresOn}`}
                      value={draft.expires}
                      onChange={(event) => change(line.id, { expires: event.target.value })}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="kz-help">{t.rejectedNote}</p>
      <div>
        <button className="kz-button" type="submit">
          {t.receiveGoods}
        </button>
      </div>
    </form>
  );
}
