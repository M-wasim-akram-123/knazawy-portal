'use client';

import type { SessionUser } from '@knazawy/auth-client';
import { usersCopy } from '@knazawy/i18n';
import {
  AIRLINE_ROLES,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  ROLE_LABELS,
  STAFF_ROLES,
  canManageUsers,
  formatRiyadhDateTime,
  type AirlineRecord,
  type BranchRecord,
  type Role,
  type UserAccountRecord,
} from '@knazawy/shared';
import {
  ConfirmDialog,
  FormDialog,
  KaramLoader,
  Pagination,
  PasswordInput,
  StatusTabs,
  usePage,
} from '@knazawy/ui-shell';
import { useEffect, useMemo, useState } from 'react';

import { explainApiError } from '../../lib/explain';
import { fill, useChrome, useCommon, useCopy, useLabel } from '../../lib/i18n';
import { api, readSessionUser } from '../../lib/session';
import { Field } from '../master/Field';
import { DialogSection, PanelHead, userStatusPill } from '../master/SetupParts';

const STAFF = 'staff';

type UsersCopy = (typeof usersCopy)['en'];
type Tab = 'staff' | 'airline' | 'revoked' | 'all';

/** The shared length rule, with a message in the chosen language. */
function passwordProblem(password: string, t: UsersCopy): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return fill(t.passwordTooShort, { min: MIN_PASSWORD_LENGTH });
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return fill(t.passwordTooLong, { max: MAX_PASSWORD_LENGTH });
  }
  return null;
}

function inTab(row: UserAccountRecord, tab: Tab): boolean {
  if (tab === 'all') return true;
  if (tab === 'revoked') return row.status === 'DISABLED';
  if (row.status === 'DISABLED') return false;
  return tab === 'staff' ? row.staff : !row.staff;
}

interface Draft {
  name: string;
  email: string;
  organisationId: string;
  role: Role;
  branchId: string;
  password: string;
}

const blankDraft = (branchId = ''): Draft => ({
  name: '',
  email: '',
  organisationId: STAFF,
  role: 'STOREKEEPER',
  branchId,
  password: '',
});

/**
 * Every account in one place. Accounts are made here, not by sign-up, and there is no
 * "forgot password": an administrator sets a new one, which signs the person out everywhere.
 */
