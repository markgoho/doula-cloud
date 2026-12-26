<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { afterNavigate, goto, invalidate, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetch, apiFetchWithSession } from '#lib/api.js';
	import { readRoute, routeRequest } from '#lib/bffRoute.js';
	import { signOutTo } from '#lib/signOutTo.js';
	import { hasOtherStaff, isAmbientContractor, isOwnerOrAdmin, listEntryHref } from '#lib/roles.js';
	import { helpHref } from '#lib/helpPage.js';
	import { sendStaffFeedback } from '#lib/feedback.js';
	import { provideFeedback } from '#lib/feedbackContext.js';
	import { PRACTICE_SESSION_DEPENDENCY, practiceDetour } from '#lib/practiceSession.js';
	import { keepDeviceCopyCurrent, watchForSignal } from '#lib/deviceCopy.js';
	import { formatSavedAt } from '#lib/dates.js';
	import { signalState, turnPage } from '#lib/signalState.svelte.js';
	import { didSendUnsent, unsentState } from '#lib/unsentWrites.svelte.js';
	import { heldReadState } from '#lib/heldReads.svelte.js';
	import { rememberOwnPicture } from '#lib/personPictures.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import ArrivalNotice from '#lib/components/molecules/ArrivalNotice.svelte';
	import type { PracticeOption } from '#lib/components/molecules/PracticeSwitcher.svelte';
	import FindClient from '#lib/components/organisms/FindClient.svelte';
	import StaffFeedback from '#lib/components/organisms/StaffFeedback.svelte';
	import StaffShell, { type StaffNavItem } from '#lib/components/organisms/StaffShell.svelte';
	import { startHref } from './[practiceId]/clients/new/intake.js';
	import type { PracticeSession } from './[practiceId]/+layout.js';
	import type { Membership } from '#lib/landing.js';

	let { children } = $props();

	type StaffSession = {
		staffId: string;
		pictureVersion?: string;
		firstName: string;
		lastName: string;
		email: string;
		memberships: Membership[];
	};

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

	const copiedPracticeId = $derived(practiceSession?.practiceId);
	$effect(() => (copiedPracticeId === undefined ? undefined : keepDeviceCopyCurrent(copiedPracticeId)));

	// With no signal (#1931) the reads the app makes go on being answered from the
	// device; once it is back, the ones a route's `load` makes are made again here.
	const isWatching = $derived(signalState.isLost || unsentState.hasWaiting);
	$effect(() => (copiedPracticeId !== undefined && isWatching ? watchForSignal(copiedPracticeId) : undefined));
	// One written behind others that wait, while the service answers.
	$effect(() => {
		if (unsentState.kept > 0 && !untrack(() => signalState.isLost)) void untrack(() => didSendUnsent(apiFetch));
	});
	let returnsSeen = untrack(() => signalState.returns);
	$effect(() => {
		if (signalState.returns === returnsSeen) return;
		returnsSeen = signalState.returns;
		void untrack(() => invalidateAll());
		if (untrack(() => session) === undefined) void readWhoIAm();
	});
	const isFromDevice = $derived(signalState.hasAnswered);
	const savedAt = $derived(
		practiceSession === undefined || signalState.savedAt === undefined
			? ''
			: `Saved ${formatSavedAt(signalState.savedAt, practiceSession.timezone)}`
	);

	const isOnNotSent = $derived(page.url.pathname.endsWith('/not-sent'));
	const notSent = $derived(isOnNotSent || unsentState.count === 0 ? '' : `${unsentState.count} not sent yet`);

	let pathname = '';
	onMount(() => {
		pathname = location.pathname;
	});
	afterNavigate(() => {
		if (location.pathname !== pathname) turnPage(location.pathname);
		pathname = location.pathname;
		heldReadState.isOutOfDate = false;
	});

	onMount(() => void readWhoIAm());

	async function readWhoIAm() {
		// Who am I: the name and email the avatar menu shows, and the
		// Memberships the Practice switcher is built from. Free -- this is
		// the same endpoint login already calls to decide where to land.
		let sessionResponse: Response;
		try {
			sessionResponse = await apiFetchWithSession(...routeRequest('GET /api/staff/session', {}));
		} catch {
			return;
		}
		if (sessionResponse.ok) {
			session = await readRoute('GET /api/staff/session', sessionResponse);
			if (!session) return;
			unsentState.writer = { staffId: session.staffId, name: `${session.firstName} ${session.lastName}` };
			rememberOwnPicture(session.staffId, session.pictureVersion);
		}
	}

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
	const WAITS_FOR_A_CLIENT = new Set(['Clients', 'Schedule', 'On call', 'All Invoices', 'All Contracts', 'Offers']);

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
						daily('All Invoices', resolve('/practices/[practiceId]/invoices', { practiceId }), 'receipt')
					]
				: []),
			// `GET .../contracts` is `anyStaff`; only the void-requests queue is `ownerAndAdmin`.
			practiceOwn('All Contracts', listEntry(resolve('/practices/[practiceId]/contracts', { practiceId })), 'signature'),
			...(hasOtherStaff(practiceSession ?? {})
				? [practiceOwn('Offers', resolve('/practices/[practiceId]/offers', { practiceId }), 'handshake')]
				: []),
			...(isAdmin
				? [practiceOwn('Staff', resolve('/practices/[practiceId]/staff', { practiceId }), 'identification-card')]
				: []),
			practiceOwn('Settings', resolve('/practices/[practiceId]/settings', { practiceId }), 'gear')
		];
		// Overview is an exact match and every other section is a prefix, so
		// a Client's own screen still marks Clients as the current section.
		// An Engagement record is a Client's page, its Birth Plan page included,
		// and marks Clients wherever it was opened from.
		const isRecord = path.includes('/engagements/');
		const marked = items.map((item) => ({
			...item,
			current: isRecord ? item.label === 'Clients' : (item.current ?? path.startsWith(item.href.split('?', 1).join('')))
		}));
		/*
		 * #2183 (TB-G10): a Practice with no Client yet is offered only the
		 * sections that hold something before one exists -- Overview,
		 * Staff (the roster, TB-G7) and Settings (the setup, the Credits
		 * and the exit acts, TB-G2, TB-G5). The six that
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

	// Offered where the sections that wait for a Client are.
	const searched = $derived(navItems.length > 0 && practiceSession?.hasClients !== false ? practiceSession : undefined);

	let feedback = $state<StaffFeedback>();
	const openFeedback = () => feedback?.open();
	provideFeedback(openFeedback);
</script>

<Link href="#main" label="Skip to main content" variant="skip" />
<!--
	Rendered before the session lands, not after: the nav is the same width
	whatever it holds, so painting it immediately means the page beside it
	barely moves. The parts that need an answer from the BFF -- the person's
	name, the Practice's name, and the admin-only nav items -- arrive into a
	nav that is already there.
-->
{#snippet find()}
	{#if searched}
		{#key searched.practiceId}
			<FindClient practiceId={searched.practiceId} timeZone={searched.timezone} addHref={isContractor ? undefined : startHref(searched.practiceId, 'clients')} />
		{/key}
	{/if}
{/snippet}
<StaffShell
	{navItems}
	find={searched && find}
	{practices}
	currentPracticeId={practiceId ?? ''}
	firstName={session?.firstName ?? ''}
	lastName={session?.lastName ?? ''}
	pictureOf={session?.staffId}
	email={session?.email}
	accountHref={resolve('/(person)/account')}
	helpHref={helpHref(page, roles && { roles, isContractor, hasOtherStaff: practiceSession?.hasOtherStaff })}
	onOpenFeedback={openFeedback}
	signOut={() => signOutTo('/(signed-out)/login', { pushOwner: practiceId === undefined ? undefined : { practiceId } })}
>
	<!--
		Keyed on the Practice (#2272): a move from one Practice's screen to
		the same screen at another (the switcher's Overview to Overview)
		reuses the route's component, so a page whose reads run on mount
		kept the first Practice's Clients and activity under the second's
		name. A new Practice is a new page, mounted from nothing.
	-->
	<div>
		<div class="saved" class:is-shown={isFromDevice || notSent !== ''}>
			<span class="lost" aria-live="polite">{isFromDevice && signalState.isLost ? 'No signal' : ''}</span>
			{#if savedAt}<span>{savedAt}</span>{/if}
			{#if notSent && copiedPracticeId}
				<Link href={resolve('/practices/[practiceId]/not-sent', { practiceId: copiedPracticeId })} label={notSent} />
			{/if}
		</div>
		{#if heldReadState.isOutOfDate && !isFromDevice}
			<div class="out-of-date">
				<Notice variant="status" message="This page may be out of date. It couldn't be refreshed." />
			</div>
		{/if}
		{#if isSessionRefused}
			<stack-l class="session-refused" space="var(--space-related)">
				<Notice variant="error" message="We couldn't load this Practice's details." />
				<div>
					<Button label="Try again" variant="secondary" onClick={() => invalidate(PRACTICE_SESSION_DEPENDENCY)} />
				</div>
			</stack-l>
		{/if}
		<ArrivalNotice />
	</div>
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
		.saved.is-shown {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-1) var(--space-3);
			padding-block-start: var(--space-4);
			padding-inline: var(--page-gutter);
			color: var(--color-on-surface-muted);
			font-size: var(--text-body-sm-size);
			line-height: var(--text-body-sm-leading);
		}

		.lost {
			color: var(--color-on-surface);
			font-weight: var(--font-weight-semibold);
		}

		.session-refused,
		.out-of-date {
			padding-block-start: var(--space-section);
			padding-inline: var(--page-gutter);
		}
	}
</style>
