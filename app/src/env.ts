/* eslint-disable unicorn-js/name-replacements -- SvelteKit looks for this file by this name */
import { defineEnvVars } from '@sveltejs/kit/env';

const optional = (value: string | undefined) => value ?? '';

/**
What `app/` is built with. Every one is inlined into the page at build time,
since nothing of the app runs on a server (`docs/environment.md`).
*/
export const variables = defineEnvVars({
	API_BASE_URL: {
		description: "The Go BFF's origin. Empty where the app and the BFF share one, as they do when deployed.",
		public: true,
		static: true,
		schema: optional
	},
	FIREBASE_AUTH_EMULATOR_HOST: {
		description: 'The local Auth emulator, as host:port. Empty signs people in through Identity Platform.',
		public: true,
		static: true,
		schema: optional
	},
	FLOOR_CANONICAL: {
		description: "'true' on the CI runner whose font widths a content floor is measured against (#564).",
		public: true,
		static: true,
		schema: optional
	},
	VAPID_PUBLIC_KEY: {
		description: "The key a browser subscribes to push with, the same one the BFF's own VAPID_PUBLIC_KEY holds. Empty turns push off, so a production build needs it.",
		public: true,
		static: true,
		schema: (value) => {
			if (!value && import.meta.env.MODE === 'production') {
				throw new Error('A production build needs the VAPID public key, or no device can turn notifications on. To build without it, pass another mode, as `vite build --mode e2e` does.');
			}
			return value ?? '';
		}
	}
});
