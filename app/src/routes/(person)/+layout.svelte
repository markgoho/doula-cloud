<script lang="ts">
	/*
	 * The shell for a signed-in Staff screen that belongs to the person
	 * and to no Practice: `/account`. It was `account/+layout.svelte`
	 * until a second consumer arrived (#1526, since moved to ops).
	 *
	 * The account route's own shell (#484). It sits above the
	 * Practice-scoped tree and inherits only the bare root layout, so
	 * before this it was the one authenticated Staff screen with no skip
	 * link, bar or `<main>` landmark at all -- this supplies exactly that,
	 * matching every other authenticated Staff route.
	 *
	 * Grown here rather than folded into a shared `(staff)` group with
	 * practices/+layout.svelte: that layout's own session read is a
	 * second, un-memoized `/api/staff/session` fetch, separate from
	 * loadAccountSession() below -- sharing the layout file would mean
	 * either paying for both fetches on every /account visit, or
	 * reworking that layout's session handling to share
	 * session.svelte.ts's memoization for a route it does not otherwise
	 * touch. Reading `loadAccountSession()`'s existing session for the
	 * bar keeps /account's one fetch its own.
	 *
	 * The bar's own content, with no Practice in this route: `navItems`
	 * is empty, because every nav item StaffTopBar offers is a
	 * Practice-scoped section (Clients, Invoices, ...) and /account is
	 * scoped to the person, not a Practice (#437) -- there is no
	 * Practice-scoped destination to offer here. `practices` is empty
	 * too: Your account's Back link is the way to her Practice (#2044),
	 * and PracticeSwitcher only ever renders once its
	 * `currentPracticeId` matches one of its options, and /account has
	 * no current Practice to match -- a second, always-empty copy of
	 * that list would cost a render and carry nothing. The avatar stays:
	 * it is the only door back to /account itself (#452), so sign-out
	 * has to work from inside /account too, and it never carries a
	 * push-unregister scope here, the same no-Practice case
	 * practices-layout.svelte.spec.ts already covers for that layout.
	 *
	 * Under the bar's 57.5rem floor, where the nav and the switcher move
	 * into a sheet, the sheet drops its whole Practice block rather than
	 * printing a heading over the empty switcher slot (#673) -- so an empty
	 * `practices` here costs nothing on a narrow screen either.
	 *
	 * loadAccountSession() memoizes the fetch this layout and +page.svelte
	 * both need, so mounting together on every visit to /account costs one
	 * request, not two.
	 */
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetch, apiFetchWithSession } from '#lib/api.js';
	import { sendStaffFeedback } from '#lib/feedback.js';
	import { unregisterPushSubscription } from '#lib/pushRegistration.js';
	import { signOutOfSession, type SignOutOutcome } from '#lib/signOut.js';
	import Link from '#lib/components/atoms/Link.svelte';
	import StaffFeedback from '#lib/components/organisms/StaffFeedback.svelte';
	import StaffTopBar from '#lib/components/organisms/StaffTopBar.svelte';
	import { loadAccountSession } from './session.svelte.js';

	let { children } = $props();

	let firstName = $state('');
	let lastName = $state('');
	let email = $state<string | undefined>();

	/*
	 * An effect, not onMount (#2044): the memo is `$state`, so a save on
	 * one of Your account's question pages that forgets it (see
	 * `resetAccountSession`) runs this again, and the bar names her by
	 * the name she has just saved rather than the one she arrived with.
	 */
	$effect(() => {
		void loadAccountSession().then((result) => {
			if (!result.ok) return;
			firstName = result.session.firstName;
			lastName = result.session.lastName;
			email = result.session.email;
		});
	});

	let feedback = $state<StaffFeedback>();

	async function handleSignOut(): Promise<SignOutOutcome> {
		const outcome = await signOutOfSession({
			// /account never carries a Practice, so there is no push
			// subscription scope to unregister here (contrast
			// practices/+layout.svelte's pushUnsubscribeURL()).
			unsubscribeURL: undefined,
			fetcher: apiFetch,
			unregisterPush: unregisterPushSubscription
		});
		if (outcome.ok) await goto(resolve('/(signed-out)/login'));
		return outcome;
	}
</script>

<Link href="#main" label="Skip to main content" variant="skip" />
<!--
	Rendered before the session lands, same as practices/+layout.svelte's
	own bar: it is 60px whatever it holds until a long Practice name wraps
	(#1573), and this bar names no Practice, so painting it immediately
	means the page below never moves.
-->
<StaffTopBar
	navItems={[]}
	practices={[]}
	currentPracticeId=""
	{firstName}
	{lastName}
	{email}
	accountHref={resolve('/(person)/account')}
	onOpenFeedback={() => feedback?.open()}
	signOut={handleSignOut}
/>
<!-- Keyed on the path, matching practices/+layout.svelte's own reason
     (#1527): /account has no child route today, but this stays correct
     if one is ever added under it. -->
{#key page.url.pathname}
	<StaffFeedback
		bind:this={feedback}
		email={email ?? ''}
		onSend={(input) => sendStaffFeedback(apiFetchWithSession, input)}
	/>
{/key}
<main id="main" tabindex="-1">
	{@render children()}
</main>

<style>
	@layer components {
		/* The Staff edge, as practices/+layout.svelte sets it: these are
		   Staff screens under the same top bar. */
		main {
			--page-column-margin-inline: 0;
		}
	}
</style>
