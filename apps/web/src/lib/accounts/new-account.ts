/**
 * What a "create an account" action hands back to its form (useActionState in
 * components/new-account-form.tsx). The sign-in travels in the action's response only, never
 * in a redirect: an address stays in the browser's history and in request logs.
 */
export type NewAccountState =
  | { created: { login: string; password: string } }
  /** attempt: counts the failures, so the form starts afresh after each one */
  | { error: string; attempt: number }
  | null;

export const accountCreated = (login: string, password: string): NewAccountState => ({ created: { login, password } });

export const accountFailed = (prev: NewAccountState, error: string): NewAccountState => ({
  error,
  attempt: (prev && 'attempt' in prev ? prev.attempt : 0) + 1,
});
