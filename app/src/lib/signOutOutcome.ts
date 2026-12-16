/**
 * The result of a sign-out attempt -- success, or a message to show the
 * person. Not a thrown error: a failed sign-out is an ordinary outcome
 * the screen renders, not an exception.
 *
 * Its own module so a component that only takes the type does not pull in
 * `signOut.ts`, and with it the app's routes, into another SvelteKit
 * app's type check (ops draws the same account menu).
 */
export type SignOutOutcome = { ok: true } | { ok: false; message: string };
