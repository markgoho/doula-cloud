<script lang="ts">
	/*
	 * A person a Client invited opens the link (#4243, ADR-0083). The page
	 * spends nothing until Continue, as the Client's own invite does
	 * (ADR-0026). A browser holds one portal session, so it says first what
	 * Continue costs the Client who opens the link in their own browser.
	 */
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { readRoute } from '#lib/bffRoute.js';
	import { openEmailedLink } from '#lib/emailedLink.svelte.js';
	import { LINK_EXPIRED_OR_USED, refusalMessage, refusalOrConfirmable } from '#lib/formErrors.js';
	import { FormSubmission, orServiceProblem } from '#lib/formSubmission.svelte.js';
	import { postContinue } from '#lib/portalContinue.js';
	import Text from '#lib/components/atoms/Text.svelte';
	import ContinueWithWarning from '#lib/components/molecules/ContinueWithWarning.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import UnusableLink, { type UnusableLinkNext } from '#lib/components/molecules/UnusableLink.svelte';
	import EntryPage from '#lib/components/templates/EntryPage.svelte';

	const ACCEPT = 'POST /api/portal/support-person/accept' as const;
	const ASK_AGAIN: UnusableLinkNext = { text: 'Ask the person who invited you to send a new one.' };

	const link = openEmailedLink();
	const submission = new FormSubmission();

	let signOutWarning = $state<string | undefined>();
	let refused = $state<{ message: string; next: UnusableLinkNext }>();

	async function handleContinue() {
		await submission.run(async () => {
			const response = await postContinue(ACCEPT, { inviteToken: link.token }, !!signOutWarning);
			if (await link.isRefused(response)) {
				// The Client pressed Continue on the invite they sent.
				refused =
					response.status === 409
						? { message: await refusalMessage(response), next: { label: 'Sign in', href: resolve('/portal/(signed-out)/login') } }
						: { message: LINK_EXPIRED_OR_USED, next: ASK_AGAIN };
				return;
			}
			if (!response.ok) {
				const refusal = await refusalOrConfirmable(response);
				if (refusal.kind !== 'confirmable') return refusal.errors;
				signOutWarning = refusal.message;
				return;
			}
			link.forget();
			const { engagementId } = await readRoute(ACCEPT, response);
			await goto(resolve('/portal/(authenticated)/engagements/[engagementId]', { engagementId }));
		}, orServiceProblem);
	}
</script>

{#snippet errorSummary()}
	<ErrorSummary errors={submission.errors} />
{/snippet}

{#snippet content()}
	{#if !link.token}
		<UnusableLink message={link.noTokenMessage} next={ASK_AGAIN} />
	{:else if refused}
		<UnusableLink message={refused.message} next={refused.next} isFocusedOnAppear />
	{:else}
		<Text text="Did you send this invite? Continuing here signs you out." />
		<ContinueWithWarning warning={signOutWarning} loading={submission.isSubmitting} onClick={handleContinue} />
	{/if}
{/snippet}

<EntryPage
	title="Accept your invite"
	lede={link.token && !refused ? 'Someone shared their care with you.' : undefined}
	errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
	{content}
/>
