// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	/**
	 * The app's build stamp (#1527): `vite.config.ts`'s own `define` swaps
	 * this identifier for a literal string at build time -- the deployed
	 * commit (`GITHUB_SHA`) in CI, `'dev'` everywhere else, including every
	 * spec. Declared inside this block, not at the file's own top level:
	 * the file ends in `export {}`, which makes every top-level `declare`
	 * a module-scoped export rather than a real global -- `#lib/build.ts`
	 * is the only reader, and it never imports one.
	 */
	const __APP_BUILD__: string;

	/**
	The sections Help has pages for (`vite.config.ts`). `#lib/helpPage.ts` is the only reader.
	*/
	const __HELP_SECTIONS__: readonly string[];

	namespace App {
		/**
		 * What `error()` throws and a `+error.svelte` reads back off
		 * `page.error`. SvelteKit's own shape is `{ message }`; `code`
		 * is #918's addition -- the machine-readable reason a refusal
		 * carried, drawn from `apierr.ForbiddenCodes` for a 403, so the
		 * error page can render the state matching the reason rather
		 * than one state for every refusal alike.
		 *
		 * Optional, because most failures have no code to carry: a 404,
		 * a 500, anything SvelteKit itself throws. `errorKindForStatus`
		 * treats an absent code as the role refusal it always was.
		 */
		interface Error {
			message: string;
			code?: string;
		}
		// interface Locals {}
		// interface PageData {}
		/**
		 * What a history entry keeps beside its address (`goto(url, { state })`,
		 * `page.state`). `clientsName` is the Name typed into the Clients list's
		 * filter: a Client's name is never in a URL (#1829), so it rides here.
		 * `invoicesSearch` is the Invoices list's "Reference or Client" field,
		 * which can hold a Client's name, for the same reason (#2746).
		 * `scheduleSearch` is the Schedule's "Client" field (#2870).
		 */
		interface PageState {
			clientsName?: string;
			invoicesSearch?: string;
			scheduleSearch?: string;
			contractsSearch?: string;
			// How many pages of the Clients list were open, for a Back to it.
			clientsPages?: number;
		}
		// interface Platform {}
	}
}

/*
 * `passwordrules` is Safari's attribute (#1813): the rule its password
 * generator reads, so a suggested password already passes. It is not in
 * the HTML standard, so Svelte's element types do not know it.
 */
declare module 'svelte/elements' {
	export interface HTMLInputAttributes {
		passwordrules?: string | undefined | null;
	}
}

export {};
