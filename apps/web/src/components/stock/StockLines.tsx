'use client';

import { BASE_UNIT_LABELS } from '@knazawy/shared';
import type { BaseUnit } from '@knazawy/shared';

import { fill, useLabel } from '../../lib/i18n';

import { formatMoney } from './ListTools';

export interface StockLine {
  itemName: string;
  baseUnit: BaseUnit;
  quantityBase: string;
  cost: string;
}

export interface StockLinesCopy {
  item: string;
  quantity: string;
  cost: string;
  total: string;
  oneItem: string;
  itemCount: string;
}

/** Total FIFO cost of the lines, in SAR. */
export function linesCost(lines: readonly StockLine[]): number {
  return lines.reduce((sum, line) => sum + Number(line.cost), 0);
}

/** "4 items · 18,656.00 SAR": a one-line summary of a stock movement for a table cell. */
export function linesSummary(lines: readonly StockLine[], copy: StockLinesCopy): string {
  const count = lines.length === 1 ? copy.oneItem : fill(copy.itemCount, { count: lines.length });
  return `${count} · ${formatMoney(linesCost(lines))} SAR`;
}

/** Every line of an issue or transfer, with its cost from the oldest stock first, and a total. */
export function StockLinesTable({
  lines,
  copy,
}: {
  lines: readonly StockLine[];
  copy: StockLinesCopy;
}) {
  const label = useLabel();
  return (
    <div className="kz-table-wrap">
      <table className="kz-table">
        <thead>
          <tr>
            <th>{copy.item}</th>
            <th className="kz-num">{copy.quantity}</th>
            <th className="kz-num">{copy.cost}</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line, index) => (
            <tr key={`${line.itemName}-${index}`}>
              <td>
                <strong>{line.itemName}</strong>
              </td>
              <td className="kz-num">
                {line.quantityBase} {label(BASE_UNIT_LABELS[line.baseUnit])}
              </td>
              <td className="kz-num">{formatMoney(line.cost)} SAR</td>
            </tr>
          ))}
          <tr className="kz-list-total">
            <td>{copy.total}</td>
            <td></td>
            <td className="kz-num">{formatMoney(linesCost(lines))} SAR</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
