/**
 * A small line icon for a menu link, chosen by the link's path. Unknown paths get a dot, so a
 * new screen never breaks the menu.
 */
const ICONS: Array<[RegExp, string[]]> = [
  [/^\/$/, ['M4 11l8-7 8 7', 'M6 10v10h12V10', 'M10 20v-6h4v6']],
  [/^\/requests/, ['M3 14l6-2 6-9 2 1-4 9 6-1 2-3 2 1-2 5-15 4z', 'M3 20h18']],
  [
    /^\/room-requests|^\/rooms/,
    ['M3 18V8', 'M3 13h18v5', 'M21 18v-3a3 3 0 0 0-3-3h-7v1', 'M7 12a2 2 0 1 0 0-4 2 2 0 0 0 0 4z'],
  ],
  [
    /^\/deliveries/,
    [
      'M3 7h11v9H3z',
      'M14 10h4l3 3v3h-7',
      'M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
      'M17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
    ],
  ],
  [/^\/store/, ['M4 8l8-4 8 4v10l-8 4-8-4z', 'M4 8l8 4 8-4', 'M12 12v10']],
  [/^\/bills/, ['M6 3h12v18l-3-2-3 2-3-2-3 2z', 'M9 8h6', 'M9 12h6']],
  [
    /^\/purchases/,
    [
      'M4 5h2l2 11h10l2-8H7',
      'M10 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2z',
      'M17 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2z',
    ],
  ],
  [/^\/issues/, ['M12 3v12', 'M7 10l5 5 5-5', 'M5 20h14']],
  [/^\/transfers/, ['M4 8h14l-3-3', 'M20 16H6l3 3']],
  [/^\/counts/, ['M8 4h8v3H8z', 'M6 6H5v15h14V6h-1', 'M9 12l2 2 4-4']],
  [/^\/recipes/, ['M6 3h10l2 2v16H6z', 'M9 8h6', 'M9 12h6', 'M9 16h4']],
  [/^\/production/, ['M4 11h16', 'M6 11a6 6 0 0 1 12 0', 'M12 5V3', 'M5 15h14l-1.5 5h-11z']],
  [/^\/meal-cost/, ['M12 3v18', 'M16 7H10a3 3 0 0 0 0 6h4a3 3 0 0 1 0 6H8']],
  [/^\/forecast/, ['M4 19h16', 'M6 15l4-5 3 3 5-7']],
  [/^\/invoices|^\/room-bills/, ['M6 3h9l3 3v15H6z', 'M9 10h6', 'M9 14h6', 'M9 18h3']],
  [/^\/rates/, ['M20 12l-8 8-9-9V3h8z', 'M7.5 7.5h.01']],
  [/^\/disputes/, ['M12 3l9 16H3z', 'M12 10v4', 'M12 17h.01']],
  [/^\/ledger/, ['M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z', 'M5 17a3 3 0 0 1 3-3h11']],
  [/^\/sales\/till/, ['M4 4h16v10H4z', 'M8 18h8', 'M12 14v4', 'M7 8h4', 'M7 11h7']],
  [/^\/sales\/report/, ['M4 20V10', 'M10 20V4', 'M16 20v-7', 'M22 20H2']],
  [
    /^\/sales\/settings/,
    [
      'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
      'M19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3.9a7 7 0 0 0-2-1.2L14 3h-4l-.6 2.6a7 7 0 0 0-2 1.2l-2.3-.9-2 3.4 2 1.5A7 7 0 0 0 5 12a7 7 0 0 0 .1 1.2l-2 1.5 2 3.4 2.3-.9a7 7 0 0 0 2 1.2L10 21h4l.6-2.6a7 7 0 0 0 2-1.2l2.3.9 2-3.4-2-1.5A7 7 0 0 0 19 12z',
    ],
  ],
  [
    /^\/users|^\/airlines/,
    [
      'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
      'M2 21a7 7 0 0 1 14 0',
      'M17 11a3 3 0 1 0 0-6',
      'M22 21a6 6 0 0 0-4-5.6',
    ],
  ],
  [/^\/items/, ['M4 7l8-4 8 4-8 4z', 'M4 12l8 4 8-4', 'M4 17l8 4 8-4']],
  [/^\/suppliers/, ['M3 21V9l9-6 9 6v12', 'M9 21v-7h6v7']],
  [
    /^\/locations/,
    ['M12 21s-7-6.5-7-12a7 7 0 0 1 14 0c0 5.5-7 12-7 12z', 'M12 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4z'],
  ],
  [/^\/branches/, ['M4 21V5h10v16', 'M14 9h6v12', 'M8 9h2', 'M8 13h2', 'M8 17h2']],
  [/^\/notifications/, ['M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9', 'M10 21h4']],
  [/^\/rates|^\/disputes/, ['M12 3v18']],
];

export function NavIcon({ href }: { href: string }) {
  const paths = ICONS.find(([pattern]) => pattern.test(href))?.[1] ?? ['M12 12h.01'];
  return (
    <svg className="kz-nav-icon" viewBox="0 0 24 24" aria-hidden="true">
      {paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
