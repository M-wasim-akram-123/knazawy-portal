'use client';

import type { ReactNode } from 'react';
import { useMemo, useState } from 'react';

import './stock-lists.css';

/**
 * Search and one optional choice (such as a location) above a store or kitchen list, held in
 * memory. `text` says which fields the search box looks in; `choice` says which value the
 * select filters on. Used with usePage, so a long list is split into pages.
 */
export function useListSearch<T>(
  rows: readonly T[],
  text: (row: T) => string,
  choice?: (row: T) => string,
) {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState('ALL');

  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (choice && selected !== 'ALL' && choice(row) !== selected) return false;
      return !term || text(row).toLowerCase().includes(term);
    });
  }, [rows, search, selected, text, choice]);

  return {
    shown,
    search,
    selected,
    active: search !== '' || selected !== 'ALL',
    setSearch,
    setSelected,
    clear: () => {
      setSearch('');
      setSelected('ALL');
    },
  };
}

export interface ListSearchCopy {
  search: string;
  searchPlaceholder: string;
  clearFilters: string;
}

export function ListSearch({
  filters,
  copy,
  onChange,
  choiceLabel,
  choiceAll,
  choices,
  extra,
}: {
  filters: ReturnType<typeof useListSearch>;
  copy: ListSearchCopy;
  /** Called after any change, such as going back to the first page. */
  onChange: () => void;
  choiceLabel?: string;
  choiceAll?: string;
  /** [value, name] pairs; leave out to show the search box alone. */
  choices?: readonly (readonly [string, string])[];
  extra?: ReactNode;
}) {
  return (
    <div className="kz-filters kz-list-search">
      <label className="kz-field">
        <span className="kz-field-label">{copy.search}</span>
        <input
          type="search"
          value={filters.search}
          placeholder={copy.searchPlaceholder}
          onChange={(event) => {
            filters.setSearch(event.target.value);
            onChange();
          }}
        />
      </label>
      {choices && choiceLabel ? (
        <label className="kz-field">
          <span className="kz-field-label">{choiceLabel}</span>
          <select
            value={filters.selected}
            onChange={(event) => {
              filters.setSelected(event.target.value);
              onChange();
            }}
          >
            <option value="ALL">{choiceAll}</option>
            {choices.map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      {extra}
      {filters.active ? (
        <button
          type="button"
          className="kz-button-quiet kz-filters-clear"
          onClick={() => {
            filters.clear();
            onChange();
          }}
        >
          {copy.clearFilters}
        </button>
      ) : null}
    </div>
  );
}

/** Distinct [id, name] pairs from the rows, sorted by name, for a filter choice. */
export function choicesFrom<T>(
  rows: readonly T[],
  id: (row: T) => string,
  name: (row: T) => string,
): [string, string][] {
  const byId = new Map(rows.map((row) => [id(row), name(row)]));
  return [...byId.entries()].sort((left, right) => left[1].localeCompare(right[1]));
}

/** "18,656.00" — money with thousands separators and two decimals. */
export function formatMoney(value: number | string): string {
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(number)) return String(value);
  return number.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
