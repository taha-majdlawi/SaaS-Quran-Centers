import { cache } from 'react';
import { createClient } from '@/lib/supabase/server';
import { readOrThrow } from './read';

export interface PublicSite {
  name: string;
  slug: string;
  logo_url: string | null;
  primary_color: string;
  secondary_color: string;
  enabled: boolean;
  /** The center's default language (0069, 0080): 'ar' | 'en' | 'tr' | 'fr'. */
  default_language?: string;
  hero_title: string | null;
  hero_body: string | null;
  contact_email: string | null;
}

/**
 * A center's public face for a signed-out visitor: branding always, landing
 * text and contact only when the admin published the page. Goes through the
 * get_public_site RPC because anonymous table access is closed (migration 0018).
 */
export const getPublicSite = cache(async (slug: string): Promise<PublicSite | null> => {
  const supabase = await createClient();
  // null means there is no such center (the layout then shows a 404), so a failed read must not look like it
  return (await readOrThrow('get_public_site', () => supabase.rpc('get_public_site', { p_slug: slug }))) as PublicSite | null;
});

/** Only https image links may become a logo. */
export function safeLogoUrl(value: string | null | undefined): string | null {
  const v = (value ?? '').trim();
  if (!v) return null;
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && v.length <= 500 ? v : null;
  } catch {
    return null;
  }
}
