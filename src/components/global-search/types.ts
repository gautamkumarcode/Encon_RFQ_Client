// Types for the Global Search palette.
import type { LucideIcon } from 'lucide-react';

/** One selectable result row, regardless of which section produced it. */
export interface SearchHit {
  key: string;
  title: string;
  subtitle?: string;
  /** Small right-aligned tag, e.g. "RFQ" or "Page". */
  badge?: string;
  href: string;
  icon: LucideIcon;
}

/** A searchable area (pages, RFQs, orders, clients...). */
export interface SearchSection {
  id: string;
  label: string;
  icon: LucideIcon;
  /** Minimum characters before we bother running this section. */
  minChars: number;
  /** Hide the whole section for users without access. */
  visible: (ctx: { userRole: string; hasPermission: (m: string, a: string) => boolean }) => boolean;
  search: (term: string, ctx: { userRole: string; hasPermission: (m: string, a: string) => boolean }) => Promise<SearchHit[]>;
}

/** Live state of one section inside the palette. */
export interface SectionState {
  loading: boolean;
  hits: SearchHit[];
  /** True once a search round completed for the current term. */
  settled: boolean;
}
