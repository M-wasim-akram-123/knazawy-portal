import {
  can,
  canManageUsers,
  canRaiseRoomInvoice,
  canSeeStockReports,
  canSetApprovalLevels,
  isKaramRole,
  type Role,
} from '@knazawy/shared';

const routePermissions: Array<{
  path: string;
  allowed: (role: Role) => boolean;
}> = [
  { path: '/purchases', allowed: (role) => can(role, 'purchases', 'R') },
  { path: '/approval-levels', allowed: canSetApprovalLevels },
  { path: '/reports', allowed: canSeeStockReports },
  { path: '/bills', allowed: (role) => can(role, 'stock', 'C') },
  { path: '/store', allowed: (role) => can(role, 'stock', 'R') },
  { path: '/issues', allowed: (role) => can(role, 'stock', 'C') },
  { path: '/transfers', allowed: (role) => can(role, 'stock', 'R') },
  { path: '/counts', allowed: (role) => can(role, 'stock', 'R') },
  { path: '/items', allowed: (role) => can(role, 'stock', 'R') },
  { path: '/suppliers', allowed: (role) => can(role, 'purchases', 'R') },
  { path: '/locations', allowed: (role) => can(role, 'stock', 'R') },
  { path: '/recipes', allowed: (role) => can(role, 'recipes', 'R') },
  // The production screen also lists locations and stock, so it needs stock access too.
  { path: '/production', allowed: (role) => can(role, 'recipes', 'R') && can(role, 'stock', 'R') },
  { path: '/meal-cost', allowed: (role) => can(role, 'meal_cost', 'R') },
  { path: '/requests', allowed: (role) => can(role, 'service_requests', 'R') },
  { path: '/deliveries', allowed: (role) => can(role, 'distribution', 'R') },
  { path: '/rates', allowed: (role) => can(role, 'service_rates', 'R') },
  { path: '/airlines', allowed: (role) => can(role, 'users', 'R') },
  { path: '/users', allowed: canManageUsers },
  { path: '/invoices', allowed: (role) => can(role, 'invoices', 'R') },
  { path: '/room-requests', allowed: (role) => can(role, 'room_requests', 'R') },
  { path: '/room-bills', allowed: canRaiseRoomInvoice },
  { path: '/rooms', allowed: (role) => can(role, 'rooms', 'R') },
  { path: '/disputes', allowed: (role) => can(role, 'disputes', 'R') },
  { path: '/ledger', allowed: (role) => can(role, 'ledger', 'R') },
  { path: '/forecast', allowed: (role) => can(role, 'forecast', 'R') },
  { path: '/sales/till', allowed: (role) => can(role, 'pos', 'R') },
  { path: '/sales/report', allowed: (role) => can(role, 'pos', 'R') },
  {
    // Only the administrator sets the counter's controls; counter staff never see this screen.
    path: '/sales/settings',
    allowed: (role) => can(role, 'pos_setup', 'U'),
  },
  {
    path: '/branches',
    allowed: (role) =>
      isKaramRole(role) && (can(role, 'branches', 'R') || can(role, 'room_requests', 'R')),
  },
];

export function canAccessStaffPath(role: Role, pathname: string): boolean {
  const route = routePermissions.find(
    ({ path }) => pathname === path || pathname.startsWith(`${path}/`),
  );
  return route ? route.allowed(role) : true;
}
