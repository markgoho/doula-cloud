<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import { afterNavigate, goto, invalidate, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetch, apiFetchWithSession } from '#lib/api.js';
	import { readRoute, routeRequest } from '#lib/bffRoute.js';
	import { signOutTo } from '#lib/signOutTo.js';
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
	import StaffFrame, { type StaffPerson } from '../StaffFrame.svelte';
	import type { PracticeSession } from './[practiceId]/+layout.js';

	let { children } = $props();

	let session = $state<StaffPerson | undefined>();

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
</script>

<StaffFrame
	{practiceId}
	{practiceSession}
	person={session}
	screenPractice={{ practiceId, practiceName: practiceSession?.practiceName, roles: practiceSession?.roles }}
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
</StaffFrame>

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
