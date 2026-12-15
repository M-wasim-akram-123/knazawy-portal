'use client';

import { searchPosMenu, type PosMenuItemRecord } from '@knazawy/shared';
import { useMemo, useState, type RefObject } from 'react';

import { fill } from '../../lib/i18n';

import type { TillCopy } from './TillScreen';

/** "2*kb1" means two of KB1. */
function parseQuery(raw: string): { quantity: number; text: string } {
  const match = /^\s*(\d{1,3})\s*\*\s*(.*)$/.exec(raw);
  if (!match) return { quantity: 1, text: raw };
  const quantity = Math.min(Math.max(Number(match[1]), 1), 999);
  return { quantity, text: match[2] ?? '' };
}

/** The menu: category tabs, a search box that takes names and codes, and a grid of dishes. */
export function TillMenu({
  t,
  menu,
  searchRef,
  hasCheck,
  inBill,
  onAdd,
}: {
  t: TillCopy;
  menu: PosMenuItemRecord[];
  searchRef: RefObject<HTMLInputElement>;
  hasCheck: boolean;
  /** How many of each dish (by menu item id) the open bill already holds. */
  inBill: Record<string, number>;
  onAdd: (item: PosMenuItemRecord, quantity: number) => void;
}) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');

  const categories = useMemo(() => {
    const seen: string[] = [];
    for (const item of menu) if (!seen.includes(item.category)) seen.push(item.category);
    return seen;
  }, [menu]);

  const { quantity, text } = parseQuery(query);
  const searching = text.trim().length > 0;
  const shown = searching
    ? searchPosMenu(menu, text)
    : menu.filter((item) => !category || item.category === category);
  const top = searching ? shown[0] : undefined;

  function add(item: PosMenuItemRecord, count = 1) {
    onAdd(item, count);
  }

  return (
    <section className="kz-till-col kz-till-menu" aria-label={t.menu}>
      <div className="kz-till-search">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="11" cy="11" r="6.5" />
          <path d="m16 16 4.5 4.5" />
        </svg>
        <input
          ref={searchRef}
          type="search"
          value={query}
          placeholder={t.search}
          aria-label={t.search}
          aria-describedby="kz-till-search-hint"
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              if (top) {
                add(top, quantity);
                setQuery('');
              }
            } else if (event.key === 'Escape' && query) {
              event.preventDefault();
              setQuery('');
            }
          }}
        />
        <kbd>F2</kbd>
      </div>
      <p id="kz-till-search-hint" className="kz-till-hint">
        {hasCheck ? t.searchHint : t.pickTableFirst}
      </p>

      {!searching ? (
        <div className="kz-till-cats" role="tablist" aria-label={t.menu}>
          {['', ...categories].map((name) => (
            <button
              key={name || 'all'}
              type="button"
              role="tab"
              aria-selected={category === name}
              onClick={() => setCategory(name)}
            >
              {name || t.allCategories}
              <span className="kz-till-cat-count">
                {name ? menu.filter((item) => item.category === name).length : menu.length}
              </span>
            </button>
          ))}
        </div>
      ) : null}

      <div className="kz-till-scroll">
        {menu.length === 0 ? <p className="kz-till-muted">{t.noMenu}</p> : null}
        {searching && shown.length === 0 ? (
          <p className="kz-till-muted">{fill(t.noMatch, { query: text.trim() })}</p>
        ) : null}
        <div className="kz-till-items">
          {shown.map((item) => (
            <button
              key={item.id}
              type="button"
              className="kz-till-item"
              data-top={item.id === top?.id ? 'true' : undefined}
              data-category={dishTone(item.name)}
              aria-disabled={!hasCheck}
              onClick={() => add(item, item.id === top?.id ? quantity : 1)}
            >
              <span className="kz-till-item-art" aria-hidden="true">
                <DishIcon snack={/snack/i.test(item.category)} />
              </span>
              {inBill[item.id] ? (
                <span className="kz-till-item-count">{fill(t.inBill, { n: inBill[item.id] })}</span>
              ) : null}
              <span className="kz-till-item-body">
                <span className="kz-till-item-name">{item.name}</span>
                {item.nameAr ? (
                  <span className="kz-till-item-ar" dir="rtl" lang="ar">
                    {item.nameAr}
                  </span>
                ) : null}
                <span className="kz-till-item-foot">
                  <span className="kz-till-item-code">{item.code}</span>
                  <span className="kz-till-item-price">
                    <small>SAR</small> {item.price}
                  </span>
                </span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}

/** A covered plate for meals, a cup for snacks. */
function DishIcon({ snack }: { snack: boolean }) {
  return snack ? (
    <svg viewBox="0 0 24 24">
      <path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z" />
      <path d="M16 10h1.5a2.5 2.5 0 0 1 0 5H16" />
      <path d="M9 3v3M12 3v3" />
    </svg>
  ) : (
    <svg viewBox="0 0 24 24">
      <path d="M3 17h18" />
      <path d="M5 17a7 7 0 0 1 14 0" />
      <path d="M12 8V6" />
      <path d="M10.5 6h3" />
    </svg>
  );
}

/** One of four warm tile colours, fixed per dish, so the menu reads as a varied spread. */
function dishTone(name: string): string {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) % 997;
  return String(hash % 4);
}
