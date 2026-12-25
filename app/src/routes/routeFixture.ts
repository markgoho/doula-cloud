/*
 * What a route needs to be put in front of the continuum check (#570).
 *
 * A component demo needs almost nothing: it is a Svelte component whose
 * only props select one of its own states (#1638), so `toDemos` can hand
 * the sweep a whole style-guide page. A route is not that. It reads
 * `page.params` out of `$app/state`, it takes `data` from its own `load`, and it fetches through
 * `#lib/api.js` in `onMount` -- the reach trial on #551 needed a
 * hand-written harness for exactly this reason, and the harness it needed
 * was written for one route.
 *
 * So a route declares the four things instead of the check guessing them.
 * The declaration lives beside the route as `page.fixture.ts`, not in a
 * central registry, so the content the sweep measures and the content the
 * route's own spec asserts on are one object rather than two that drift.
 *
 * That last clause read "can become one object" until
 * [#596](https://github.com/markgoho/doula-cloud/issues/596), which is
 * the ticket that made it true: every route spec now imports its
 * happy-path content from the fixture beside it rather than declaring its
 * own. The rule, and what a spec still owns, is in
 * `.claude/rules/svelte-tests.md`.
 *
 * The content itself is hostile, never polite (ADR-0025, #537): a route's
 * values come from a Practice's own typing rather than from a file, so a
 * fixture holding representative content measures a screen nobody will
 * ever see. #521's approval screen fits at 320px on polite content and is
 * 93px past its edge on one pasted URL.
 *
 * One question is asked of typical content instead: where a table route
 * moves from its records to its table (#1981). A table's own floor is the
 * width at which its cells stop wrapping, and on hostile content that is
 * up to 2988px, so five tables showed their records on every laptop
 * whatever the Practice's names were. The founder's answer on 2026-10-25:
 * measure that floor on what a 14-doula agency really holds; a very long
 * name or address wraps one more line, and it does not change the layout.
 * So a table route also declares a variant marked `typical`, with the
 * values `typicalAgency.ts` names and sources, and the floor check over
 * routes reads only that. The hostile screens stay for everything else:
 * the 320px sweep, and no table crossing its frame at any width.
 */
import type { Component } from 'svelte';
import type { PracticeSession } from './practices/[practiceId]/+layout.js';

/**
The route a module path belongs to, for both halves of the check
(GLOSSARY.md): `./practices/[practiceId]/invoices/+page.svelte` and
`../../practices/[practiceId]/invoices/page.fixture.ts` alike read as
`practices/[practiceId]/invoices`, so a break found by dragging and a
break found by the sweep name the same screen.

It lives here rather than in either caller because it was about to be
written twice, and the second copy had already drifted before anyone
compared them -- the drag surface's version required a separator the
check's version made optional, which loses the root route, whose fixture
was then `page.fixture.ts` with no directory in front of it. (#678 moved
`/` into the `(signed-out)` group for its shell, so every fixture in the
repo now sits under a directory; the separator stays optional, because
what it guards against is a rule that only holds while that is true.)
That is the same
finding [#570](https://github.com/markgoho/doula-cloud/issues/570)
recorded when it moved `mountInFrame` into `continuum.ts`: one artifact
is enforced by there being one function, not by two files agreeing.

The relative prefix differs because the two callers glob from different
directories, and the fixture is `page.fixture.ts` rather than
`+page.fixture.ts` because a leading `+` is reserved by SvelteKit's own
routing.

A route whose `load` hands its read over unawaited (#2249) draws its
loaded screen from a `*Screen.svelte` beside `+page.svelte`, so that file
reads as the route too: the floor check finds a table's floor in it.
*/
export function toRoutePath(modulePath: string): string {
	return modulePath
		.replace(/^(\.\.?\/)+/, '')
		.replace(/\/?(\+page\.svelte|page\.fixture\.ts|[A-Z][A-Za-z]*Screen\.svelte)$/, '');
}

