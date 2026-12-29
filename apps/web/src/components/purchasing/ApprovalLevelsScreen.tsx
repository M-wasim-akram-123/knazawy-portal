'use client';

import type { SessionUser } from '@knazawy/auth-client';
import { approvalLevelsCopy } from '@knazawy/i18n';
import { ROLE_LABELS, canBeApprover } from '@knazawy/shared';
import type { ApprovalLevelRecord, UserAccountRecord } from '@knazawy/shared';
import { KaramLoader } from '@knazawy/ui-shell';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { explainApiError } from '../../lib/explain';
import { useCommon, useCopy, useLabel } from '../../lib/i18n';
import { api, readSessionUser } from '../../lib/session';
import { Field } from '../master/Field';

interface Draft {
  /** Empty for a new level. */
  id: string;
  levelNumber: string;
  title: string;
  approverName: string;
  approverId: string;
}

export function ApprovalLevelsScreen() {
  const t = useCopy(approvalLevelsCopy);
  const common = useCommon();
  const label = useLabel();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [levels, setLevels] = useState<ApprovalLevelRecord[] | null>(null);
  const [accounts, setAccounts] = useState<UserAccountRecord[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const session = readSessionUser();
    setUser(session);
    setReady(true);
    if (!session) return;
    void Promise.all([api.listApprovalLevels(true), api.listUsers()])
      .then(([nextLevels, users]) => {
        setLevels(nextLevels);
        setAccounts(
          users.filter(
            (account) =>
              account.staff && account.status === 'ACTIVE' && canBeApprover(account.role),
          ),
        );
      })
      .catch((caught: unknown) => setError(explainApiError(caught, setUser)));
  }, []);

  if (!ready) return <KaramLoader label={t.loading} fullPage />;
  if (!user) {
    const [before, after] = t.signInToSee.split('{signIn}');
    return (
      <p>
        {before}
        <Link href="/login">{common.signIn}</Link>
        {after}
      </p>
    );
  }
  if (!levels) {
    return error ? (
      <p className="kz-error" role="alert">
        {error}
      </p>
    ) : (
      <KaramLoader label={t.loading} fullPage />
    );
  }

  const accountNames = new Map(accounts.map((account) => [account.id, account.name]));

  async function run(action: () => Promise<unknown>): Promise<void> {
    setBusy(true);
    setError('');
    try {
      await action();
      setLevels(await api.listApprovalLevels(true));
      setDraft(null);
    } catch (caught: unknown) {
      setError(explainApiError(caught, setUser));
    } finally {
      setBusy(false);
    }
  }

  function save(form: Draft): Promise<void> {
    const input = {
      levelNumber: Number(form.levelNumber),
      title: form.title,
      approverName: form.approverName,
      approverId: form.approverId,
    };
    return run(() =>
      form.id ? api.updateApprovalLevel(form.id, input) : api.createApprovalLevel(input),
    );
  }

  return (
    <section className="kz-stack">
      <div className="kz-page-head kz-page-action-head">
        <div>
          <h1>{common.menuApprovalLevels}</h1>
          <p>{t.intro}</p>
        </div>
        {draft ? null : (
          <button
            className="kz-button"
            type="button"
            onClick={() =>
              setDraft({
                id: '',
                levelNumber: String(Math.max(0, ...levels.map((level) => level.levelNumber)) + 1),
                title: '',
                approverName: '',
                approverId: '',
              })
            }
          >
            {t.add}
          </button>
        )}
      </div>
      {error ? (
        <p className="kz-error" role="alert">
          {error}
        </p>
      ) : null}
      {draft ? (
        <form
          className="kz-panel kz-form"
          onSubmit={(event) => {
            event.preventDefault();
            void save(draft);
          }}
        >
          <Field label={t.level}>
            <input
              type="number"
              min={1}
              max={10}
              value={draft.levelNumber}
              onChange={(event) => setDraft({ ...draft, levelNumber: event.target.value })}
              required
            />
          </Field>
          <Field label={t.title}>
            <input
              value={draft.title}
              maxLength={80}
              onChange={(event) => setDraft({ ...draft, title: event.target.value })}
              required
            />
          </Field>
          <Field label={t.account} hint={t.accountHint}>
            <select
              value={draft.approverId}
              onChange={(event) =>
                setDraft({
                  ...draft,
                  approverId: event.target.value,
                  approverName: accountNames.get(event.target.value) ?? draft.approverName,
                })
              }
            >
              <option value="">{t.anyone}</option>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name} · {label(ROLE_LABELS[account.role])}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t.approverName}>
            <input
              value={draft.approverName}
              maxLength={120}
              onChange={(event) => setDraft({ ...draft, approverName: event.target.value })}
              required
            />
          </Field>
          <div className="kz-actions">
            <button className="kz-button" type="submit" disabled={busy}>
              {busy ? t.saving : t.save}
            </button>
            <button className="kz-button-quiet" type="button" onClick={() => setDraft(null)}>
              {t.cancel}
            </button>
          </div>
        </form>
      ) : null}
      <div className="kz-panel kz-table-wrap">
        {levels.length === 0 ? (
          <p className="kz-empty">{t.none}</p>
        ) : (
          <table className="kz-table">
            <thead>
              <tr>
                <th>{t.level}</th>
                <th>{t.title}</th>
                <th>{t.approverName}</th>
                <th>{t.account}</th>
                <th>{t.status}</th>
                <th className="kz-row-action">{t.action}</th>
              </tr>
            </thead>
            <tbody>
              {levels.map((level) => (
                <tr key={level.id}>
                  <td>{level.levelNumber}</td>
                  <td>{level.title}</td>
                  <td>{level.approverName}</td>
                  <td>
                    {level.approverId
                      ? (accountNames.get(level.approverId) ?? level.approverName)
                      : t.anyone}
                  </td>
                  <td>
                    <span className="kz-status" data-tone={level.active ? 'done' : 'draft'}>
                      {level.active ? t.active : t.off}
                    </span>
                  </td>
                  <td className="kz-row-action">
                    <button
                      className="kz-button-quiet"
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        setDraft({
                          id: level.id,
                          levelNumber: String(level.levelNumber),
                          title: level.title,
                          approverName: level.approverName,
                          approverId: level.approverId ?? '',
                        })
                      }
                    >
                      {t.edit}
                    </button>
                    <button
                      className="kz-button-quiet"
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void run(() => api.updateApprovalLevel(level.id, { active: !level.active }))
                      }
                    >
                      {level.active ? t.turnOff : t.turnOn}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
