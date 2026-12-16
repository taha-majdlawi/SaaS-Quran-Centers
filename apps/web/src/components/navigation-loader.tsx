'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { FullScreenLoader } from '@/components/seedling-loader';
import { useClientI18n } from '@/lib/i18n/client';

/** Fast answers never flash the loader. */
const DELAY_MS = 150;
/** Whatever happens, the screen is never locked longer than this. */
const MAX_MS = 15000;

/** A click that will open another page of this site (not a new tab, a download or a #jump). */
function opensPage(e: MouseEvent): boolean {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false;
  const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
  if (!a || a.target === '_blank' || a.hasAttribute('download') || a.dataset.noLoader !== undefined) return false;
  let url: URL;
  try {
    url = new URL(a.href, location.href);
  } catch {
    return false;
  }
  if (url.origin !== location.origin) return false;
  if (url.pathname === location.pathname && url.search === location.search) return false;
  return true;
}

/**
 * The full-screen seedling while something loads: from a click on a link to another page until
 * that page opens, and while a server action (a save, an add, a delete) is on its way and back.
 * Server actions are POSTs with a Next-Action header, so fetch is watched for them.
 */
export function NavigationLoader() {
  const pathname = usePathname();
  const search = useSearchParams();
  const i18n = useClientI18n();
  const [shown, setShown] = useState(false);
  const busy = useRef(0);
  const navigating = useRef(false);
  const delay = useRef<ReturnType<typeof setTimeout>>(undefined);
  const cap = useRef<ReturnType<typeof setTimeout>>(undefined);

  const stop = () => {
    clearTimeout(delay.current);
    clearTimeout(cap.current);
    delay.current = undefined;
    setShown(false);
  };
  const start = () => {
    if (delay.current) return;
    delay.current = setTimeout(() => setShown(true), DELAY_MS);
    clearTimeout(cap.current);
    cap.current = setTimeout(() => {
      busy.current = 0;
      navigating.current = false;
      stop();
    }, MAX_MS);
  };
  const settle = () => {
    if (busy.current === 0 && !navigating.current) stop();
  };

  // the new page is here
  useEffect(() => {
    navigating.current = false;
    settle();
  }, [pathname, search]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (!opensPage(e)) return;
      navigating.current = true;
      start();
    };
    const onBack = () => {
      navigating.current = false;
      settle();
    };
    const realFetch = window.fetch;
    const watched: typeof fetch = async (input, init) => {
      const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
      if (!headers.has('next-action')) return realFetch(input, init);
      busy.current += 1;
      start();
      try {
        return await realFetch(input, init);
      } finally {
        busy.current = Math.max(0, busy.current - 1);
        // a redirect after the save opens the next page in a moment: let that close the loader
        setTimeout(settle, 120);
      }
    };
    window.fetch = watched;
    document.addEventListener('click', onClick, true);
    window.addEventListener('popstate', onBack);
    window.addEventListener('pageshow', onBack);
    return () => {
      if (window.fetch === watched) window.fetch = realFetch;
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('popstate', onBack);
      window.removeEventListener('pageshow', onBack);
      stop();
    };
  }, []);

  return shown ? <FullScreenLoader label={i18n?.t.loading ?? '…'} /> : null;
}
