'use client';

import { salesSettingsCopy } from '@knazawy/i18n';
import { FormDialog } from '@knazawy/ui-shell';
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import { useCopy } from '../../lib/i18n';
import { Field } from '../master/Field';

export type Draft = Record<string, string | boolean>;

export interface SetupField {
  key: string;
  label: string;
  hint?: string;
  type: 'text' | 'number' | 'time' | 'money' | 'select' | 'checkbox';
  options?: Array<{ value: string; label: string }>;
  required?: boolean;
  /** Shown when adding only: a code or a recipe cannot change later. */
  createOnly?: boolean;
  dir?: 'rtl';
}

export interface SetupColumn<T> {
  label: string;
  cell: (row: T) => ReactNode;
}

/**
 * One set-up list on the Settings tab: a searchable table, an Add pop-up, a Change pop-up when a
 * row is clicked, and archive or restore. Nothing is deleted, so a past sale keeps its names.
 */
export function SetupList<T extends { id: string; active: boolean }>({
  rows,
  columns,
  fields,
  addLabel,
  editLabel,
  canEdit,
  hint,
  emptyText,
  toDraft,
  onCreate,
  onUpdate,
  searchText,
  explain,
}: {
  rows: readonly T[];
  columns: Array<SetupColumn<T>>;
  fields: SetupField[];
  addLabel: string;
  editLabel: string;
  canEdit: boolean;
  hint?: string;
  emptyText?: string;
  toDraft: (row: T | null) => Draft;
  onCreate: (draft: Draft) => Promise<void>;
  onUpdate: (row: T, change: Draft) => Promise<void>;
  searchText: (row: T) => string;
  explain: (caught: unknown) => string;
}) {
  const t = useCopy(salesSettingsCopy);
  const [draft, setDraft] = useState<Draft>(() => toDraft(null));
  const [editing, setEditing] = useState<T | null>(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const shown = useMemo(() => {
    const needle = search.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((row) => searchText(row).toLowerCase().includes(needle));
  }, [rows, search, searchText]);

  async function run(action: () => Promise<void>, close?: () => void): Promise<void> {
    setBusy(true);
    setError('');
    try {
      await action();
      close?.();
    } catch (caught: unknown) {
      setError(explain(caught));
    } finally {
      setBusy(false);
    }
  }

  function form(mode: 'add' | 'edit', close: () => void) {
    return (
      <form
        className="kz-form"
        onSubmit={(event) => {
          event.preventDefault();
          void run(
            () => (mode === 'add' || !editing ? onCreate(draft) : onUpdate(editing, draft)),
            close,
          );
        }}
      >
        {fields
          .filter((field) => mode === 'add' || !field.createOnly)
          .map((field) => (
            <FieldInput
              key={field.key}
              field={field}
              value={draft[field.key]}
              onChange={(value) => setDraft((current) => ({ ...current, [field.key]: value }))}
            />
          ))}
        {error ? (
          <p className="kz-error" role="alert">
            {error}
          </p>
        ) : null}
        <button className="kz-button" type="submit" disabled={busy}>
          {busy ? t.saving : mode === 'add' ? addLabel : t.save}
        </button>
      </form>
    );
  }

  return (
    <div className="kz-panel kz-stack">
      <div className="kz-form-row kz-sales-list-head">
        <Field label={t.search}>
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
        </Field>
        {canEdit ? (
          <FormDialog
            buttonLabel={addLabel}
            title={addLabel}
            description={hint}
            onOpen={() => {
              setError('');
              setDraft(toDraft(null));
            }}
          >
            {({ close }) => form('add', close)}
          </FormDialog>
        ) : null}
      </div>
      {hint ? <p className="kz-help">{hint}</p> : null}
      {error && !editing ? (
        <p className="kz-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="kz-table-wrap">
        <table className="kz-table">
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column.label}>{column.label}</th>
              ))}
              <th>{t.status}</th>
              {canEdit ? <th>{t.actions}</th> : null}
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => (
              <tr
                key={row.id}
                className={canEdit ? 'kz-row-link' : undefined}
                onClick={
                  canEdit
                    ? () => {
                        setError('');
                        setDraft(toDraft(row));
                        setEditing(row);
                      }
                    : undefined
                }
              >
                {columns.map((column) => (
                  <td key={column.label}>{column.cell(row)}</td>
                ))}
                <td>
                  <span className="kz-status" data-tone={row.active ? 'done' : 'draft'}>
                    {row.active ? t.active : t.archived}
                  </span>
                </td>
                {canEdit ? (
                  <td className="kz-row-actions">
                    <button
                      type="button"
                      className="kz-button-quiet"
                      disabled={busy}
                      onClick={(event) => {
                        event.stopPropagation();
                        void run(() => onUpdate(row, { active: !row.active }));
                      }}
                    >
                      {row.active ? t.archive : t.restore}
                    </button>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {shown.length === 0 ? <p className="kz-empty">{emptyText ?? t.none}</p> : null}

      <FormDialog
        buttonLabel={editLabel}
        title={editLabel}
        showTrigger={false}
        isOpen={editing !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
      >
        {({ close }) => form('edit', close)}
      </FormDialog>
    </div>
  );
}

function FieldInput({
  field,
  value,
  onChange,
}: {
  field: SetupField;
  value: string | boolean | undefined;
  onChange: (value: string | boolean) => void;
}) {
  if (field.type === 'checkbox') {
    return (
      <label className="kz-check">
        <input
          type="checkbox"
          checked={value === true}
          onChange={(event) => onChange(event.target.checked)}
        />
        {field.label}
      </label>
    );
  }
  const text = typeof value === 'string' ? value : '';
  return (
    <Field label={field.label} hint={field.hint}>
      {field.type === 'select' ? (
        <select
          value={text}
          onChange={(event) => onChange(event.target.value)}
          required={field.required}
        >
          {(field.options ?? []).map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ) : (
        <input
          dir={field.dir}
          type={field.type === 'number' ? 'number' : field.type === 'time' ? 'time' : 'text'}
          inputMode={field.type === 'money' ? 'decimal' : undefined}
          min={field.type === 'number' ? 1 : undefined}
          value={text}
          required={field.required}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </Field>
  );
}
