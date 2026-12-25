/*
 * The routes accessibility.e2e.ts does not scan itself, and why (#1810).
 * Every `+page.svelte` under `app/src/routes` is a row `key` in that spec,
 * or a `route` in one of these two lists, and
 * `src/lib/axeInventory.usage.spec.ts` fails the unit suite when one is
 * in none of the three.
 *
 * A route is named the way a row `key` names it: its path under
 * `app/src/routes` with each `(group)` segment removed, and `/` for the
 * root. A `route` that ends in `/*` names the route before the `/*` and
 * every route under it.
 */

export interface ListedRoute {
	route: string;
	reason: string;
}

export interface ScannedElsewhere extends ListedRoute {
	// The spec file in `app/e2e` that scans it.
	spec: string;
}

/*
 * Scanned by another spec, against the same WCAG_TAGS (wcag.ts).
 */
const OWNER_PATH_REASON =
	"Reached only by the Owner's whole path to being paid, which the fake clearinghouse lets the e2e stack walk (#3477): the agreement, a live enrollment, a confirmed Payer, a sent Claim and the payer's 835. It is scanned in that walk, at 1280px and at 320px, in the state the walk leaves it in.";

const ASSISTANT_REASON =
	'Reached with what an AI assistant sends or suggests (#4636), which the walk there plays from the first redirect. It is scanned in that walk, at 1280px and at 320px.';

export const SCANNED_ELSEWHERE: ScannedElsewhere[] = [
	{ route: 'connect-assistant', reason: ASSISTANT_REASON, spec: 'ai-assistant.e2e.ts' },
	{ route: 'practices/[practiceId]/settings/assistants', reason: ASSISTANT_REASON, spec: 'ai-assistant.e2e.ts' },
	{ route: 'practices/[practiceId]/settings/assistants/connect', reason: ASSISTANT_REASON, spec: 'ai-assistant.e2e.ts' },
	{ route: 'practices/[practiceId]/settings/suggestions/[target]', reason: ASSISTANT_REASON, spec: 'ai-assistant.e2e.ts' },
	{
		route: 'practices/[practiceId]/settings/urgent-calls',
		reason: 'Scanned with a number set (#3933), beside the two portal screens that then show it, at 1280px and at 320px.',
		spec: 'urgent-calls.e2e.ts'
	},
	{
		route: 'practices/[practiceId]/engagements/[engagementId]/claims/[claimId]',
		reason: OWNER_PATH_REASON,
		spec: 'claims-owner-path.e2e.ts'
	},
	{ route: 'practices/[practiceId]/claim-payments', reason: OWNER_PATH_REASON, spec: 'claims-owner-path.e2e.ts' },
	{ route: 'practices/[practiceId]/enrollment-tasks/[taskId]', reason: OWNER_PATH_REASON, spec: 'claims-owner-path.e2e.ts' }
];

/*
 * Not scanned, and each is a decision rather than an oversight.
 */
const CANNOT_BE_REACHED_REASON =
	"The act's later pages (#2934) are reached only with a Doula on a birth with days on call and a time already answered, and the e2e Practice has no birth on call. Each is swept at 320px by the route continuum check on hostile content and specified in cannot-be-reached.svelte.spec.ts.";

export const NOT_SCANNED: ListedRoute[] = [
	{
		route: 'style-guide/*',
		reason:
			'Sixty-odd component demo pages. They are not archetype routes, and scanning them would roughly triple the run for no additional archetype coverage. Every component on them is already scanned in the place a person meets it.'
	},
	{ route: 'demo/*', reason: "SvelteKit's own scaffolding, not a screen in the product." },
	{
		route: 'practices/[practiceId]/billing',
		reason: 'Draws nothing: its load redirects to Credits under Settings (#3617), which is scanned as settings/credits.'
	},
	{
		route: 'practices/[practiceId]/clients/[clientId]/details/check',
		reason:
			"Reached only through a details run: opened with no run in progress it sends the reader back to the record's Details. Swept at 320px by the route continuum check and specified in client-details.svelte.spec.ts."
	},
	{ route: 'practices/[practiceId]/on-call/cannot-be-reached/when', reason: CANNOT_BE_REACHED_REASON },
	{ route: 'practices/[practiceId]/on-call/cannot-be-reached/cover', reason: CANNOT_BE_REACHED_REASON },
	{ route: 'practices/[practiceId]/on-call/cannot-be-reached/check', reason: CANNOT_BE_REACHED_REASON }
];
