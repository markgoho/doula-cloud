/*
 * `$app/env/public` under Vitest (`vite.config.ts` aliases it here). SvelteKit
 * reads its own from a global that its page sets, and a spec has no such page.
 * `satisfies` fails the type check when `src/env.ts` gains a name this lacks.
 */
import type * as declared from '$app/env/public';

const values = {
	API_BASE_URL: '',
	FIREBASE_AUTH_EMULATOR_HOST: '',
	FLOOR_CANONICAL: (import.meta.env.FLOOR_CANONICAL as string | undefined) ?? '',
	VAPID_PUBLIC_KEY: 'aGVsbG8'
} satisfies { [Name in keyof typeof declared]: string };

export const { API_BASE_URL, FIREBASE_AUTH_EMULATOR_HOST, FLOOR_CANONICAL, VAPID_PUBLIC_KEY } = values;