export function UsersScreen() {
  const t = useCopy(usersCopy);
  const common = useCommon();
  const chrome = useChrome();
  const label = useLabel();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [users, setUsers] = useState<UserAccountRecord[]>([]);
  const [airlines, setAirlines] = useState<AirlineRecord[]>([]);
  const [branches, setBranches] = useState<BranchRecord[]>([]);
  const [tab, setTab] = useState<Tab>('staff');
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<Draft>(blankDraft());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const session = readSessionUser();
    setUser(session);
    if (!session || !canManageUsers(session.role)) return;
    void Promise.all([api.listUsers(), api.listAirlines(), api.listOpenBranches()])
      .then(([nextUsers, nextAirlines, nextBranches]) => {
        setUsers(nextUsers);
        setAirlines(nextAirlines);
        setBranches(nextBranches);
        setDraft(blankDraft(nextBranches[0]?.id ?? ''));
      })
      .catch((caught: unknown) => setError(explainApiError(caught, setUser)));
  }, []);

  const counts = useMemo(
    () => ({
      staff: users.filter((row) => inTab(row, 'staff')).length,
      airline: users.filter((row) => inTab(row, 'airline')).length,
      revoked: users.filter((row) => inTab(row, 'revoked')).length,
      all: users.length,
    }),
    [users],
  );

  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    return users.filter((row) => {
      if (!inTab(row, tab)) return false;
      if (!term) return true;
      return `${row.name} ${row.email} ${row.organisationName}`.toLowerCase().includes(term);
    });
  }, [users, tab, search]);

  const page = usePage(shown, 15);

  if (!user) return <KaramLoader label={t.loading} fullPage />;
  if (!canManageUsers(user.role)) return <p>{t.notAllowed}</p>;

  const staffAccount = draft.organisationId === STAFF;
  const roleChoices: readonly Role[] = staffAccount ? STAFF_ROLES : AIRLINE_ROLES;
  const editing = users.find((row) => row.id === editingId) ?? null;

  function replace(record: UserAccountRecord) {
    setUsers((current) => current.map((row) => (row.id === record.id ? record : row)));
  }

  async function run(action: () => Promise<string>) {
    setBusy(true);
    setError('');
    setSaved('');
    try {
      setSaved(await action());
      return true;
    } catch (caught: unknown) {
      setError(explainApiError(caught, setUser));
      return false;
    } finally {
      setBusy(false);
    }
  }

  function openRow(row: UserAccountRecord) {
    setError('');
    setSaved('');
    setEditingId(row.id);
  }

  return (
    <section className="kz-stack kz-setup-scope">
      <div className="kz-page-head kz-page-action-head">
        <div>
          <h1>{common.menuUsers}</h1>
          <p>{t.intro}</p>
        </div>
        <FormDialog
          buttonLabel={t.addUser}
          title={t.addUser}
          onOpen={() => {
            setError('');
            setDraft(blankDraft(branches[0]?.id ?? ''));
          }}
        >
          {({ close }) => (
            <form
              className="kz-form"
              onSubmit={(event) => {
                event.preventDefault();
                const problem = passwordProblem(draft.password, t);
                if (problem) {
                  setError(problem);
                  return;
                }
                void run(async () => {
                  const created = await api.createUser({
                    name: draft.name.trim(),
                    email: draft.email.trim(),
                    role: draft.role,
                    organisationId: staffAccount ? undefined : draft.organisationId,
                    branchId: staffAccount && draft.branchId ? draft.branchId : undefined,
                    password: draft.password,
                  });
                  setUsers((current) => [...current, created]);
                  close();
                  return fill(t.canSignIn, { name: created.name });
                });
              }}
            >
              <Field label={t.name}>
                <input
                  value={draft.name}
                  onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                  required
                />
              </Field>
              <Field label={t.email} hint={t.emailHint}>
                <input
                  type="email"
                  value={draft.email}
                  onChange={(event) => setDraft({ ...draft, email: event.target.value })}
                  required
                />
              </Field>
              <Field label={t.accountFor}>
                <select
                  value={draft.organisationId}
                  onChange={(event) => {
                    const organisationId = event.target.value;
                    setDraft({
                      ...draft,
                      organisationId,
                      role: organisationId === STAFF ? 'STOREKEEPER' : 'AIRLINE_REQUESTER',
                    });
                  }}
                >
                  <option value={STAFF}>{t.karamStaff}</option>
                  {airlines.map((airline) => (
                    <option key={airline.id} value={airline.id}>
                      {airline.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t.role}>
                <select
                  value={draft.role}
                  onChange={(event) => setDraft({ ...draft, role: event.target.value as Role })}
                >
                  {roleChoices.map((role) => (
                    <option key={role} value={role}>
                      {label(ROLE_LABELS[role])}
                    </option>
                  ))}
                </select>
              </Field>
              {staffAccount ? (
                <Field label={t.branch} hint={t.branchHint}>
                  <select
                    value={draft.branchId}
                    onChange={(event) => setDraft({ ...draft, branchId: event.target.value })}
                  >
                    {branches.map((branch) => (
                      <option key={branch.id} value={branch.id}>
                        {branch.name}
                      </option>
                    ))}
                  </select>
                </Field>
              ) : null}
              <Field label={t.password} hint={t.passwordHint}>
                <PasswordInput
                  autoComplete="new-password"
                  minLength={MIN_PASSWORD_LENGTH}
                  value={draft.password}
                  onChange={(event) => setDraft({ ...draft, password: event.target.value })}
                  required
                  showLabel={chrome.showPassword}
                  hideLabel={chrome.hidePassword}
                />
              </Field>
              {error ? (
                <p className="kz-error" role="alert">
                  {error}
                </p>
              ) : null}
              <button className="kz-button" type="submit" disabled={busy}>
                {busy ? t.saving : t.addUser}
              </button>
            </form>
          )}
        </FormDialog>
      </div>

      <div className="kz-panel kz-stack">
        <PanelHead
          title={t.listTitle}
          search={search}
          searchLabel={t.search}
          placeholder={t.searchPlaceholder}
          onSearch={(value) => {
            setSearch(value);
            page.setPage(1);
          }}
        />
        <StatusTabs
          label={t.tabsLabel}
          active={tab}
          onChange={(key) => {
            setTab(key as Tab);
            page.setPage(1);
          }}
          tabs={[
            { key: 'staff', label: t.karamStaff, count: counts.staff },
            { key: 'airline', label: t.tabAirline, count: counts.airline },
            { key: 'revoked', label: t.tabRevoked, count: counts.revoked },
            { key: 'all', label: t.tabAll, count: counts.all },
          ]}
        />
        {saved && !editing ? <p role="status">{saved}</p> : null}
        {error && !editing ? (
          <p className="kz-error" role="alert">
            {error}
          </p>
        ) : null}
        {shown.length === 0 ? (
          <p className="kz-empty">{t.noMatch}</p>
        ) : (
          <div className="kz-table-wrap">
            <table className="kz-table">
              <thead>
                <tr>
                  <th>{t.name}</th>
                  <th>{t.account}</th>
                  <th>{t.role}</th>
                  <th>{t.status}</th>
                  <th>{t.lastSignIn}</th>
                  <th className="kz-row-action">{t.actions}</th>
                </tr>
              </thead>
              <tbody>
                {page.rows.map((row) => {
                  const pill = userStatusPill(row.status, t);
                  const branch =
                    row.branchName && row.branchName !== row.organisationName
                      ? row.branchName
                      : null;
                  return (
                    <tr key={row.id} className="kz-row-clickable" onClick={() => openRow(row)}>
                      <td>
                        <span className="kz-cell-main">{row.name}</span>
                        <span className="kz-cell-sub">{row.email}</span>
                      </td>
                      <td>
                        {row.organisationName}
                        {branch ? <span className="kz-cell-sub">{branch}</span> : null}
                      </td>
                      <td>{label(ROLE_LABELS[row.role])}</td>
                      <td>
                        <span className="kz-status" data-tone={pill.tone}>
                          {pill.text}
                        </span>
                      </td>
                      <td>
                        {row.lastLoginAt
                          ? formatRiyadhDateTime(new Date(row.lastLoginAt))
                          : t.never}
                      </td>
                      <td className="kz-row-action">
                        <button
                          type="button"
                          className="kz-button-quiet"
                          onClick={(event) => {
                            event.stopPropagation();
                            openRow(row);
                          }}
                        >
                          {t.edit}
                        </button>
                      </td>
                    </tr>
                  );
                })}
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
      </div>

      {editing ? (
        <EditUserDialog
          key={editing.id}
          account={editing}
          self={editing.id === user.id}
          branches={branches}
          busy={busy}
          error={error}
          saved={saved}
          onClose={() => {
            setEditingId(null);
            setError('');
          }}
          onSave={(changes) =>
            void run(async () => {
              const updated = await api.updateUser(editing.id, changes);
              replace(updated);
              return fill(t.updated, { name: updated.name });
            })
          }
          onPassword={(password) => {
            const problem = passwordProblem(password, t);
            if (problem) {
              setError(problem);
              return Promise.resolve(false);
            }
            return run(async () => {
              replace(await api.setUserPassword(editing.id, password));
              return fill(t.passwordChanged, { name: editing.name });
            });
          }}
          onRevoke={() =>
            run(async () => {
              replace(await api.revokeUser(editing.id));
              return fill(t.revoked, { name: editing.name });
            })
          }
          onRestore={() =>
            run(async () => {
              replace(await api.restoreUser(editing.id));
              return fill(t.restored, { name: editing.name });
            })
          }
          onDelete={() =>
            void run(async () => {
              await api.deleteUser(editing.id);
              setUsers((current) => current.filter((item) => item.id !== editing.id));
              setEditingId(null);
              return fill(t.deleted, { name: editing.name });
            })
          }
        />
      ) : null}
    </section>
  );
}

function EditUserDialog({
  account,
  self,
  branches,
  busy,
  error,
  saved,
  onClose,
  onSave,
  onPassword,
  onRevoke,
  onRestore,
  onDelete,
}: {
  account: UserAccountRecord;
  self: boolean;
  branches: BranchRecord[];
  busy: boolean;
  error: string;
  saved: string;
  onClose: () => void;
  onSave: (changes: { name: string; email: string; role: Role; branchId?: string }) => void;
  onPassword: (password: string) => Promise<boolean>;
  onRevoke: () => Promise<boolean>;
  onRestore: () => Promise<boolean>;
  onDelete: () => void;
}) {
  const t = useCopy(usersCopy);
  const chrome = useChrome();
  const label = useLabel();
  const [name, setName] = useState(account.name);
  const [email, setEmail] = useState(account.email);
  const [role, setRole] = useState<Role>(account.role);
  const [branchId, setBranchId] = useState(account.branchId ?? branches[0]?.id ?? '');
  const [password, setPassword] = useState('');
  const [asking, setAsking] = useState<'revoke' | 'delete' | null>(null);
  const choices: readonly Role[] = account.staff ? STAFF_ROLES : AIRLINE_ROLES;
  const pill = userStatusPill(account.status, t);
  const active = account.status !== 'DISABLED';

  return (
    <FormDialog
      buttonLabel={t.edit}
      title={fill(t.editTitle, { name: account.name })}
      description={account.organisationName}
      showTrigger={false}
      isOpen
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {() => (
        <div className="kz-stack">
          <form
            className="kz-form"
            onSubmit={(event) => {
              event.preventDefault();
              onSave({
                name: name.trim(),
                email: email.trim(),
                role,
                branchId: account.staff && branchId ? branchId : undefined,
              });
            }}
          >
            <Field label={t.name}>
              <input value={name} onChange={(event) => setName(event.target.value)} required />
            </Field>
            <Field label={t.email}>
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </Field>
            <Field label={t.role}>
              <select value={role} onChange={(event) => setRole(event.target.value as Role)}>
                {choices.map((option) => (
                  <option key={option} value={option}>
                    {label(ROLE_LABELS[option])}
                  </option>
                ))}
              </select>
            </Field>
            {account.staff ? (
              <Field label={t.branch}>
                <select value={branchId} onChange={(event) => setBranchId(event.target.value)}>
                  {branches.map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.name}
                    </option>
                  ))}
                </select>
              </Field>
            ) : null}
            <div className="kz-setup-form-actions">
              <button className="kz-button" type="submit" disabled={busy}>
                {busy ? t.saving : t.save}
              </button>
            </div>
          </form>

          {error ? (
            <p className="kz-error" role="alert">
              {error}
            </p>
          ) : null}
          {saved && !error ? <p role="status">{saved}</p> : null}

          <DialogSection title={t.password} note={t.newPasswordDescription}>
            <form
              className="kz-setup-inline"
              onSubmit={(event) => {
                event.preventDefault();
                void onPassword(password).then((done) => {
                  if (done) setPassword('');
                });
              }}
            >
              <Field label={t.newPassword} hint={t.newPasswordHint}>
                <PasswordInput
                  autoComplete="new-password"
                  minLength={MIN_PASSWORD_LENGTH}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                  showLabel={chrome.showPassword}
                  hideLabel={chrome.hidePassword}
                />
              </Field>
              <button className="kz-button kz-button-outline" type="submit" disabled={busy}>
                {t.setPassword}
              </button>
            </form>
          </DialogSection>

          <DialogSection
            title={t.accessTitle}
            note={self ? t.selfNote : active ? t.accessActiveNote : t.accessRevokedNote}
          >
            <div className="kz-setup-section-actions">
              <span className="kz-status" data-tone={pill.tone}>
                {pill.text}
              </span>
              {active ? (
                <button
                  type="button"
                  className="kz-button kz-button-outline"
                  disabled={busy || self}
                  onClick={() => setAsking('revoke')}
                >
                  {t.revoke}
                </button>
              ) : (
                <button
                  type="button"
                  className="kz-button kz-button-outline"
                  disabled={busy}
                  onClick={() => void onRestore()}
                >
                  {t.restore}
                </button>
              )}
            </div>
          </DialogSection>

          <DialogSection title={t.deleteTitle} note={t.deleteNote} tone="danger">
            <div className="kz-setup-section-actions">
              <button
                type="button"
                className="kz-button kz-button-danger"
                disabled={busy || self}
                onClick={() => setAsking('delete')}
              >
                {t.deleteTitle}
              </button>
            </div>
          </DialogSection>

          <ConfirmDialog
            open={asking === 'revoke'}
            title={t.confirmRevokeTitle}
            confirmLabel={t.revoke}
            cancelLabel={t.goBack}
            tone="danger"
            busy={busy}
            onCancel={() => setAsking(null)}
            onConfirm={() => {
              setAsking(null);
              void onRevoke();
            }}
          >
            <p>{fill(t.confirmRevoke, { name: account.name })}</p>
          </ConfirmDialog>
          <ConfirmDialog
            open={asking === 'delete'}
            title={t.confirmDeleteTitle}
            confirmLabel={t.delete}
            cancelLabel={t.goBack}
            tone="danger"
            busy={busy}
            onCancel={() => setAsking(null)}
            onConfirm={() => {
              setAsking(null);
              onDelete();
            }}
          >
            <p>{fill(t.confirmDelete, { name: account.name })}</p>
          </ConfirmDialog>
        </div>
      )}
    </FormDialog>
  );
}
