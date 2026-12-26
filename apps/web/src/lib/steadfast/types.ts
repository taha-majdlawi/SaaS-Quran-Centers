import type { SteadfastOffer } from './offer';
import type { BillingState, Usage } from '@/lib/billing/format';

export const AREAS = ['north', 'gaza', 'middle', 'khan_younis', 'rafah', 'other'] as const;

export interface SteadfastApplication {
  id: string;
  area: string;
  address: string;
  phone: string;
  students_count: number;
  teachers_count: number;
  note: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  created_at: string;
  reviewed_at: string | null;
  review_note: string | null;
  free_months: number;
  free_until: string | null;
}

/** steadfast_overview: what the center's admin sees on /billing. */
export interface SteadfastOverview {
  offer: SteadfastOffer | null;
  plan_id: string | null;
  granted: boolean;
  free_until: string | null;
  phone: string | null;
  usage: Usage;
  application: SteadfastApplication | null;
}

/** platform_steadfast_overview: the owner's page. */
export interface SteadfastRow extends SteadfastApplication {
  organization_id: string;
  org_name: string;
  org_slug: string;
  org_created_at: string;
  requested_by: string | null;
  seen_country: string | null;
  billing: BillingState;
  usage: Usage;
  free_running: string | null;
}

export interface ApplyValues {
  area: string;
  address: string;
  phone: string;
  students: string;
  teachers: string;
  note: string;
}

/** What steadfastApply hands back to its form (useActionState): an error keeps what was typed. */
export type ApplyState = { done: true } | { error: string; attempt: number; values: ApplyValues } | null;
