import { cache } from 'react';
import { headers } from 'next/headers';
import { getCloudflareContext } from '@opennextjs/cloudflare';
import { createAdminClient } from '@/lib/supabase/admin';
import { fmt } from '@/lib/i18n/config';

/** «خطة تعزيز الصمود» (0110) as it stands in the console right now. */
export interface SteadfastOffer {
  open: boolean;
  name: string;
  price_cents: number;
  currency: string;
  max_students: number | null;
  max_teachers: number | null;
  free_months: number;
}

/** The offer for the public pages, or null (switched off, or the database did not answer). */
export const getSteadfastOffer = cache(async (): Promise<SteadfastOffer | null> => {
  const { data } = await createAdminClient().rpc('steadfast_offer');
  return (data as SteadfastOffer | null) ?? null;
});

/** "$7" */
export const feeText = (o: Pick<SteadfastOffer, 'price_cents' | 'currency'>) => {
  const n = (o.price_cents / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
  return o.currency === 'USD' ? `$${n}` : `${n} ${o.currency}`;
};

/** "شهرين" / "two months" */
export const monthsText = (n: number, forms: Record<string, string>) => (n === 1 ? forms.one : n === 2 ? forms.two : fmt(forms.many, { n }));

/**
 * The country a request comes from, as Cloudflare sees it ("PS" is the West Bank and Gaza
 * together), or null. It only decides who is shown the offer and is noted on an application:
 * it can be wrong (a VPN, a SIM of another network), so nothing is ever granted by it.
 */
export async function visitorCountry(): Promise<string | null> {
  let c = (await headers()).get('cf-ipcountry')?.toUpperCase() ?? '';
  if (!c) {
    try {
      c = String((await getCloudflareContext({ async: true })).cf?.country ?? '').toUpperCase();
    } catch {
      // not on Cloudflare (a local run)
    }
  }
  return /^[A-Z0-9]{2}$/.test(c) && c !== 'XX' && c !== 'T1' ? c : null;
}