/**
The `page` a route reads, built from its fixture.

Both halves of the check install this, and they install it differently
because they have to: `route-continuum.svelte.spec.ts` writes it onto a
hoisted object behind `vi.mock('$app/state')`, while the drag surface
hands it to `overridePage` on a page where no module can be mocked. What
they must not differ about is WHICH fields a fixture contributes -- a
fifth field added to `RouteFixture` would otherwise reach whichever half
someone remembered, and the two would then be measuring and showing
different screens. Reading the fixture is one function; installing the
result is each half's own business.
*/
export function toPageState(fixture: RouteFixture): {
	params: Record<string, string>;
	url: URL;
	data: Record<string, unknown>;
	state: Record<string, unknown>;
	route?: { id: string };
} {
	return {
		...(fixture.routeId !== undefined && { route: { id: fixture.routeId } }),
		params: { ...fixture.params },
		url: new URL(fixture.url),
		data: { ...fixture.pageData },
		state: { ...fixture.state }
	};
}

/**
The `page.data.session` a Practice route reads -- `PracticeSession`
(`practices/[practiceId]/+layout.ts`) -- built once for a fixture rather
than declared as a local copy in each one (#1165). `roles` is the one
thing every caller varies. `practiceName` defaults to this repo's own
Practice and is overridable for the caller that needs something else --
the Practice landing hub's own pasted-URL name (#530). `staffId` defaults
to `'staff-1'`, the roster's Owner-Doula used everywhere else in these
fixtures; `PracticeSession.staffId` is required, so this is the first
time these fixtures actually conform to that type rather than relying on
`pageData`'s untyped `Record<string, unknown>` to let the field go
missing. Overridable for a route that reads `staffId` off the session
rather than merely carrying it. `isContractor` is not exposed: every
current caller reads `false`, and a route branching on it declares a
`variants` session of its own rather than asking this helper for a
fourth axis.
*/
export function practiceSession(
	roles: string[],
	{
		practiceName = 'Riverside Doula Collective',
		staffId = 'staff-1',
		secondFactor,
		flags
	}: { practiceName?: string; staffId?: string; secondFactor?: boolean; flags?: PracticeSession['flags'] } = {}
): { session: PracticeSession } {
	// `secondFactor` only when asked for (#1532): the five screens whose
	// act needs one draw a branch of their own for `false`, and every
	// other fixture's session stays the shape it was.
	const factor = secondFactor === undefined ? {} : { secondFactor };
	return {
		session: { practiceId: 'practice-1', staffId, practiceName, roles, isContractor: false, timezone: 'America/New_York', onCallChangesAt: '08:00', ...factor, ...(flags && { flags }) }
	};
}

/**
What `practiceSession` takes for a Practice Medicaid billing is on for (#4608).
*/
export const billsMedicaid: { flags: PracticeSession['flags'] } = { flags: ['medicaid-billing'] };

/**
The mock implementation installed on `apiFetchWithSession` / `apiFetch`
by a route's own spec and by the check alike.

`fixture.respond` is unwrapped here rather than in each of the route
specs that fetch plus both halves of the check, which is #570's
`mountInFrame` rule again: one artifact is enforced by there being one
function. A `Response` body reads once, so the fixture is called per
request rather than resolved once into a `mockResolvedValue` -- a spec
that renders its route twice would otherwise get a consumed body the
second time.
*/
export function toApiResponder(fixture: RouteFixture): (path: string) => Promise<Response> {
	const respond = fixture.respond;
	if (!respond) {
		throw new Error(`${fixture.name} declares no respond(), so nothing can answer a fetch for it.`);
	}
	return (path: string) => Promise.resolve(respond(path));
}

/**
A page that needs nothing more to be mounted. `props` is what `bindPage`
bound to it, for a spec that hands its page the same thing.
*/
export type RoutePage = Component & { readonly props?: Readonly<Record<string, unknown>> };

/**
A page bound to its props, checked against each other here
([#2728](https://github.com/markgoho/doula-cloud/issues/2728)). One registry
holds every route, so a page and its props kept side by side in it can only
be typed apart, and a fixture could then drift from the page it renders.
`params` may be left out: a fixture names them once, in its own `params`.
*/
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- Component's own bound
export function bindPage<Properties extends Record<string, any>>(
	page: Component<Properties>,
	properties: NoInfer<Omit<Properties, 'params'> & { params?: Properties['params'] }>
): RoutePage {
	const bound: Component = (internals) => page(internals, properties as Properties);
	return Object.assign(bound, { props: properties });
}

