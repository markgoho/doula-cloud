import { vi } from 'vitest';

/**
The Firebase SDK and `#lib/firebase.js` as a spec replaces them, since both need a live project or emulator this suite never runs against: `vi.mock('firebase/auth', () => import('#testing/firebaseMock.js'))` and the same for `'#lib/firebase.js'`, then import what to arrange and read from here.
*/
export const createUserWithEmailAndPassword = vi.fn();

export const signInWithEmailAndPassword = vi.fn();

export const signOut = vi.fn();

export const getMultiFactorResolver = vi.fn();

export const multiFactor = vi.fn();

export const assertionForSignIn = vi.fn();

export const generateSecret = vi.fn();

export const assertionForEnrollment = vi.fn();

export const TotpMultiFactorGenerator = { assertionForSignIn, generateSecret, assertionForEnrollment };

export const getFirebaseAuth = () => ({});
