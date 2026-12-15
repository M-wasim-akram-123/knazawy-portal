'use client';

import type { SessionUser } from '@knazawy/auth-client';
import { branchesCopy } from '@knazawy/i18n';
import { can, isKaramRole, type BranchRecord } from '@knazawy/shared';
import { ConfirmDialog, FormDialog, KaramLoader } from '@knazawy/ui-shell';
import { useEffect, useState } from 'react';

import { explainApiError } from '../../lib/explain';
import { fill, useCommon, useCopy } from '../../lib/i18n';
import { api, readSessionUser, writeSessionUser } from '../../lib/session';
import { Field } from '../master/Field';
import '../master/setup.css';

export function BranchesScreen() {
  const t = useCopy(branchesCopy);
  const common = useCommon();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [branches, setBranches] = useState<BranchRecord[]>([]);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [closing, setClosing] = useState<BranchRecord | null>(null);

  useEffect(() => {
    const session = readSessionUser();
    setUser(session);
    setReady(true);
    if (!session || !isKaramRole(session.role)) return;
    void load(session);
  }, []);

  async function load(session: SessionUser) {
    try {
      const next = can(session.role, 'branches', 'R')
        ? await api.listBranches()
        : await api.listOpenBranches();
      setBranches(next);
    } catch (caught: unknown) {
      setError(explainApiError(caught, setUser));
    }
  }

  if (!ready) return <KaramLoader label={t.loading} fullPage />;
  if (!user) {
    const [beforeLink, afterLink] = t.signInToSee.split('{signIn}');
    return (
      <p>
        {beforeLink}
        <a href="/login">{common.signIn}</a>
        {afterLink}
      </p>
    );
  }
  if (!isKaramRole(user.role)) {
    return <p>{t.staffOnly}</p>;
  }

  const manages = can(user.role, 'branches', 'C');
  const openCount = branches.filter((branch) => branch.active).length;

  return (
    <section className="kz-stack kz-setup-scope">
      <div className="kz-page-head kz-page-action-head">
        <div>
          <h1>{common.menuBranches}</h1>
          <p>{t.intro}</p>
        </div>
        {manages ? (
          <FormDialog
            buttonLabel={t.newBranch}
            title={t.newBranch}
            description={t.newBranchDescription}
            onOpenChange={setDialogOpen}
            onOpen={() => {
              setError('');
              setCode('');
              setName('');
            }}
          >
            {({ close }) => (
              <form
                className="kz-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  void add().then((done) => {
                    if (done) close();
                  });
                }}
              >
                <Field label={t.code} hint={t.codeHint}>
                  <input value={code} onChange={(event) => setCode(event.target.value)} required />
                </Field>
                <Field label={t.name}>
                  <input value={name} onChange={(event) => setName(event.target.value)} required />
                </Field>
                {error ? (
                  <p className="kz-error" role="alert">
                    {error}
                  </p>
                ) : null}
                <button type="submit" className="kz-button" disabled={busy}>
                  {t.addBranch}
                </button>
              </form>
            )}
          </FormDialog>
        ) : null}
      </div>

      <div className="kz-panel kz-stack">
        <div className="kz-setup-head">
          <h2>{t.listTitle}</h2>
        </div>
        {error && !dialogOpen ? (
          <p className="kz-error" role="alert">
            {error}
          </p>
        ) : null}
        {saved ? <p role="status">{saved}</p> : null}
        {branches.length === 0 ? (
          <p className="kz-empty">{t.noBranches}</p>
        ) : (
          <div className="kz-table-wrap">
            <table className="kz-table">
              <thead>
                <tr>
                  <th>{t.code}</th>
                  <th>{t.name}</th>
                  <th>{t.status}</th>
                  <th className="kz-row-action">{t.actions}</th>
                </tr>
              </thead>
              <tbody>
                {branches.map((branch) => {
                  const here = branch.id === user.branchId;
                  return (
                    <tr key={branch.id}>
                      <td>
                        <strong>{branch.code}</strong>
                      </td>
                      <td>{branch.name}</td>
                      <td>
                        <span className="kz-setup-pills">
                          <span className="kz-status" data-tone={branch.active ? 'done' : 'draft'}>
                            {branch.active ? t.open : t.closedPill}
                          </span>
                          {here ? (
                            <span className="kz-status" data-tone="progress">
                              {t.workingHerePill}
                            </span>
                          ) : null}
                        </span>
                      </td>
                      <td className="kz-row-action">
                        <span className="kz-row-actions">
                          {branch.active && !here ? (
                            <button
                              type="button"
                              className="kz-button-quiet"
                              disabled={busy}
                              onClick={() => void workIn(branch)}
                            >
                              {t.workHere}
                            </button>
                          ) : null}
                          {manages && branch.active && openCount > 1 ? (
                            <button
                              type="button"
                              className="kz-button-quiet kz-button-danger"
                              disabled={busy}
                              onClick={() => setClosing(branch)}
                            >
                              {t.close}
                            </button>
                          ) : null}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={closing !== null}
        title={t.confirmCloseTitle}
        confirmLabel={t.close}
        cancelLabel={t.goBack}
        tone="danger"
        busy={busy}
        onCancel={() => setClosing(null)}
        onConfirm={() => {
          const branch = closing;
          setClosing(null);
          if (branch) void close(branch);
        }}
      >
        <p>{closing ? fill(t.confirmClose, { name: closing.name }) : null}</p>
      </ConfirmDialog>
    </section>
  );

  async function workIn(branch: BranchRecord) {
    setBusy(true);
    setError('');
    setSaved('');
    try {
      const used = await api.useBranch(branch.id);
      const next = { ...user!, branchId: used.id };
      writeSessionUser(next);
      setUser(next);
      setSaved(fill(t.nowWorking, { name: branch.name }));
    } catch (caught: unknown) {
      setError(explainApiError(caught, setUser));
    } finally {
      setBusy(false);
    }
  }

  async function close(branch: BranchRecord) {
    setBusy(true);
    setError('');
    setSaved('');
    try {
      await api.updateBranch(branch.id, { active: false });
      await load(user!);
      setSaved(fill(t.closedDone, { name: branch.name }));
    } catch (caught: unknown) {
      setError(explainApiError(caught, setUser));
    } finally {
      setBusy(false);
    }
  }

  async function add(): Promise<boolean> {
    setBusy(true);
    setError('');
    setSaved('');
    try {
      const created = await api.createBranch({ code: code.trim(), name: name.trim() });
      await load(user!);
      setSaved(fill(t.added, { name: created.name }));
      return true;
    } catch (caught: unknown) {
      setError(explainApiError(caught, setUser));
      return false;
    } finally {
      setBusy(false);
    }
  }
}
