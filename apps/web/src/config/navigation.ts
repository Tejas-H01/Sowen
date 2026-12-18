export interface NavItem {
  to: string;
  label: string;
}

export const PRIMARY_NAV_ITEMS: readonly NavItem[] = [
  { to: '/today', label: 'Today' },
  { to: '/tasks', label: 'All Tasks' },
  { to: '/upcoming', label: 'Upcoming' },
  { to: '/planner', label: 'Planner' },
  { to: '/focus', label: 'Focus' },
  { to: '/world', label: 'My World' },
  { to: '/insights', label: 'Insights' },
  { to: '/settings', label: 'Settings' },
];
