'use client';

/**
 * The cards on the dark side of a sign-in page: what the place does, in three lines, each with a
 * small gold line icon. Decoration only for screen readers that read the form first.
 */
export type AuthFeatureIcon = 'orders' | 'kitchen' | 'till' | 'request' | 'track' | 'bill';

const PATHS: Record<AuthFeatureIcon, string[]> = {
  orders: ['M3 14l6-2 6-9 2 1-4 9 6-1 2-3 2 1-2 5-15 4z', 'M3 20h18'],
  kitchen: ['M4 11h16', 'M6 11a6 6 0 0 1 12 0', 'M12 5V3', 'M5 15h14l-1.5 5h-11z'],
  till: ['M4 4h16v10H4z', 'M8 18h8', 'M12 14v4', 'M7 8h4', 'M7 11h7'],
  request: ['M6 3h9l3 3v15H6z', 'M9 9h6', 'M9 13h6', 'M9 17h4'],
  track: ['M4 12h3l2-6 4 12 2-6h5'],
  bill: ['M6 3h12v18l-3-2-3 2-3-2-3 2z', 'M9 8h6', 'M9 12h6', 'M9 16h3'],
};

export function AuthFeatures({
  items,
  liveTag,
}: {
  items: ReadonlyArray<{ icon: AuthFeatureIcon; title: string; text: string }>;
  liveTag?: string;
}) {
  return (
    <ul className="kz-auth-features">
      {items.map((item, index) => (
        <li key={item.title} style={{ animationDelay: `${index * 90}ms` }}>
          <span className="kz-auth-feature-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24">
              {PATHS[item.icon].map((d) => (
                <path key={d} d={d} />
              ))}
            </svg>
          </span>
          <span className="kz-auth-feature-copy">
            <strong>
              {item.title}
              {liveTag && index === 0 ? <em>{liveTag}</em> : null}
            </strong>
            <span>{item.text}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
