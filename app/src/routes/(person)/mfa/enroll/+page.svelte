<script lang="ts">
	/*
	 * TOTP enrollment (#606). Reached two ways: driven here by
	 * `apiFetchWithSession`'s `MFA_REQUIRED` redirect (#lib/api.js), with
	 * `returnTo` naming the Practice-scoped page that refused her, or from a
	 * screen whose act needs it (`SecondFactorNeeded`). Your account opens the
	 * same steps (`TwoFactorSetup`) in a drawer of its own.
	 *
	 * The shell around it is the `(person)` group's. It keeps the nav of the
	 * Practice she came from, and draws none for a session that Practice
	 * refuses until she enrolls.
	 */
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { gotoWithArrival } from '#lib/outcome.js';
	import { readReturnTo } from '#lib/returnTo.js';
	import { FormSubmission } from '#lib/formSubmission.svelte.js';
	import type { SessionInfo } from '#lib/landing.js';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import TwoFactorSetup from '#lib/components/organisms/TwoFactorSetup.svelte';
	import EntryPage from '#lib/components/templates/EntryPage.svelte';
	import { loadAccountSession, resetAccountSession } from '../../session.svelte.js';

	const cancelHref = $derived(readReturnTo(page.url) ?? resolve('/(signed-out)'));
	const submission = new FormSubmission();
	let step = $state<'password' | 'verify-email' | 'setup' | 'confirm-sign-out'>('password');
	let session: SessionInfo | undefined;

	// The layout's own read, shared with it. A session that has ended is
	// already on its way to the sign-in page, so only another refusal is sent.
	async function readSession(): Promise<SessionInfo | undefined> {
		let isSignedOut = false;
		try {
			const result = await loadAccountSession();
			if (result.ok) {
				session = result.session;
				return session;
			}
			({ isSignedOut } = result);
		} catch {
			// A read that never answered goes to the sign-in page too.
		}
		if (!isSignedOut) await goto(resolve('/(signed-out)/login'));
		return undefined;
	}

	// SvelteKit 3's `goto` rejects a path that no route answers, where
	// SvelteKit 2 rendered the 404 page. `returnTo` comes off the URL, so a
	// stale or hand-edited one must not leave a person who has just enrolled
	// on this screen with a failure: it lands on the root, as no `returnTo`
	// does.
	async function landAfterEnrollment(): Promise<void> {
		// Your account draws from the same read, and it has just changed.
		resetAccountSession();
		const returnTo = readReturnTo(page.url);
		const arrival = session?.soleOwner
			? 'Two-factor authentication is on. Next, get your recovery codes from Your account.'
			: 'Two-factor authentication is on.';
		if (returnTo) {
			try {
				await gotoWithArrival(returnTo, arrival);
				return;
			} catch {
				// Falls through to the root.
			}
		}
		await gotoWithArrival(resolve('/(signed-out)'), arrival);
	}
</script>

{#snippet errorSummary()}
	<ErrorSummary errors={submission.errors} />
{/snippet}

{#snippet content()}
	<TwoFactorSetup {readSession} {submission} bind:step {cancelHref} onEnrolled={landAfterEnrollment} />
{/snippet}

<EntryPage
	title="Set up two-factor authentication"
	lede={step === 'password' ? 'Each time you sign in, you enter your password and then a code from your phone.' : undefined}
	errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
	{content}
/>
