// ---------------------------------------------------------------------------
// Global Search section registry.
// Each section declares its own visibility (RBAC) and a fetcher that turns
// one existing, already-secured API into palette hits. Adding a searchable
// module later = one entry here; the hook and the UI stay untouched.
// ---------------------------------------------------------------------------
import { Building2, ClipboardList, FileSpreadsheet, LayoutDashboard } from 'lucide-react';
import { api } from '../../services/api';
import { ORDER_CLIENT_ROLES } from '../../utils/access';
import { NAV_ITEMS, isNavItemVisible, type NavAccess } from '../../config/navigation';
import type { SearchHit, SearchSection } from './types';

// Keep every section short — the palette is for landing, not for reading.
const MAX_HITS = 6;

type Ctx = NavAccess;

const inRole = (ctx: Ctx) => ORDER_CLIENT_ROLES.map((r) => r.toUpperCase()).includes((ctx.userRole || '').toUpperCase());

/** Page filter runs locally against the shared nav config — instant. */
const searchPages = async (term: string, ctx: Ctx): Promise<SearchHit[]> => {
  const q = term.trim().toLowerCase();
  return NAV_ITEMS.filter((item) => isNavItemVisible(item, ctx))
    .filter((item) => {
      const haystack = [item.label, item.path, ...(item.keywords || [])].join(' ').toLowerCase();
      return haystack.includes(q);
    })
    .slice(0, MAX_HITS)
    .map((item) => ({
      key: `page-${item.path}`,
      title: item.label,
      subtitle: item.path,
      badge: 'Page',
      href: item.path,
      icon: item.icon,
    }));
};

const searchRfqs = async (term: string): Promise<SearchHit[]> => {
  const res = await api.get('/rfq', { params: { search: term.trim(), limit: MAX_HITS } });
  const list: any[] = res.data?.data ?? [];
  return list.slice(0, MAX_HITS).map((e) => ({
    key: `rfq-${e.id ?? e._id}`,
    title: String(e.rfqId || e.id || '—'),
    subtitle: [e.companyName, e.itemDescription].filter(Boolean).join(' · '),
    badge: 'RFQ',
    href: `/rfq/${e.id ?? e._id}`,
    icon: FileSpreadsheet,
  }));
};

const searchOrders = async (term: string): Promise<SearchHit[]> => {
  const res = await api.get('/orders', { params: { search: term.trim() } });
  const list: any[] = res.data?.data ?? [];
  return list.slice(0, MAX_HITS).map((o) => ({
    key: `order-${o.id}`,
    title: o.clientName || o.jobNo || '—',
    subtitle: [o.jobNo && `Job ${o.jobNo}`, o.poNumber && `PO ${o.poNumber}`].filter(Boolean).join(' · '),
    badge: 'Order',
    // Deep link = the orders page filtered to this job (or PO/job fallback).
    href: `/order-in-hand?search=${encodeURIComponent(o.jobNo || o.poNumber || o.clientName || '')}`,
    icon: ClipboardList,
  }));
};

const searchClients = async (term: string): Promise<SearchHit[]> => {
  const res = await api.get('/clients', { params: { search: term.trim() } });
  const list: any[] = res.data?.data ?? [];
  return list.slice(0, MAX_HITS).map((c) => ({
    key: `client-${c.id}`,
    title: c.name,
    subtitle: [c.city || c.country, c.orderCount ? `${c.orderCount} order${c.orderCount === 1 ? '' : 's'}` : '']
      .filter(Boolean)
      .join(' · '),
    badge: 'Client',
    href: `/clients?search=${encodeURIComponent(c.name)}`,
    icon: Building2,
  }));
};

export const SEARCH_SECTIONS: SearchSection[] = [
  {
    id: 'pages',
    label: 'Pages',
    icon: LayoutDashboard,
    minChars: 1,
    visible: () => true,
    search: searchPages,
  },
  {
    id: 'rfqs',
    label: 'RFQs',
    icon: FileSpreadsheet,
    minChars: 2,
    visible: () => true,
    search: searchRfqs,
  },
  {
    id: 'orders',
    label: 'Orders in Hand',
    icon: ClipboardList,
    minChars: 2,
    visible: (ctx) => inRole(ctx),
    search: searchOrders,
  },
  {
    id: 'clients',
    label: 'Clients',
    icon: Building2,
    minChars: 2,
    visible: (ctx) => inRole(ctx),
    search: searchClients,
  },
];