/*
 * `RouteParameters` exists because a fixture's `params` is handed to two different
 * consumers with two different demands. The check installs it on a mocked
 * `$app/state`, which wants any string map; a route's own spec passes it
 * to `render` as a `PageProps`, whose `params` is the route's generated
 * `RouteParams` and names each id. Erasing it to `Record<string, string>`
 * for both left the spec with a cast asserting what the fixture already
 * knows, so a fixture whose spec passes it through says its own shape --
 * `RouteFixture<RouteParams>` -- and every other fixture takes the
 * default and is unchanged (#596).
 */
export interface RouteFixture<RouteParameters extends Record<string, string> = Record<string, string>> {
	/**
	How the route is named in a failure sentence -- what a person calls the screen.
	*/
	readonly name: string;
	/**
	The route component itself, or `bindPage(Page, props)` for a page its
	own `load` hands something.
	*/
	readonly component: RoutePage;
	/**
	`page.route.id`, which the app's bars read. `inLayouts` sets it.
	*/
	readonly routeId?: string;
	/**
	`page.params` for the mocked `$app/state`.
	*/
	readonly params: Readonly<RouteParameters>;
	/**
	`page.url` for the mocked `$app/state`.
	*/
	readonly url: string;
	/**
	Every `apiFetchWithSession` / `apiFetch` this route makes, answered by
	path. A route that fetches nothing omits it.
	*/
	readonly respond?: (path: string) => Response;
	/**
	`page.data` for the mocked `$app/state` -- what an ancestor
	`+layout.ts`'s `load` merged in (#595). Distinct from `props`: a
	route's OWN `+page.ts`/`+page.server.ts` result arrives as a `data`
	component prop, but `portal/(authenticated)/engagements/
	[engagementId]/+layout.ts` hands its result down through
	`page.data` instead, read via `$app/state` rather than a prop. The
	four routes under that layout are the only ones that need this; every
	other route omits it.
	*/
	readonly pageData?: Readonly<Record<string, unknown>>;
	/**
	`page.state`, the history entry's state, for a screen that keeps what
	is in no address there: the Invoices list's typed search (#1829, #2746).
	*/
	readonly state?: Readonly<Record<string, unknown>>;
	/**
	The screen's own level-1 heading, matched by role. It must be on the page before a measurement is taken. A route
	that loads in `onMount` renders a Skeleton first, and sweeping that
	measures the loading state rather than the screen -- an honest wait, not
	a timeout. A Template draws a heading it already knows while it loads
	(#2248), so this wait alone does not prove the data landed; the sweep's
	quiescence wait after it does (#885).
	*/
	readonly readyText: string;
	/**
	Run before each mount, by both halves (#2050), for a route that keeps
	state in a module across mounts. Your account memoizes its session read
	(`(person)/session.svelte.ts`), so a second mount -- the next variant
	in the sweep, the next pick on the drag surface -- read the first
	mount's answer and never asked its own `respond`: the second-factor
	variant drew the base screen. Set on the base fixture, so every variant
	inherits it through the spread.
	*/
	readonly beforeMount?: () => void;
	/**
	Whether this screen holds typical 14-doula agency data rather than hostile data
	(#1981), which makes it a screen a table route's floor is measured on.
	Set only by a variant; see `RouteVariant.typical`.
	*/
	readonly typical?: boolean;
	/**
	The other sessions this same screen renders differently under
	([#913](https://github.com/markgoho/doula-cloud/issues/913)).

	A route whose render branches on the caller -- `isOwner`,
	`isOwnerOrAdmin`, `isAmbientContractor` -- is several screens behind
	one path, and the fixture above describes exactly one of them. Whichever
	branch its own session selects was swept and dragged; the others were
	swept and dragged never, because neither half of the check had any way
	to know they existed. That is the sibling of ADR-0025's row-set rule for
	the axis a row set cannot reach: these states differ by who is looking,
	not by what the data holds.

	A variant is read through `toSweptFixtures` and nowhere else. It is a
	shallow override of the fixture it sits on, so a variant that restates
	`pageData` restates it whole -- the session is what varies, and a
	partial merge of two `pageData` objects would leave a variant looking
	like it inherited a key it had actually dropped.
	*/
	readonly variants?: readonly RouteVariant<RouteParameters>[];
}

