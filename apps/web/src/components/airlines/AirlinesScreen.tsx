'use client';

import type { SessionUser } from '@knazawy/auth-client';
import { airlinesCopy } from '@knazawy/i18n';
import { AIRLINE_ROLE_LABELS, AIRLINE_ROLES, MIN_PASSWORD_LENGTH, can } from '@knazawy/shared';
import type { AirlineRecord, AirlineRole, AirlineUserRecord } from '@knazawy/shared';
import {
  ConfirmDialog,
  FormDialog,
  KaramLoader,
  Pagination,
  PasswordInput,
  usePage,
} from '@knazawy/ui-shell';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';

import { explainApiError } from '../../lib/explain';
import { fill, useChrome, useCommon, useCopy, useLabel } from '../../lib/i18n';
import { api, readSessionUser } from '../../lib/session';
import { Field } from '../master/Field';
import { DialogSection, PanelHead, orDash, userStatusPill } from '../master/SetupParts';

type AirlinesCopy = (typeof airlinesCopy)['en'];

/** Whether anyone at the airline can sign in on the portal. */
function airlinePill(airline: AirlineRecord, t: AirlinesCopy): { tone: string; text: string } {
  if (airline.users.length === 0) return { tone: 'draft', text: t.noUsersYet };
  if (airline.users.some((member) => member.status === 'ACTIVE')) {
    return { tone: 'done', text: t.canSignInPill };
  }
  return { tone: 'problem', text: t.noActiveUsers };
}

