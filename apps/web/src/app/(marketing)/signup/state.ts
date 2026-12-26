/** What the sign-up action hands back to its form. */
export type SignupState =
  | {
      /** counts the failures: each one mounts a fresh form with the typed values */
      attempt: number;
      error?: string;
      values?: { orgName: string; slug: string; email: string; fullName: string; phone: string };
      /** "Confirm email" is on: the address the link was sent to */
      sent?: string;
    }
  | null;
