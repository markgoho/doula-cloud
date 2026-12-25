import type { sveltekit } from '@sveltejs/kit/vite';

/*
 * What a page of the app or of ops may load and call (#4702). SvelteKit writes
 * it into the page as a <meta> with the hash of its own start-up script, so no
 * other inline script runs. A <meta> cannot say who may frame a page: that
 * header is `api/internal/staticweb`'s.
 *
 * The Stripe lines are Stripe's own list for Stripe.js, less Google Maps, which
 * only its Address Element uses.
 */

type Policy = NonNullable<NonNullable<Parameters<typeof sveltekit>[0]>['csp']>;
type Source = NonNullable<NonNullable<Policy['directives']>['connect-src']>[number];

const STRIPE_JS: Source[] = ['https://js.stripe.com', 'https://*.js.stripe.com'];

export function contentSecurityPolicy({
	takesCards,
	emulatorHost
}: {
	takesCards: boolean;
	emulatorHost: string | undefined;
}): Policy {
	const cards = (...sources: Source[]): Source[] => (takesCards ? sources : []);
	const emulator: Source[] = emulatorHost ? [`http://${emulatorHost}` as Source] : [];
	return {
		mode: 'hash',
		directives: {
			'default-src': ['self'],
			'script-src': ['self', ...cards(...STRIPE_JS)],
			'connect-src': [
				'self',
				'https://identitytoolkit.googleapis.com',
				'https://securetoken.googleapis.com',
				...emulator,
				...cards('https://api.stripe.com')
			],
			'frame-src': takesCards ? [...STRIPE_JS, 'https://hooks.stripe.com'] : ['none'],
			'img-src': ['self', 'data:', 'blob:', ...cards('https://*.stripe.com')],
			// Svelte's transitions and `style:` write inline styles.
			'style-src': ['self', 'unsafe-inline'],
			'font-src': ['self', 'data:'],
			'object-src': ['none'],
			'base-uri': ['self'],
			'form-action': ['self']
		}
	};
}
