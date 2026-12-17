'use client';

import { ApiError } from '@knazawy/api-client';
import type { SessionUser } from '@knazawy/auth-client';
import { suppliersCopy } from '@knazawy/i18n';
import { can } from '@knazawy/shared';
import type { SupplierRecord } from '@knazawy/shared';
import { FormDialog, KaramLoader } from '@knazawy/ui-shell';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { fill, useCommon, useCopy } from '../../lib/i18n';
import { api, clearSession, readSessionUser } from '../../lib/session';

import { Field } from './Field';
import { masterApi } from './master-api';
import { MasterList } from './MasterList';
import { orDash } from './SetupParts';

interface SupplierDraft {
  name: string;
  contactName: string;
  phone: string;
  email: string;
  taxNumber: string;
  paymentTermsDays: string;
}

const empty: SupplierDraft = {
  name: '',
  contactName: '',
  phone: '',
  email: '',
  taxNumber: '',
  paymentTermsDays: '0',
};

function toDraft(supplier: SupplierRecord): SupplierDraft {
  return {
    name: supplier.name,
    contactName: supplier.contactName ?? '',
    phone: supplier.phone ?? '',
    email: supplier.email ?? '',
    taxNumber: supplier.taxNumber ?? '',
    paymentTermsDays: String(supplier.paymentTermsDays),
  };
}

export function SuppliersScreen() {
  const t = useCopy(suppliersCopy);
  const common = useCommon();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [suppliers, setSuppliers] = useState<SupplierRecord[]>([]);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);

  async function reload(): Promise<void> {
    setSuppliers(await masterApi.listSuppliers());
  }

  useEffect(() => {
    const session = readSessionUser();
    setUser(session);
    setReady(true);
    if (!session) return;
    void reload().catch((caught: unknown) => setError(explain(caught, setUser, t)));
  }, []);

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

  const canCreate = can(user.role, 'purchases', 'C');
  const canChange = can(user.role, 'purchases', 'U');

  async function setActive(supplier: SupplierRecord, active: boolean) {
    try {
      await masterApi.updateSupplier(supplier.id, { active });
      await reload();
    } catch (caught: unknown) {
      throw new Error(explain(caught, setUser, t));
    }
  }

  return (
    <section className="kz-stack kz-setup-scope">
      <div className="kz-page-head kz-page-action-head">
        <div>
          <h1>{common.menuSuppliers}</h1>
          <p>{t.intro}</p>
        </div>
        {canCreate ? (
          <FormDialog buttonLabel={t.newSupplier} title={t.newSupplier}>
            {({ close }) => (
              <SupplierForm
                initial={empty}
                submitLabel={t.saveSupplier}
                onSubmit={async (draft) => {
                  try {
                    await api.createSupplier({
                      name: draft.name,
                      paymentTermsDays: Number(draft.paymentTermsDays),
                      ...(draft.contactName ? { contactName: draft.contactName } : {}),
                      ...(draft.phone ? { phone: draft.phone } : {}),
                      ...(draft.email ? { email: draft.email } : {}),
                      ...(draft.taxNumber ? { taxNumber: draft.taxNumber } : {}),
                    });
                    await reload();
                    close();
                    return '';
                  } catch (caught: unknown) {
                    return explain(caught, setUser, t);
                  }
                }}
              />
            )}
          </FormDialog>
        ) : null}
      </div>
      {error ? (
        <p className="kz-error" role="alert">
          {error}
        </p>
      ) : null}
      <MasterList
        rows={suppliers}
        copy={t}
        emptyText={t.noSuppliers}
        canEdit={canChange}
        canArchive={canChange}
        rowName={(supplier) => supplier.name}
        searchText={(supplier) =>
          `${supplier.name} ${supplier.contactName ?? ''} ${supplier.phone ?? ''} ${supplier.email ?? ''}`
        }
        columns={[
          {
            label: t.name,
            cell: (supplier) => (
              <>
                <span className="kz-cell-main">{supplier.name}</span>
                {supplier.email ? <span className="kz-cell-sub">{supplier.email}</span> : null}
              </>
            ),
          },
          { label: t.contact, cell: (supplier) => orDash(supplier.contactName) },
          { label: t.phone, cell: (supplier) => orDash(supplier.phone) },
          { label: t.taxNumber, cell: (supplier) => orDash(supplier.taxNumber) },
          {
            label: t.payIn,
            cell: (supplier) =>
              supplier.paymentTermsDays > 0
                ? fill(t.days, { count: supplier.paymentTermsDays })
                : t.onDelivery,
          },
        ]}
        onArchive={(supplier) => setActive(supplier, false)}
        onRestore={(supplier) => setActive(supplier, true)}
        renderEdit={(supplier, done) => (
          <SupplierForm
            key={supplier.id}
            initial={toDraft(supplier)}
            submitLabel={t.saveChanges}
            onSubmit={async (draft) => {
              try {
                // Blank fields are sent as blank, which clears them.
                await masterApi.updateSupplier(supplier.id, {
                  ...draft,
                  paymentTermsDays: Number(draft.paymentTermsDays),
                });
                await reload();
                done(fill(t.updated, { name: draft.name }));
                return '';
              } catch (caught: unknown) {
                return explain(caught, setUser, t);
              }
            }}
          />
        )}
      />
    </section>
  );
}

