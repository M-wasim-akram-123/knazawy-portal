import type { UserStatus } from '@knazawy/shared';
import type { ReactNode } from 'react';

import './setup.css';

/** What an empty cell shows, so a blank never reads as a missing column. */
export const DASH = '—';

export function orDash(value: string | number | null | undefined): string | number {
  return value === null || value === undefined || value === '' ? DASH : value;
}

/**
 * The top of a setup list: the panel title on the left, the search box on the right. Status tabs
 * and the table follow underneath.
 */
export function PanelHead({
  title,
  search,
  onSearch,
  searchLabel,
  placeholder,
  children,
}: {
  title: string;
  search: string;
  onSearch: (value: string) => void;
  searchLabel: string;
  placeholder?: string;
  children?: ReactNode;
}) {
  return (
    <div className="kz-setup-head">
      <h2>{title}</h2>
      <div className="kz-setup-head-tools">
        {children}
        <input
          type="search"
          className="kz-setup-search"
          aria-label={searchLabel}
          placeholder={placeholder ?? searchLabel}
          value={search}
          onChange={(event) => onSearch(event.target.value)}
        />
      </div>
    </div>
  );
}

/** A titled block inside an edit pop-up, such as "Password" or "Access". */
export function DialogSection({
  title,
  note,
  tone,
  children,
}: {
  title: string;
  note?: string;
  tone?: 'danger';
  children: ReactNode;
}) {
  return (
    <section className="kz-setup-section" data-tone={tone}>
      <div>
        <h3>{title}</h3>
        {note ? <p className="kz-help">{note}</p> : null}
      </div>
      {children}
    </section>
  );
}

/** A sign-in status as a pill, worded the way the setup screens talk about access. */
export function userStatusPill(
  status: UserStatus,
  t: { statusActive: string; statusInvited: string; statusRevoked: string },
): { tone: string; text: string } {
  if (status === 'ACTIVE') return { tone: 'done', text: t.statusActive };
  if (status === 'INVITED') return { tone: 'progress', text: t.statusInvited };
  return { tone: 'problem', text: t.statusRevoked };
}