export function AirlinesScreen() {
  const t = useCopy(airlinesCopy);
  const common = useCommon();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [airlines, setAirlines] = useState<AirlineRecord[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [taxNumber, setTaxNumber] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [saving, setSaving] = useState(false);
  const [ready, setReady] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);

  useEffect(() => {
    const session = readSessionUser();
    setUser(session);
    setReady(true);
    if (!session || !can(session.role, 'users', 'R')) return;
    void api
      .listAirlines()
      .then(setAirlines)
      .catch((caught: unknown) => setError(explainApiError(caught, setUser)));
  }, []);

  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return airlines;
    return airlines.filter((airline) =>
      `${airline.code} ${airline.name}`.toLowerCase().includes(term),
    );
  }, [airlines, search]);

  const page = usePage(shown, 15);

  if (!ready) return <KaramLoader label={t.loading} fullPage />;
  if (!user) {
    const [beforeLink, afterLink] = t.signInToSee.split('{signIn}');
    return (
      <p>
        {beforeLink}
        <Link href="/login">{common.signIn}</Link>
        {afterLink}
      </p>
    );
  }
  if (!can(user.role, 'users', 'R')) {
    return <p>{t.notAllowed}</p>;
  }

  const opened = airlines.find((airline) => airline.id === openId) ?? null;
  const canWrite = can(user.role, 'users', 'C');
  const canUpdate = can(user.role, 'users', 'U');

  function replaceAirline(airline: AirlineRecord): void {
    setAirlines((current) => current.map((row) => (row.id === airline.id ? airline : row)));
  }

  function open(airline: AirlineRecord): void {
    setError('');
    setSaved('');
    setOpenId(airline.id);
  }

  return (
    <section className="kz-stack kz-setup-scope">
      <div className="kz-page-head kz-page-action-head">
        <div>
          <h1>{common.menuAirlines}</h1>
          <p>{t.intro}</p>
        </div>
        {canWrite ? (
          <FormDialog
            buttonLabel={t.newAirline}
            title={t.newAirline}
            onOpenChange={setDialogOpen}
            onOpen={() => setError('')}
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
                    .createAirline({
                      code: code.trim(),
                      name: name.trim(),
                      taxNumber: taxNumber.trim() || undefined,
                    })
                    .then((airline) => {
                      setAirlines((current) =>
                        [...current, airline].sort((left, right) =>
                          left.name.localeCompare(right.name),
                        ),
                      );
                      setCode('');
                      setName('');
                      setTaxNumber('');
                      setSaved(fill(t.opened, { name: airline.name }));
                      close();
                    })
                    .catch((caught: unknown) => setError(explainApiError(caught, setUser)))
                    .finally(() => setSaving(false));
                }}
              >
                <Field label={t.code} hint={t.codeHint}>
                  <input value={code} onChange={(event) => setCode(event.target.value)} required />
                </Field>
                <Field label={t.name}>
                  <input value={name} onChange={(event) => setName(event.target.value)} required />
                </Field>
                <Field label={t.taxNumber}>
                  <input
                    value={taxNumber}
                    onChange={(event) => setTaxNumber(event.target.value)}
                    placeholder={t.optional}
                  />
                </Field>
                {error ? (
                  <p className="kz-error" role="alert">
                    {error}
                  </p>
                ) : null}
                <button className="kz-button" type="submit" disabled={saving}>
                  {saving ? t.saving : t.openAirline}
                </button>
              </form>
            )}
          </FormDialog>
        ) : null}
      </div>

      <div className="kz-panel kz-stack">
        <PanelHead
          title={t.accounts}
          search={search}
          searchLabel={t.search}
          placeholder={t.searchPlaceholder}
          onSearch={(value) => {
            setSearch(value);
            page.setPage(1);
          }}
        />
        {error && !dialogOpen && !opened ? (
          <p className="kz-error" role="alert">
            {error}
          </p>
        ) : null}
        {saved && !opened ? <p role="status">{saved}</p> : null}
        {airlines.length === 0 ? (
          <p className="kz-empty">{t.noAirlines}</p>
        ) : shown.length === 0 ? (
          <p className="kz-empty">{t.noMatch}</p>
        ) : (
          <div className="kz-table-wrap">
            <table className="kz-table">
              <thead>
                <tr>
                  <th>{t.code}</th>
                  <th>{t.name}</th>
                  <th>{t.taxNumber}</th>
                  <th>{t.users}</th>
                  <th>{t.status}</th>
                  <th className="kz-row-action">{t.action}</th>
                </tr>
              </thead>
              <tbody>
                {page.rows.map((airline) => {
                  const pill = airlinePill(airline, t);
                  const active = airline.users.filter((member) => member.status === 'ACTIVE');
                  return (
                    <tr key={airline.id} className="kz-row-clickable" onClick={() => open(airline)}>
                      <td>
                        <strong>{airline.code}</strong>
                      </td>
                      <td>{airline.name}</td>
                      <td>{orDash(airline.taxNumber)}</td>
                      <td>
                        {fill(t.usersCount, {
                          active: active.length,
                          total: airline.users.length,
                        })}
                      </td>
                      <td>
                        <span className="kz-status" data-tone={pill.tone}>
                          {pill.text}
                        </span>
                      </td>
                      <td className="kz-row-action">
                        <button
                          type="button"
                          className="kz-button-quiet"
                          onClick={(event) => {
                            event.stopPropagation();
                            open(airline);
                          }}
                        >
                          {t.open}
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

      {opened ? (
        <AirlineDialog
          key={opened.id}
          airline={opened}
          canWrite={canWrite}
          canUpdate={canUpdate}
          busy={saving}
          error={error}
          saved={saved}
          onClose={() => {
            setOpenId(null);
            setError('');
          }}
          run={async (action) => {
            setError('');
            setSaved('');
            setSaving(true);
            try {
              const [airline, message] = await action();
              replaceAirline(airline);
              setSaved(message);
              return true;
            } catch (caught: unknown) {
              setError(explainApiError(caught, setUser));
              return false;
            } finally {
              setSaving(false);
            }
          }}
        />
      ) : null}
    </section>
  );
}

function AirlineDialog({
  airline,
  canWrite,
  canUpdate,
  busy,
  error,
  saved,
  onClose,
  run,
}: {
  airline: AirlineRecord;
  canWrite: boolean;
  canUpdate: boolean;
  busy: boolean;
  error: string;
  saved: string;
  onClose: () => void;
  run: (action: () => Promise<[AirlineRecord, string]>) => Promise<boolean>;
}) {
  const t = useCopy(airlinesCopy);
  const chrome = useChrome();
  const label = useLabel();
  const [code, setCode] = useState(airline.code);
  const [name, setName] = useState(airline.name);
  const [taxNumber, setTaxNumber] = useState(airline.taxNumber ?? '');
  const [userName, setUserName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<AirlineRole>('AIRLINE_REQUESTER');
  const [password, setPassword] = useState('');
  const [revoking, setRevoking] = useState<AirlineUserRecord | null>(null);

  function setStatus(member: AirlineUserRecord, status: 'ACTIVE' | 'DISABLED') {
    return run(async () => [
      await api.updateAirlineUser(airline.id, member.id, { status }),
      status === 'ACTIVE'
        ? fill(t.canSignInAgain, { name: member.name })
        : fill(t.cannotSignIn, { name: member.name }),
    ]);
  }

  return (
    <FormDialog
      buttonLabel={airline.name}
      title={airline.name}
      description={fill(t.dialogDescription, { code: airline.code })}
      showTrigger={false}
      isOpen
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      {() => (
        <div className="kz-stack">
          {error ? (
            <p className="kz-error" role="alert">
              {error}
            </p>
          ) : null}
          {saved && !error ? <p role="status">{saved}</p> : null}

          {canUpdate ? (
            <form
              className="kz-form"
              onSubmit={(event) => {
                event.preventDefault();
                void run(async () => {
                  const updated = await api.updateAirline(airline.id, {
                    code: code.trim(),
                    name: name.trim(),
                    taxNumber: taxNumber.trim(),
                  });
                  return [updated, fill(t.detailsSaved, { name: updated.name })];
                });
              }}
            >
              <div className="kz-form-row">
                <Field label={t.code} hint={t.codeHint}>
                  <input value={code} onChange={(event) => setCode(event.target.value)} required />
                </Field>
                <Field label={t.name}>
                  <input value={name} onChange={(event) => setName(event.target.value)} required />
                </Field>
                <Field label={t.taxNumber}>
                  <input
                    value={taxNumber}
                    placeholder={t.optional}
                    onChange={(event) => setTaxNumber(event.target.value)}
                  />
                </Field>
              </div>
              <div className="kz-setup-form-actions">
                <button className="kz-button kz-button-outline" type="submit" disabled={busy}>
                  {busy ? t.saving : t.saveDetails}
                </button>
              </div>
            </form>
          ) : (
            <dl className="kz-setup-facts">
              <div>
                <dt>{t.code}</dt>
                <dd>{airline.code}</dd>
              </div>
              <div>
                <dt>{t.taxNumber}</dt>
                <dd>{orDash(airline.taxNumber)}</dd>
              </div>
            </dl>
          )}

          <DialogSection title={t.users}>
            {airline.users.length === 0 ? (
              <p className="kz-empty">{t.noUsers}</p>
            ) : (
              <div className="kz-table-wrap">
                <table className="kz-table">
                  <thead>
                    <tr>
                      <th>{t.name}</th>
                      <th>{t.role}</th>
                      <th>{t.status}</th>
                      {canUpdate ? <th className="kz-row-action">{t.action}</th> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {airline.users.map((member) => {
                      const pill = userStatusPill(member.status, t);
                      return (
                        <tr key={member.id}>
                          <td>
                            <span className="kz-cell-main">{member.name}</span>
                            <span className="kz-cell-sub">{member.email}</span>
                          </td>
                          <td>{label(AIRLINE_ROLE_LABELS[member.role])}</td>
                          <td>
                            <span className="kz-status" data-tone={pill.tone}>
                              {pill.text}
                            </span>
                          </td>
                          {canUpdate ? (
                            <td className="kz-row-action">
                              {member.status === 'ACTIVE' ? (
                                <button
                                  type="button"
                                  className="kz-button-quiet kz-button-danger"
                                  disabled={busy}
                                  onClick={() => setRevoking(member)}
                                >
                                  {t.revokeAccess}
                                </button>
                              ) : member.status === 'DISABLED' ? (
                                <button
                                  type="button"
                                  className="kz-button-quiet"
                                  disabled={busy}
                                  onClick={() => void setStatus(member, 'ACTIVE')}
                                >
                                  {t.restoreAccess}
                                </button>
                              ) : null}
                            </td>
                          ) : null}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </DialogSection>

          {canWrite ? (
            <DialogSection title={t.newUser} note={t.newUserNote}>
              <form
                className="kz-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  void run(async () => {
                    const updated = await api.createAirlineUser(airline.id, {
                      name: userName.trim(),
                      email: email.trim(),
                      role,
                      password,
                    });
                    return [updated, fill(t.newUserAdded, { name: updated.name })];
                  }).then((done) => {
                    if (!done) return;
                    setUserName('');
                    setEmail('');
                    setPassword('');
                  });
                }}
              >
                <div className="kz-form-row">
                  <Field label={t.name}>
                    <input
                      value={userName}
                      onChange={(event) => setUserName(event.target.value)}
                      required
                    />
                  </Field>
                  <Field label={t.email}>
                    <input
                      type="email"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      required
                    />
                  </Field>
                </div>
                <div className="kz-form-row">
                  <Field label={t.role}>
                    <select
                      value={role}
                      onChange={(event) => setRole(event.target.value as AirlineRole)}
                    >
                      {AIRLINE_ROLES.map((option) => (
                        <option key={option} value={option}>
                          {label(AIRLINE_ROLE_LABELS[option])}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label={t.password} hint={t.passwordHint}>
                    <PasswordInput
                      autoComplete="new-password"
                      value={password}
                      minLength={MIN_PASSWORD_LENGTH}
                      onChange={(event) => setPassword(event.target.value)}
                      required
                      showLabel={chrome.showPassword}
                      hideLabel={chrome.hidePassword}
                    />
                  </Field>
                </div>
                <div className="kz-setup-form-actions">
                  <button className="kz-button" type="submit" disabled={busy}>
                    {busy ? t.saving : t.addUser}
                  </button>
                </div>
              </form>
            </DialogSection>
          ) : null}

          <ConfirmDialog
            open={revoking !== null}
            title={t.confirmRevokeTitle}
            confirmLabel={t.revokeAccess}
            cancelLabel={t.goBack}
            tone="danger"
            busy={busy}
            onCancel={() => setRevoking(null)}
            onConfirm={() => {
              const member = revoking;
              setRevoking(null);
              if (member) void setStatus(member, 'DISABLED');
            }}
          >
            <p>{revoking ? fill(t.confirmRevoke, { name: revoking.name }) : null}</p>
          </ConfirmDialog>
        </div>
      )}
    </FormDialog>
  );
}
