<script lang="ts">
	import { onMount } from 'svelte';
	import { goto, refreshAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { heldReadState } from '#lib/heldReads.svelte.js';
	import { apiFetch, apiFetchWithSession } from '#lib/api.js';
	import {
		registerPushSubscriptionIfEnabled,
		unregisterPushSubscription
	} from '#lib/pushRegistration.js';
	import { apiBaseURL } from '#lib/api.js';
import { readRoute, routeRequest } from '#lib/bffRoute.js';
	import { signOutOfSession, type SignOutOutcome } from '#lib/signOut.js';
	import { engagementLabel } from '#lib/clientRegister.js';
	import { sendPortalFeedback } from '#lib/feedback.js';
	import { SHARE_CARE_HEADING, careTitle, isOpenWhenShared } from '#lib/sharedCare.js';
	import type { PortalSupportAccess } from '#lib/bff.generated.js';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import PortalFeedback from '#lib/components/organisms/PortalFeedback.svelte';
	import PortalShell, { type PortalNavItem } from '#lib/components/organisms/PortalShell.svelte';
	import ErrorPage from '#lib/components/templates/ErrorPage.svelte';

	let { children } = $props();

	// Plain credentialed fetch rather than apiFetchWithSession: that
	// helper's own 401 handling would sign the person out on a failure the
	// best-effort push-registration call below is supposed to swallow
	// silently.
	function credentialedFetch(path: string, init?: RequestInit) {
		return fetch(apiBaseURL() + path, { ...init, credentials: 'include' });
	}

	/*
	 * The Practice's name is the portal's identity (#431), so the bar used
	 * to wait on an onMount fetch to draw it -- the same flash #487 exists
	 * to remove from the tab title. `engagements/[engagementId]/+layout.ts`
	 * now loads it before first paint, so it is read here instead.
	 */
	const detail = $derived(
		page.data as {
			practiceName?: string;
			clientName?: string;
			createdAt?: string;
			practiceTimezone?: string;
			offersBirthPlan?: boolean;
			supportAccess?: PortalSupportAccess;
		}
	);

	const engagementId = $derived(page.params.engagementId!);
	const access = $derived(detail.supportAccess);
	const hub = $derived(resolve('/portal/(authenticated)/engagements/[engagementId]', { engagementId }));
	const isClosed = $derived(
		access !== undefined && !isOpenWhenShared(page.url.pathname.slice(hub.length), access)
	);

	// The Portal Account's own sign-in address (#1528), for the Feedback
	// Notice's "will email you at {email}" -- no load already carries it
	// (EngagementIdentity doesn't), so this reads it the same way
	// sign-in-address/+page.svelte reads its own current address. Best
	// effort: a failed read leaves the Notice naming no address rather
	// than blocking the screen on it.
	let signInAddress = $state('');

	async function loadSignInAddress(): Promise<void> {
		try {
			const response = await apiFetchWithSession(...routeRequest('GET /api/portal/session', {}));
			if (!response.ok) return;
			const session = await readRoute('GET /api/portal/session', response);
			signInAddress = session.signInAddress;
		} catch {
			// Best effort -- see the doc comment above.
		}
	}

	// #310: the persistent way back to the portal root reads as the same
	// words the root list and the login/accept-invite choosers use --
	// engagementLabel, one function, so all of them agree. `detail` is
	// only ever both fields or neither (`EngagementIdentity`'s load
	// resolves the whole object or the route errors/redirects first), so
	// this falls back to an empty string in the one state that reaches
	// it unresolved (`still draws the bar when the Practice's identity is
	// not yet known`, portal-authenticated-layout.svelte.spec.ts) rather
	// than calling `engagementLabel` on data that hasn't arrived.
	const switcherLabel = $derived(
		detail.practiceName && detail.createdAt && detail.practiceTimezone
			? engagementLabel(
					{ practiceName: detail.practiceName, createdAt: detail.createdAt },
					detail.practiceTimezone
				)
			: (detail.practiceName ?? '')
	);

	$effect(() => {
		void page.url.pathname;
		heldReadState.isOutOfDate = false;
	});

	onMount(() => {
		// Push registration lives here rather than on the hub page (#61's
		// "once per device after login"). It used to sit on the hub, which
		// stopped being the only authenticated portal screen the moment
		// Messages became its own route -- a person who lands straight on
		// her Contract should still be registered.
		//
		// registerPushSubscriptionIfEnabled (#303) consults the durable
		// preference first: a Client who has never visited the notification
		// settings screen, or who has turned push off there, must never see
		// the browser's own permission prompt fire on a bare page load --
		// only that screen's explicit "Turn on" action does that.
		//
		// Fire-and-forget -- see credentialedFetch's own doc comment above.
		// A person the care is shared with is sent no notification (ADR-0083).
		if (!access) void registerPushSubscriptionIfEnabled(engagementId, credentialedFetch);
		void loadSignInAddress();
	});

	// Three places are in the phone's bar and the rest are behind More, so
	// six places fit at 320px. Contract and Birth plan stay a tap away: what
	// needs her in either is on Your care.
	const navItems = $derived.by((): PortalNavItem[] => {
		const path = page.url.pathname;
		const items = [
			{ label: careTitle(detail), href: hub, icon: 'hand-heart' as const, isInBar: true },
			{
				label: 'Messages',
				href: resolve('/portal/(authenticated)/engagements/[engagementId]/messages', {
					engagementId
				}),
				icon: 'chat-circle' as const,
				isInBar: true
			},
			// ADR-0015's standing rule, resolved server-side and handed here
			// as one answer: a Birth Plan is offered where the Engagement's
			// kind calls for one (#311) and the Engagement has a living or
			// expected baby (#294). A postpartum-only Engagement, and one
			// whose pregnancy ended, both offer no Birth Plan anywhere in
			// the portal -- this nav item included, and dropped from the
			// list rather than disabled, so the focus order stays whole.
			...(detail.offersBirthPlan
				? [
						{
							label: 'Birth plan',
							href: resolve('/portal/(authenticated)/engagements/[engagementId]/birth-plan', {
								engagementId
							}),
							icon: 'file-text' as const,
							isInBar: false
						}
					]
				: []),
			{
				label: 'Contract',
				href: resolve('/portal/(authenticated)/engagements/[engagementId]/contract', {
					engagementId
				}),
				icon: 'signature' as const,
				isInBar: false
			},
			{
				label: 'Invoices',
				href: resolve('/portal/(authenticated)/engagements/[engagementId]/invoices', {
					engagementId
				}),
				icon: 'receipt' as const,
				isInBar: true
			},
			{
				label: 'Notifications',
				href: resolve('/portal/(authenticated)/engagements/[engagementId]/notifications', {
					engagementId
				}),
				icon: 'tray' as const,
				isInBar: false
			},
			{
				label: SHARE_CARE_HEADING,
				href: resolve('/portal/(authenticated)/engagements/[engagementId]/share-care', {
					engagementId
				}),
				icon: 'user-plus' as const,
				isInBar: false
			}
		];
		const open = access ? items.filter((item) => isOpenWhenShared(item.href.slice(hub.length), access)) : items;
		return open.map((item) => ({
			...item,
			isInBar: item.isInBar || access !== undefined,
			current: item.href === hub ? path === hub : path.startsWith(item.href)
		}));
	});

	let feedback = $state<PortalFeedback>();

	async function handleSignOut(): Promise<SignOutOutcome> {
		const outcome = await signOutOfSession({
			// Unconditional, unlike the Staff layout's: every authenticated
			// portal screen sits under engagements/[engagementId], so the
			// Engagement-scoped unregister endpoint always has its scope off
			// the route -- there is no scope-less screen to guard against.
			pushOwner: access ? undefined : { engagementId },
			// apiFetch, not apiFetchWithSession: that helper's 401 handling
			// would navigate to the login screen on a failure sign-out is
			// supposed to report in place, and an end-session request that has
			// already cleared the cookie must not read as an expired session.
			fetcher: apiFetch,
			unregisterPush: unregisterPushSubscription
		});
		// The portal login screen, not the Staff one: a Client sent to
		// /login would be shown a door that is not theirs (#153).
		if (outcome.ok) {
			// engagements/[engagementId]/+layout.ts's load result is keyed on
			// params alone (#487), so pressing Back to the exact URL it last
			// resolved for would otherwise reuse that stale, still-signed-in
			// data instead of re-checking the session -- SvelteKit skips a
			// rerun when nothing it tracks has changed, and signing out
			// changes nothing it tracks. `refreshAll` marks it (and every
			// other active load) stale, so the next visit -- Back included --
			// re-fetches and hits the same 401 the page's own reads already
			// bounce on.
			await refreshAll();
			await goto(resolve('/portal/(signed-out)/login'));
		}
		return outcome;
	}
</script>

<Link href="#main" label="Skip to main content" variant="skip" />
<!-- #1558: the same footer, in the same place, as the signed-out Portal screens, drawn by the shell. -->
<PortalShell
	practiceName={detail?.practiceName ?? ''}
	{switcherLabel}
	{navItems}
	navLabel={careTitle(detail)}
	name={access?.name ?? detail?.clientName ?? ''}
	accountHref={resolve('/portal/(authenticated)/engagements/[engagementId]/sign-in-address', {
		engagementId
	})}
	onOpenFeedback={() => feedback?.open()}
	signOut={handleSignOut}
>
	{#if heldReadState.isOutOfDate}
		<div class="out-of-date">
			<Notice variant="status" message="This page may be out of date. It could not be refreshed." />
		</div>
	{/if}
	{#if isClosed}
		<ErrorPage kind="notFound" wayOutHref={hub} wayOutLabel="Go to {careTitle(detail)}" />
	{:else}
		{@render children()}
	{/if}
</PortalShell>
<!--
	Keyed on the path (#1528, matching practices/+layout.svelte's own
	reason, #1527): this layout persists across every navigation inside
	engagements/[engagementId] (Contract to Messages never remounts it),
	so without this a Feedback draft, an open drawer or a just-sent Notice
	would silently follow a person from one screen to the next. A
	navigation is "leaving the screen", and PortalFeedback's own doc
	comment is why remounting is what that AC asks for. It follows the
	shell so its drawer paints over it.
-->
{#key page.url.pathname}
	<PortalFeedback
		bind:this={feedback}
		email={signInAddress}
		practiceName={detail.practiceName}
		onSend={(input) => sendPortalFeedback(apiFetchWithSession, access ? input : { ...input, engagementId })}
	/>
{/key}

<style>
	.out-of-date {
		padding-block-start: var(--space-3);
		padding-inline: var(--page-gutter);
	}
</style>