/**
One other session the route above renders differently under, named as its
own screen.

`name` is required and is the whole name, not a suffix: the check titles
its `it` with it and the drag surface keys its `Select` on it, so two
branches sharing a name collide in both. Name what varies -- "The Stripe
Connect settings screen, as a Doula" -- so a failure sentence says which
branch broke.

Its `component` is the same page under other props, and only that: a
different component is a different route, and it declares its own fixture.
*/
export interface RouteVariant<
	RouteParameters extends Record<string, string> = Record<string, string>
> {
	/**
	How this branch is named in a failure sentence and on the drag
	surface's picker -- unique across every subject, route and component
	alike.
	*/
	readonly name: string;
	/**
	`page.params`, when this branch is reached at other ids.
	*/
	readonly params?: Readonly<RouteParameters>;
	/**
	`page.url`, when this branch is reached at another address.
	*/
	readonly url?: string;
	/**
	`bindPage(Page, props)`: the route's own `load` output, restated whole.
	*/
	readonly component?: RoutePage;
	/** This branch's answers to the fetches it makes -- which are not the
	other branch's, since what a route asks for is often what it is
	allowed to ask for. */
	readonly respond?: (path: string) => Response;
	/** `page.data`, restated whole. This is where a Practice route's
	session lives, so it is the field nearly every variant sets. */
	readonly pageData?: Readonly<Record<string, unknown>>;
	/**
	`page.state`, restated whole.
	*/
	readonly state?: Readonly<Record<string, unknown>>;
	/** The level-1 heading, when this branch's screen is titled
	differently. */
	readonly readyText?: string;
	/**
	This branch holds typical 14-doula agency data, the values `typicalAgency.ts`
	names, not hostile data (#1981). The floor check over routes measures a
	table route's own floor on these screens only, and every other check
	sweeps them as it sweeps any other screen.
	*/
	readonly typical?: boolean;
}

/**
Every complete fixture one declared fixture stands for: itself, then one
per variant.

This sits beside `toPageState` and `toApiResponder` for the reason that
comment gives, and it is the reason `variants` could be added at all. A
field on `RouteFixture` that each half walked for itself reaches whichever
half somebody remembered, and the two then measure and show different
screens -- `route-continuum.svelte.spec.ts` would sweep three branches
while the drag surface offered one. Neither half touches `variants`; both
call this.

The realized fixtures carry no `variants` of their own, so there is
nothing left for a caller to expand a second time, and a variant of a
variant is not a shape this supports. A fixture with no variants is
returned as itself, unchanged and identical.
*/
export function toSweptFixtures<RouteParameters extends Record<string, string>>(
	fixture: RouteFixture<RouteParameters>
): readonly RouteFixture<RouteParameters>[] {
	return toSweptSubjects(fixture);
}

/**
What a variant does to the declaration it sits on, for both tiers of the
check ([#1638](https://github.com/markgoho/doula-cloud/issues/1638)): the
declaration itself first, then one shallow override of it per variant.

A component demo declares `variants` too -- its style-guide page is its
fixture (GLOSSARY.md), and a page that renders an empty state and an error
state is several subjects behind one page the same way a route is several
behind one path. It cannot be a `RouteFixture`: it has no `params`, no
`url` and no `readyText` to state. What the two tiers do share is this
spread, so it is written once rather than once in `toSweptFixtures` and
again in the drag surface's `toDemos`, where the second copy would be free
to merge where this one replaces.

Each tier still has one reader of its own -- `toSweptFixtures` for a
route, `toDemos` for a component -- and nothing else calls this.
*/
export function toSweptSubjects<Declared extends { readonly variants?: readonly object[] }>(
	declared: Declared
): readonly Omit<Declared, 'variants'>[] {
	if (!declared.variants) return [declared];
	const { variants, ...base } = declared;
	return [base, ...variants.map((variant) => ({ ...base, ...variant }))];
}
