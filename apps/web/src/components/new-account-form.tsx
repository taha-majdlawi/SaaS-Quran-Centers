'use client';

import { useActionState } from 'react';
import type { NewAccountState } from '@/lib/accounts/new-account';
import { fmt } from '@/lib/i18n/config';

/**
 * A form that creates an account (teacher, student, guardian) and then shows its sign-in once,
 * in its own place. It lives in this page's memory only: a reload or another page and it is gone.
 */
export function NewAccountForm({
  action,
  className,
  created: C,
  open = true,
  children,
}: {
  action: (prev: NewAccountState, formData: FormData) => Promise<NewAccountState>;
  className?: string;
  created: {
    title?: string;
    /** the sign-in, with {login} and {password} */
    line: string;
    /** the line is only codes, not a sentence: left to right in every language */
    codes?: boolean;
    hint: string;
    links?: { href: string; label: string }[];
  };
  /** false: no form (the student now has a guardian), but a sign-in just created stays on screen */
  open?: boolean;
  /** the fields and the submit button */
  children: React.ReactNode;
}) {
  const [state, formAction] = useActionState(action, null);

  if (state && 'created' in state) {
    return (
      <div role="status" className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm">
        {C.title && <p className="mb-2 font-semibold text-green-800">{C.title}</p>}
        <p dir={C.codes ? 'ltr' : undefined} className={`break-words text-green-900 ${C.codes ? 'font-mono' : ''}`}>
          {fmt(C.line, state.created)}
        </p>
        <p className="mt-2 text-xs text-green-700">{C.hint}</p>
        {C.links && (
          <div className="mt-4 flex flex-wrap gap-2">
            {C.links.map((l) => (
              <a key={l.href} href={l.href} className="rounded-lg border bg-white px-3 py-2 text-brand hover:bg-gray-50">
                {l.label}
              </a>
            ))}
          </div>
        )}
      </div>
    );
  }
  if (!open) return null;

  return (
    // React resets a form after its action, but not the state of the fields inside it (the stage and
    // circle pickers would then show one thing and hold another): after an error, a new form instead
    <form key={state?.attempt ?? 0} action={formAction} className={className}>
      {children}
      {state && (
        <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm text-red-600">
          {state.error}
        </p>
      )}
    </form>
  );
}
