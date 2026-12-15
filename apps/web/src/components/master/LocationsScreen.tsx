'use client';

import { ApiError } from '@knazawy/api-client';
import type { SessionUser } from '@knazawy/auth-client';
import { locationsCopy } from '@knazawy/i18n';
import { LOCATION_TYPE_LABELS, LOCATION_TYPES, can } from '@knazawy/shared';
import type { LocationRecord } from '@knazawy/shared';
import { FormDialog, KaramLoader } from '@knazawy/ui-shell';
import Link from 'next/link';
import { useEffect, useState } from 'react';

import { fill, useCommon, useCopy, useLabel } from '../../lib/i18n';
import { clearSession, readSessionUser, api } from '../../lib/session';

import { Field } from './Field';
import { masterApi } from './master-api';
import { MasterList } from './MasterList';
import { DASH } from './SetupParts';

type LocationType = (typeof LOCATION_TYPES)[number];

interface LocationDraft {
  name: string;
  type: LocationType;
  parentId: string;
}

const empty: LocationDraft = { name: '', type: LOCATION_TYPES[0], parentId: '' };

export function LocationsScreen() {
  const t = useCopy(locationsCopy);
  const common = useCommon();
  const label = useLabel();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [locations, setLocations] = useState<LocationRecord[]>([]);
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);

  async function reload(): Promise<void> {
    setLocations(await masterApi.listLocations());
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

  const canCreate = can(user.role, 'stock', 'C');
  const canChange = can(user.role, 'stock', 'U');
  const names = new Map(locations.map((location) => [location.id, location.name]));
  const open = locations.filter((location) => location.active);

  async function setActive(location: LocationRecord, active: boolean) {
    try {
      await masterApi.updateLocation(location.id, { active });
      await reload();
    } catch (caught: unknown) {
      throw new Error(explain(caught, setUser, t));
    }
  }

  return (
    <section className="kz-stack kz-setup-scope">
      <div className="kz-page-head kz-page-action-head">
        <div>
          <h1>{common.menuLocations}</h1>
          <p>{t.intro}</p>
        </div>
        {canCreate ? (
          <FormDialog buttonLabel={t.newLocation} title={t.newLocation}>
            {({ close }) => (
              <LocationForm
                initial={empty}
                parents={open}
                submitLabel={t.saveLocation}
                onSubmit={async (draft) => {
                  try {
                    await api.createLocation({
                      name: draft.name,
                      type: draft.type,
                      ...(draft.parentId ? { parentId: draft.parentId } : {}),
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
        rows={locations}
        copy={t}
        emptyText={t.noLocations}
        canEdit={canChange}
        canArchive={canChange}
        rowName={(location) => location.name}
        searchText={(location) =>
          `${location.name} ${location.parentId ? (names.get(location.parentId) ?? '') : ''}`
        }
        columns={[
          { label: t.name, cell: (location) => <strong>{location.name}</strong> },
          { label: t.type, cell: (location) => label(LOCATION_TYPE_LABELS[location.type]) },
          {
            label: t.inside,
            cell: (location) =>
              location.parentId ? (names.get(location.parentId) ?? DASH) : t.topLevel,
          },
        ]}
        onArchive={(location) => setActive(location, false)}
        onRestore={(location) => setActive(location, true)}
        renderEdit={(location, done) => (
          <LocationForm
            key={location.id}
            initial={{
              name: location.name,
              type: location.type,
              parentId: location.parentId ?? '',
            }}
            parents={open.filter((parent) => parent.id !== location.id)}
            submitLabel={t.saveChanges}
            onSubmit={async (draft) => {
              try {
                // A blank "inside" moves the location to the top level.
                await masterApi.updateLocation(location.id, draft);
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

/** The location fields, for a new location and for an edit. `onSubmit` returns an error, or ''. */
function LocationForm({
  initial,
  parents,
  submitLabel,
  onSubmit,
}: {
  initial: LocationDraft;
  parents: LocationRecord[];
  submitLabel: string;
  onSubmit: (draft: LocationDraft) => Promise<string>;
}) {
  const t = useCopy(locationsCopy);
  const label = useLabel();
  const [form, setForm] = useState(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="kz-form"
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
      <Field label={t.type}>
        <select
          value={form.type}
          onChange={(event) => setForm({ ...form, type: event.target.value as LocationType })}
        >
          {LOCATION_TYPES.map((locationType) => (
            <option key={locationType} value={locationType}>
              {label(LOCATION_TYPE_LABELS[locationType])}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t.inside} hint={t.insideHint}>
        <select
          value={form.parentId}
          onChange={(event) => setForm({ ...form, parentId: event.target.value })}
        >
          <option value="">{t.none}</option>
          {parents.map((location) => (
            <option key={location.id} value={location.id}>
              {location.name}
            </option>
          ))}
        </select>
      </Field>
      {error ? (
        <p className="kz-error" role="alert">
          {error}
        </p>
      ) : null}
      <button className="kz-button" type="submit" disabled={busy}>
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
