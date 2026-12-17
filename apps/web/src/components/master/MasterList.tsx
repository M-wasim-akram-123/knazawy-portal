'use client';

import { ConfirmDialog, FormDialog, Pagination, StatusTabs, usePage } from '@knazawy/ui-shell';
import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';

import { fill, useCommon } from '../../lib/i18n';

import { DialogSection, PanelHead } from './SetupParts';

/** The words every master list needs. Each screen's copy file carries them. */
export interface MasterListCopy {
  listTitle: string;
  search: string;
  searchPlaceholder: string;
  tabsLabel: string;
  tabActive: string;
  tabArchived: string;
  status: string;
  statusActive: string;
  statusArchived: string;
  action: string;
  edit: string;
  editTitle: string;
  archiveTitle: string;
  archiveNote: string;
  archiveButton: string;
  restoreTitle: string;
  restoreNote: string;
  restoreButton: string;
  confirmArchiveTitle: string;
  confirmArchive: string;
  goBack: string;
  noMatch: string;
  noArchived: string;
  archivedDone: string;
  restoredDone: string;
}

export interface MasterColumn<T> {
  label: string;
  cell: (row: T) => ReactNode;
}

/**
 * A setup list of records that are archived, never deleted: search, Active and Archived tabs,
 * fifteen rows a page, and an edit pop-up that also holds Archive (with a yes/no prompt) or
 * Restore. The screen supplies the columns and the edit form.
 */
export function MasterList<T extends { id: string; active: boolean }>({
  rows,
  columns,
  copy,
  emptyText,
  searchText,
  rowName,
  canEdit,
  canArchive,
  renderEdit,
  onArchive,
  onRestore,
}: {
  rows: readonly T[];
  columns: readonly MasterColumn<T>[];
  copy: MasterListCopy;
  emptyText: string;
  searchText: (row: T) => string;
  rowName: (row: T) => string;
  canEdit: boolean;
  canArchive: boolean;
  /** The edit form. Call `done` with a message once the change is saved. */
  renderEdit: (row: T, done: (message: string) => void) => ReactNode;
  onArchive: (row: T) => Promise<void>;
  onRestore: (row: T) => Promise<void>;
}) {
  const common = useCommon();
  const [tab, setTab] = useState<'active' | 'archived'>('active');
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const counts = useMemo(
    () => ({
      active: rows.filter((row) => row.active).length,
      archived: rows.filter((row) => !row.active).length,
    }),
    [rows],
  );

  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (row.active !== (tab === 'active')) return false;
      return !term || searchText(row).toLowerCase().includes(term);
    });
  }, [rows, tab, search, searchText]);

  const page = usePage(shown, 15);
  const editing = rows.find((row) => row.id === editingId) ?? null;
  const opens = canEdit || canArchive;

  function open(row: T) {
    setError('');
    setMessage('');
    setEditingId(row.id);
  }

  async function change(row: T, archive: boolean) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (archive) await onArchive(row);
      else await onRestore(row);
      setEditingId(null);
      setMessage(fill(archive ? copy.archivedDone : copy.restoredDone, { name: rowName(row) }));
    } catch (caught: unknown) {
      setError(caught instanceof Error ? caught.message : String(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="kz-panel kz-stack">
      <PanelHead
        title={copy.listTitle}
        search={search}
        searchLabel={copy.search}
        placeholder={copy.searchPlaceholder}
        onSearch={(value) => {
          setSearch(value);
          page.setPage(1);
        }}
      />
      <StatusTabs
        label={copy.tabsLabel}
        active={tab}
        onChange={(key) => {
          setTab(key as 'active' | 'archived');
          page.setPage(1);
        }}
        tabs={[
          { key: 'active', label: copy.tabActive, count: counts.active },
          { key: 'archived', label: copy.tabArchived, count: counts.archived },
        ]}
      />
      {message && !editing ? <p role="status">{message}</p> : null}
      {error && !editing ? (
        <p className="kz-error" role="alert">
          {error}
        </p>
      ) : null}
      {shown.length === 0 ? (
        <p className="kz-empty">
          {search.trim() ? copy.noMatch : tab === 'active' ? emptyText : copy.noArchived}
        </p>
      ) : (
        <div className="kz-table-wrap">
          <table className="kz-table">
            <thead>
              <tr>
                {columns.map((column) => (
                  <th key={column.label}>{column.label}</th>
                ))}
                <th>{copy.status}</th>
                {opens ? <th className="kz-row-action">{copy.action}</th> : null}
              </tr>
            </thead>
            <tbody>
              {page.rows.map((row) => (
                <tr
                  key={row.id}
                  className={opens ? 'kz-row-clickable' : undefined}
                  onClick={opens ? () => open(row) : undefined}
                >
                  {columns.map((column) => (
                    <td key={column.label}>{column.cell(row)}</td>
                  ))}
                  <td>
                    <span className="kz-status" data-tone={row.active ? 'done' : 'draft'}>
                      {row.active ? copy.statusActive : copy.statusArchived}
                    </span>
                  </td>
                  {opens ? (
                    <td className="kz-row-action">
                      <button
                        type="button"
                        className="kz-button-quiet"
                        onClick={(event) => {
                          event.stopPropagation();
                          open(row);
                        }}
                      >
                        {copy.edit}
                      </button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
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

      <FormDialog
        buttonLabel={copy.edit}
        title={editing ? fill(copy.editTitle, { name: rowName(editing) }) : copy.edit}
        showTrigger={false}
        isOpen={editing !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen) {
            setEditingId(null);
            setError('');
          }
        }}
      >
        {() =>
          editing ? (
            <div className="kz-stack">
              {canEdit
                ? renderEdit(editing, (done) => {
                    setEditingId(null);
                    setMessage(done);
                  })
                : null}
              {error ? (
                <p className="kz-error" role="alert">
                  {error}
                </p>
              ) : null}
              {canArchive && editing.active ? (
                <DialogSection title={copy.archiveTitle} note={copy.archiveNote} tone="danger">
                  <div className="kz-setup-section-actions">
                    <button
                      type="button"
                      className="kz-button kz-button-danger"
                      disabled={busy}
                      onClick={() => setAsking(true)}
                    >
                      {copy.archiveButton}
                    </button>
                  </div>
                </DialogSection>
              ) : null}
              {canArchive && !editing.active ? (
                <DialogSection title={copy.restoreTitle} note={copy.restoreNote}>
                  <div className="kz-setup-section-actions">
                    <button
                      type="button"
                      className="kz-button kz-button-outline"
                      disabled={busy}
                      onClick={() => void change(editing, false)}
                    >
                      {copy.restoreButton}
                    </button>
                  </div>
                </DialogSection>
              ) : null}
              <ConfirmDialog
                open={asking}
                title={copy.confirmArchiveTitle}
                confirmLabel={copy.archiveButton}
                cancelLabel={copy.goBack}
                tone="danger"
                busy={busy}
                onCancel={() => setAsking(false)}
                onConfirm={() => {
                  setAsking(false);
                  void change(editing, true);
                }}
              >
                <p>{fill(copy.confirmArchive, { name: rowName(editing) })}</p>
              </ConfirmDialog>
            </div>
          ) : null
        }
      </FormDialog>
    </div>
  );
}
