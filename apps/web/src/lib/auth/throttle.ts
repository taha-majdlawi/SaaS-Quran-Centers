import { headers } from 'next/headers';
import { createAdminClient } from '@/lib/supabase/admin';
import { overLimit } from '@/lib/rate-limit';

/**
 * Failed-sign-in limits for the sign-ins the server makes itself (0105): Supabase counts attempts
 * per caller IP, and there the caller is this Worker. 8 failures per account or 40 per visitor IP
 * in 15 minutes block further tries. If the check itself fails, sign-in goes on (never locks
 * everyone out because of the counter).
 */

/** The visitor's IP as Cloudflare saw it ('' when unknown, e.g. locally). */
export function ipFrom(h: Headers): string {
  return (h.get('cf-connecting-ip') ?? h.get('x-real-ip') ?? '').trim().slice(0, 64);
}

export async function requestIp(): Promise<string> {
  return ipFrom(await headers());
}

/** The account an attempt is for: the center and what was typed, normalised. */
export function accountKey(scope: string, identifier: string): string {
  return `${scope.toLowerCase()}:${identifier.trim().toLowerCase()}`.slice(0, 300);
}

/**
 * Sign-in, sign-up and password steps: too many from this visitor IP in the last minute
 * (lib/rate-limit.ts, before any database call). 'email' for a step that sends an email.
 */
export async function tooManyAuthRequests(name: 'auth' | 'email' = 'auth'): Promise<boolean> {
  return overLimit(name, await requestIp());
}

export async function loginBlocked(account: string, ip: string): Promise<boolean> {
  try {
    const { data, error } = await createAdminClient().rpc('login_blocked', { p_account: account, p_ip: ip });
    return !error && data === true;
  } catch {
    return false;
  }
}

export async function loginFailed(account: string, ip: string): Promise<void> {
  try {
    await createAdminClient().rpc('login_failed', { p_account: account, p_ip: ip });
  } catch {
    /* counting is best effort */
  }
}

export async function loginSucceeded(account: string): Promise<void> {
  try {
    await createAdminClient().rpc('login_succeeded', { p_account: account });
  } catch {
    /* best effort */
  }
}
