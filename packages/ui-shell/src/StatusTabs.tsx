'use client';

/**
 * Work-queue tabs above a list: "Needs decision 3 · Accepted 5 · All 24". The count makes it
 * obvious where work is waiting; a tab with work that needs someone gets the attention tone.
 */
export interface StatusTab {
  key: string;
  label: string;
  count: number;
  /** "attention" lights the count when it is above zero. */
  tone?: 'attention' | 'plain';
}

export function StatusTabs({
  tabs,
  active,
  onChange,
  label,
}: {
  tabs: readonly StatusTab[];
  active: string;
  onChange: (key: string) => void;
  label: string;
}) {
  return (
    <div className="kz-status-tabs" role="tablist" aria-label={label}>
      {tabs.map((tab) => (
        <button
          key={tab.key}
          type="button"
          role="tab"
          aria-selected={tab.key === active}
          className={tab.key === active ? 'is-active' : undefined}
          onClick={() => onChange(tab.key)}
        >
          <span>{tab.label}</span>
          <span
            className="kz-status-tab-count"
            data-attention={tab.tone === 'attention' && tab.count > 0 ? 'true' : undefined}
          >
            {tab.count}
          </span>
        </button>
      ))}
    </div>
  );
}
