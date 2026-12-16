<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { afterNavigate, goto, invalidate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetch, apiFetchWithSession } from '#lib/api.js';
	import {
		practicePushSubscriptionsPath,
		unregisterPushSubscription
	} from '#lib/pushRegistration.js';
	import { recordOrigin } from '#lib/recordOrigin.svelte.js';
	import { signOutOfSession, type SignOutOutcome } from '#lib/signOut.js';
	import { hasOtherStaff, isAmbientContractor, isOwnerOrAdmin, listEntryHref } from '#lib/roles.js';
	import { sendStaffFeedback } from '#lib/feedback.js';
	import { PRACTICE_SESSION_DEPENDENCY, practiceDetour } from '#lib/practiceSession.js';
	import { heldReadState } from '#lib/heldReads.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import type { PracticeOption } from '#lib/components/molecules/PracticeSwitcher.svelte';
	import StaffFeedback from '#lib/components/organisms/StaffFeedback.svelte';
	import StaffShell, { type StaffNavItem } from '#lib/components/organisms/StaffShell.svelte';
	import type { PracticeSession } from './[practiceId]/+layout.js';
	import type { Membership } from '#lib/landing.js';

	let { children } = $props();

	type StaffSession = { firstName: string; lastName: string; email: string; memberships: Membership[] };

	let session = $state<StaffSession | undefined>();

	const practiceId = $derived(page.params.practiceId);

	// What I am *here* -- resolved once by practices/[practiceId]/+layout.ts
	// (#835) and read off page.data, never fetched again here. A role is
	// held at a Practice, not by a person: the same account is an Owner at
	// one agency and a contractor Doula at the next, which is why this is
	// separate from the who-am-I session below.
	const practiceSession = $derived((page.data as { session?: PracticeSession }).session);
	const isSessionRefused = $derived((page.data as { sessionRefused?: true }).sessionRefused === true);

	// The list a record was reached from is forgotten once the reader leaves
	// the record, so a later record reached another way marks Clients.
	// The Practice session is read once per Practice (#3603): again after any write, which may change it,
	// and a move inside it is checked here.
	let writesSeen = untrack(() => heldReadState.writes);
	$effect(() => {
		const writes = heldReadState.writes;
		if (writes === writesSeen) return;
		writesSeen = writes;
		void untrack(() => invalidate(PRACTICE_SESSION_DEPENDENCY));
	});
	$effect(() => {
		if (practiceSession === undefined || practiceId === undefined) return;
		const detour = practiceDetour(practiceId, page.url.pathname, practiceSession);
		if (detour !== undefined) void goto(detour, { replaceState: true });
	});

	afterNavigate(({ to }) => {
		heldReadState.isOutOfDate = false;
		if (!to?.url.pathname.includes('/engagements/')) recordOrigin.list = undefined;
	});

	onMount(async () => {
		// Who am I: the name and email the avatar menu shows, and the
		// Memberships the Practice switcher is built from. Free -- this is
		// the same endpoint login already calls to decide where to land.
		const sessionResponse = await apiFetchWithSession('/api/staff/session');
		if (sessionResponse.ok) session = await sessionResponse.json();
	});

	/*
	 * The drawing (#431) shows an Owner's bar, with all its sections --
	 * seven since #265 added Invoices. `GET .../billing` and `GET .../staff`
	 * are `ownerAndAdmin` on the BFF, so offering a Doula those would be a promise the endpoint
	 * refuses; `GET .../invoices` refuses only a plain contractor Doula
	 * (ADR-0008, #2846). Same rule #423 applied to the landing page's rail
	 * -- ask only for what the caller's role can be served.
	 */
	// The sections that can only be empty while the Practice has no
	// Client (#2183), keyed on the label every one of them already has.
	const WAITS_FOR_A_CLIENT = new Set(['Clients', 'Schedule', 'On call', 'Invoices', 'Contracts', 'Offers']);

	// A URL that matches no route never runs [practiceId]/+layout.ts, so a
	// Page not found has no Practice session; the Membership's roles keep
	// its bar the one every other page of the Practice draws.
	const roles = $derived(
		practiceSession?.roles ?? session?.memberships.find((membership) => membership.practiceId === practiceId)?.roles
	);
	const isAdmin = $derived(roles !== undefined && isOwnerOrAdmin({ roles }));
	const isContractor = $derived(
		practiceSession?.isContractor ??
			session?.memberships.find((membership) => membership.practiceId === practiceId)?.employmentType === 'contractor'
	);
	const canReadInvoices = $derived(roles !== undefined && !isAmbientContractor({ roles, isContractor }));
	const listEntry = (path: string) =>
		roles === undefined
			? path
			: listEntryHref(path, { roles, isContractor, hasOtherDoulas: practiceSession?.hasOtherDoulas });

	const navItems = $derived.by((): StaffNavItem[] => {
		if (practiceId === undefined) return [];
		// #1549: while her Practice waits on her agreement, every section
		// would only send her back to the agreement screen, so the bar
		// offers none of them.
		if ((practiceSession?.agreementDue?.length ?? 0) > 0) return [];
		const path = page.url.pathname;
		const overview = resolve('/practices/[practiceId]', { practiceId });
		const daily = (label: string, href: string, icon: StaffNavItem['icon'], isCurrent?: boolean) => ({
			label,
			href,
			icon,
			current: isCurrent,
			group: 'daily' as const
		});
		const practiceOwn = (label: string, href: string, icon: StaffNavItem['icon']) => ({
			label,
			href,
			icon,
			current: undefined,
			group: 'practice' as const
		});
		const items = [
			daily('Overview', overview, 'house', path === overview),
			daily('Clients', listEntry(resolve('/practices/[practiceId]/clients', { practiceId })), 'users'),
			// Who is on call (#1093). Outside the admin block: `GET
			// .../on-call` is `anyStaff`, and a contractor Doula gets the
			// births she is on rather than a refusal, so offering it to
			// every role is a promise the endpoint keeps.
			daily('On call', listEntry(resolve('/practices/[practiceId]/on-call', { practiceId })), 'phone-call'),
			// The Practice-wide schedule (#263), outside the admin block for
			// the same reason: `GET .../visits` is `anyStaff`, ADR-0008's
			// Engagements/Visits/Messages row.
			daily('Schedule', listEntry(resolve('/practices/[practiceId]/schedule', { practiceId })), 'calendar-blank'),
			...(canReadInvoices
				? [
						// Every Staff member but a plain contractor Doula: `GET
						// .../invoices` is `NotAmbientContractor`, and ADR-0008
						// lets an employed Doula read Invoice history (#2846).
						daily('Invoices', resolve('/practices/[practiceId]/invoices', { practiceId }), 'receipt')
					]
				: []),
			// `GET .../contracts` is `anyStaff`; only the void-requests queue is `ownerAndAdmin`.
			practiceOwn('Contracts', listEntry(resolve('/practices/[practiceId]/contracts', { practiceId })), 'signature'),
			...(hasOtherStaff(practiceSession ?? {})
				? [practiceOwn('Offers', resolve('/practices/[practiceId]/offers', { practiceId }), 'handshake')]
				: []),
			...(isAdmin
				? [
						practiceOwn('Staff', resolve('/practices/[practiceId]/staff', { practiceId }), 'identification-card'),
						// Labeled Credits, not Billing (#256): the route stays
						// `/billing` on purpose (ADR-0032), and `GET .../billing`
						// is `ownerAndAdmin` (the Credit balance is Owner and
						// Admin only, ADR-0008).
						practiceOwn('Credits', resolve('/practices/[practiceId]/billing', { practiceId }), 'coins')
					]
				: []),
			practiceOwn('Settings', resolve('/practices/[practiceId]/settings', { practiceId }), 'gear')
		];
		// Overview is an exact match and every other section is a prefix, so
		// a Client's own screen still marks Clients as the current section.
		// An Engagement record, its Birth Plan page included, marks the list it
		// was reached from, Clients by default (#2755).
		const isRecord = path.includes('/engagements/');
		const originLabels = { schedule: 'Schedule', invoices: 'Invoices', 'on-call': 'On call', contracts: 'Contracts' };
		const originLabel = recordOrigin.list ? originLabels[recordOrigin.list] : 'Clients';
		const recordList = items.some((item) => item.label === originLabel) ? originLabel : 'Clients';
		const marked = items.map((item) => ({
			...item,
			current: isRecord ? item.label === recordList : (item.current ?? path.startsWith(item.href.split('?', 1)[0]))
		}));
		/*
		 * #2183 (TB-G10): a Practice with no Client yet is offered only the
		 * sections that hold something before one exists -- Overview,
		 * Credits (what a Credit costs, TB-G2), Staff (the roster, TB-G7)
		 * and Settings (the setup and the exit acts, TB-G5). The six that
		 * list the Practice's work with Clients would each open an empty
		 * list, and with them the first screen offered thirteen decisions
		 * against a budget of five (the top bar's destinations and the one
		 * way forward, **Add your first Client**). One threshold, the first
		 * Client, the same fact Overview's empty state switches on: a rule
		 * per section would keep Schedule and Contracts hidden just as she
		 * adds a first Client to see them. Only `false` narrows the bar, so
		 * a session that has not said keeps every section. A section she is
		 * inside is drawn anyway, marked current, so the bar always shows
		 * where she is (the first Client's own intake is under Clients).
		 */
		if (practiceSession?.hasClients !== false) return marked;
		return marked.filter((item) => item.current || !WAITS_FOR_A_CLIENT.has(item.label));
	});

	const practices = $derived.by((): PracticeOption[] =>
		(session?.memberships ?? []).map((membership) => ({
			...membership,
			href: resolve('/practices/[practiceId]', { practiceId: membership.practiceId })
		}))
	);

	function pushUnsubscribeURL(): string | undefined {
		return practiceId === undefined ? undefined : practicePushSubscriptionsPath(practiceId);
	}

	let feedback = $state<StaffFeedback>();

	async function handleSignOut(): Promise<SignOutOutcome> {
		const outcome = await signOutOfSession({
			// Every authenticated Staff screen sits under
			// practices/[practiceId], so the push unregister endpoint gets its
			// scope straight off the route; a screen without one skips the
			// unregister rather than blocking sign-out (#152).
			unsubscribeURL: pushUnsubscribeURL(),
			// apiFetch, not apiFetchWithSession: that helper's 401 handling
			// would navigate to the login screen on a failure sign-out is
			// supposed to report in place, and an end-session request that has
			// already cleared the cookie must not read as an expired session.
			fetcher: apiFetch,
			unregisterPush: unregisterPushSubscription
		});
		if (outcome.ok) await goto(resolve('/(signed-out)/login'));
		return outcome;
	}