/** The supplier fields, for a new supplier and for an edit. `onSubmit` returns an error, or ''. */
function SupplierForm({
  initial,
  submitLabel,
  onSubmit,
}: {
  initial: SupplierDraft;
  submitLabel: string;
  onSubmit: (draft: SupplierDraft) => Promise<string>;
}) {
  const t = useCopy(suppliersCopy);
  const [form, setForm] = useState(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="kz-form kz-form-grid"
      onSubmit={(event) => {
        event.preventDefault();
        setBusy(true);
        setError('');
        void onSubmit(form)
          .then((problem) => {
            setError(problem);
            if (!problem) setForm(initial);
          })
          .finally(() => setBusy(false));
      }}
    >
      <Field label={t.name}>
        <input
          value={form.name}
          onChange={(event) => setForm({ ...form, name: event.target.value })}
          required
        />
      </Field>
      <Field label={t.contactName}>
        <input
          value={form.contactName}
          onChange={(event) => setForm({ ...form, contactName: event.target.value })}
        />
      </Field>
      <Field label={t.phone}>
        <input
          value={form.phone}
          onChange={(event) => setForm({ ...form, phone: event.target.value })}
        />
      </Field>
      <Field label={t.email}>
        <input
          type="email"
          value={form.email}
          onChange={(event) => setForm({ ...form, email: event.target.value })}
        />
      </Field>
      <Field label={t.taxNumber}>
        <input
          value={form.taxNumber}
          onChange={(event) => setForm({ ...form, taxNumber: event.target.value })}
        />
      </Field>
      <Field label={t.paymentTerms}>
        <input
          inputMode="numeric"
          value={form.paymentTermsDays}
          onChange={(event) => setForm({ ...form, paymentTermsDays: event.target.value })}
          required
        />
      </Field>
      {error ? (
        <p className="kz-error kz-span-2" role="alert">
          {error}
        </p>
      ) : null}
      <button className="kz-button kz-span-2" type="submit" disabled={busy}>
        {busy ? t.saving : submitLabel}
      </button>
    </form>
  );
}

function explain(
  error: unknown,
  setUser: (user: SessionUser | null) => void,
  t: { signInToContinue: string; somethingWentWrong: string },
): string {
  if (error instanceof ApiError && error.status === 401) {
    clearSession();
    setUser(null);
    return t.signInToContinue;
  }
  return error instanceof Error ? error.message : t.somethingWentWrong;
}
