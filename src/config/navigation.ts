// ---------------------------------------------------------------------------
// Single source of truth for the dashboard navigation.
// Consumed by the Sidebar (rendering) and the Global Search palette (page
// hits + the exact same visibility gating).
// ---------------------------------------------------------------------------
import {
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  Calculator,
  CalendarCheck,
  CalendarClock,
  CheckSquare,
  ClipboardList,
  Cpu,
  FileSpreadsheet,
  History,
  Landmark,
  LayoutDashboard,
  ShieldAlert,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { ORDER_CLIENT_ROLES } from '../utils/access';

export interface NavItem {
  label: string;
  path: string;
  icon: LucideIcon;
  /** Capability key from the RBAC matrix, checked with READ. */
  perm: string | null;
  /** Hard role allowlist (mirrors the backend middleware, e.g. ORDER_CLIENT_ROLES). */
  roles?: string[];
  /** Only shown to the review roles (ADMIN/CEO/GM/PRODUCTION_HEAD). */
  reviewOnly?: boolean;
  /** ADMIN-only entry. */
  adminOnly?: boolean;
  /** Extra terms the global search matches on besides the label. */
  keywords?: string[];
}

// Roles allowed into the Admin Review Portal (mirrors getRolePermissions).
export const REVIEW_ROLES = ['ADMIN', 'CEO', 'GM', 'PRODUCTION_HEAD'];

export const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', path: '/', icon: LayoutDashboard, perm: null, keywords: ['home', 'overview'] },
  { label: 'RFQ & Offer Tracker', path: '/rfq', icon: FileSpreadsheet, perm: null, keywords: ['enquiry', 'offers', 'followup'] },
  { label: 'Order in Hand', path: '/order-in-hand', icon: ClipboardList, perm: null, roles: ORDER_CLIENT_ROLES, keywords: ['orders', 'po', 'job'] },
  { label: 'Clients', path: '/clients', icon: Building2, perm: null, roles: ORDER_CLIENT_ROLES, keywords: ['party', 'customer', 'master'] },
  { label: 'Admin Review Portal', path: '/review', icon: CheckSquare, perm: null, reviewOnly: true, keywords: ['review'] },
  { label: 'User Management', path: '/users', icon: Users, perm: 'USER_MGMT', keywords: ['accounts', 'login'] },
  { label: 'Employees', path: '/employees', icon: Briefcase, perm: 'HR_EMPLOYEES', keywords: ['hr', 'staff', 'people'] },
  { label: 'Offices', path: '/offices', icon: Building2, perm: 'HR_OFFICES', keywords: ['location', 'geofence'] },
  { label: 'Attendance', path: '/attendance', icon: CalendarClock, perm: 'HR_ATTENDANCE', keywords: ['hr', 'checkin', 'holiday'] },
  { label: 'Leave', path: '/leave', icon: CalendarCheck, perm: 'LEAVE_REQUEST', keywords: ['hr', 'time off', 'approval', 'vacation'] },
  { label: 'Role & Permissions', path: '/roles', icon: ShieldAlert, perm: 'ROLE_MGMT', keywords: ['rbac'] },
  { label: 'Employee Analytics', path: '/analytics', icon: BarChart3, perm: 'ANALYTICS', keywords: ['reports', 'charts'] },
  { label: 'Audit Activity Logs', path: '/activity', icon: History, perm: 'ACTIVITY_LOGS', keywords: ['audit', 'logs'] },
  { label: 'Notifications', path: '/notifications', icon: Bell, perm: null, keywords: ['alerts'] },
  { label: 'Tally ERP Data', path: '/tally', icon: Calculator, perm: 'TALLY', keywords: ['vouchers', 'sync'] },
  { label: 'Tally Books', path: '/tally-books', icon: Landmark, perm: 'TALLY', keywords: ['ledgers', 'debtors', 'creditors', 'bank'] },
  { label: 'Future Extensions', path: '/future-modules', icon: Cpu, perm: null, adminOnly: true, keywords: ['roadmap'] },
];

/** Who the viewer is — enough to resolve any NavItem's visibility. */
export interface NavAccess {
  userRole: string;
  hasPermission: (module: string, action: string) => boolean;
}

/** The gating rules the Sidebar and the search palette both obey. */
export function isNavItemVisible(item: NavItem, { userRole, hasPermission }: NavAccess): boolean {
  const role = (userRole || '').toUpperCase();
  if (item.reviewOnly && !REVIEW_ROLES.includes(role)) return false;
  if (item.adminOnly && role !== 'ADMIN') return false;
  if (item.roles && !item.roles.map((r) => r.toUpperCase()).includes(role)) return false;
  // Capability comes from the same matrix the API enforces. ADMIN bypasses
  // inside hasPermission, so no separate role check is needed here.
  if (item.perm && !hasPermission(item.perm, 'READ')) return false;
  return true;
}