</script>

<Link href="#main" label="Skip to main content" variant="skip" />
<!--
	Rendered before the session lands, not after: the nav is the same width
	whatever it holds, so painting it immediately means the page beside it
	barely moves. The parts that need an answer from the BFF -- the person's
	name, the Practice's name, and the admin-only nav items -- arrive into a
	nav that is already there.
-->
<StaffShell
	{navItems}
	{practices}
	currentPracticeId={practiceId ?? ''}
	firstName={session?.firstName ?? ''}
	lastName={session?.lastName ?? ''}
	email={session?.email}
	accountHref={resolve('/(person)/account')}
	onOpenFeedback={() => feedback?.open()}
	signOut={handleSignOut}
	isRefreshing={heldReadState.refreshing > 0}
>
	<!--
		Keyed on the Practice (#2272): a move from one Practice's screen to
		the same screen at another (the switcher's Overview to Overview)
		reuses the route's component, so a page whose reads run on mount
		kept the first Practice's Clients and activity under the second's
		name. A new Practice is a new page, mounted from nothing.
	-->
	{#if heldReadState.isOutOfDate}
		<div class="out-of-date">
			<Notice variant="status" message="This page may be out of date. It could not be refreshed." />
		</div>
	{/if}
	{#if isSessionRefused}
		<stack-l class="session-refused" space="var(--space-related)">
			<Notice variant="error" message="We could not load this Practice's details." />
			<div>
				<Button label="Try again" variant="secondary" onClick={() => invalidate(PRACTICE_SESSION_DEPENDENCY)} />
			</div>
		</stack-l>
	{/if}
	{#key practiceId}
		{@render children()}
	{/key}
</StaffShell>
<!--
	Keyed on the path (#1527): this layout persists across every
	navigation inside practices/[practiceId] (Clients to Schedule never
	remounts it), so without this a Feedback draft, an open drawer or a
	just-sent Notice would silently follow a person from one screen to
	the next. A navigation is "leaving the screen", and StaffFeedback's
	own doc comment is why remounting is what that AC asks for.
-->
{#key page.url.pathname}
	<StaffFeedback
		bind:this={feedback}
		email={session?.email ?? ''}
		practiceName={practiceSession?.practiceName}
		roles={practiceSession?.roles}
		onSend={(input) => sendStaffFeedback(apiFetchWithSession, { ...input, practiceId })}
	/>
{/key}

<style>
	@layer components {
		.session-refused,
		.out-of-date {
			padding-block-start: var(--space-section);
			padding-inline: var(--page-gutter);
		}
	}
</style>
