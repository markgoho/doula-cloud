<script lang="ts">
	/*
	 * #619, ADR-0026: the address she signs in with, and the way to change
	 * it, which is proved by a link sent to the new address.
	 *
	 * A summary, not a form (#2045): the address is one SummaryList row
	 * whose Change opens a question page of its own (./change), which
	 * sends the link and comes back here with a status Notice that says
	 * so. "Sign out of every device" is its own last section, apart from
	 * the row, because it is a separate act with no relation to the
	 * address. It was one FormPage whose second fieldset was the sign-out,
	 * so the "Send the link" button landed under the red one.
	 */
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { readRoute, routePath } from '#lib/bffRoute.js';
	import { connectionOr, SERVICE_PROBLEM } from '#lib/formErrors.js';
	import { takeOutcome } from '#lib/outcome.js';
	import { SIGN_OUT_OF_EVERY_DEVICE } from '#lib/signOut.js';
	import { signOutTo } from '#lib/signOutTo.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import WarningText from '#lib/components/atoms/WarningText.svelte';
	import ConfirmDialog from '#lib/components/molecules/ConfirmDialog.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import RecordDetail from '#lib/components/templates/RecordDetail.svelte';
	import { PageRead } from '#lib/pageRead.svelte.js';

	// Read while the page renders, before `goto` settles (#1710): what the
	// change question sent, said once.
	const outcome = takeOutcome(page.url);

	const address = new PageRead<string>({ hold: 'portal-sign-in-address', holdSearch: [] });

	// #618, ADR-0026: her own "sign out everywhere", a separate act from
	// the address change -- its own section, its own confirmation.
	let isSignOutEverywhereDialogOpen = $state(false);
	let isSigningOutEverywhere = $state(false);
	let signOutEverywhereError = $state('');

	// onMount, not $effect: this reads once, and an effect would re-run
	// every time the read changed state -- the sibling Notifications
	// screen loads its own state the same way.
	onMount(() =>
		address.load(async () => {
			const response = await apiFetchWithSession(routePath('GET /api/portal/session', {}));
			if (!response.ok) throw Object.assign(new Error(SERVICE_PROBLEM), { status: response.status });
			const session = await readRoute('GET /api/portal/session', response);
			return session.signInAddress;
		}, (error) => connectionOr(error, SERVICE_PROBLEM))
	);

	function askToSignOutEverywhere() {
		signOutEverywhereError = '';
		isSignOutEverywhereDialogOpen = true;
	}

	// Ends every session on every device, this one included (#618).
	async function handleSignOutEverywhere() {
		signOutEverywhereError = '';
		isSigningOutEverywhere = true;
		const ended = await signOutTo('/portal/(signed-out)/login', {
			pushOwner: page.data.supportAccess ? undefined : { engagementId: page.params.engagementId! },
			isLoadStale: true,
			act: SIGN_OUT_OF_EVERY_DEVICE
		});
		isSigningOutEverywhere = false;
		if (!ended.ok) {
			// Thrown so ConfirmDialog stays open and renders this inside
			// itself (#804), rather than closing over a failure she has had
			// no chance to read.
			signOutEverywhereError = ended.message;
			throw new Error(ended.message);
		}
	}
</script>

{#snippet summary()}
	<stack-l space="var(--space-3)">
		<SummaryList
			isBordered
			rows={[
				{
					label: 'Email you sign in with',
					value: address.value ?? '',
					changes: 'email you sign in with',
					href: resolve('/portal/(authenticated)/engagements/[engagementId]/sign-in-address/change', {
						engagementId: page.params.engagementId!
					})
				}
			]}
		>
			{#snippet action(row, describedBy)}
				<Link href={row.href} label="Change" {describedBy} />
			{/snippet}
		</SummaryList>
		{#if !page.data.supportAccess}
			<Text
				text="This is only for signing in. The contact details your doula has for you are separate."
				step="body-sm"
				tone="muted"
			/>
		{/if}
	</stack-l>
{/snippet}

{#snippet signOutEverywhere()}
	<WarningText
		message="You'll be signed out everywhere, including here. You can sign back in at any time."
	/>
	<Button
		type="button"
		label="Sign out of every device"
		variant="destructive"
		loading={isSigningOutEverywhere}
		onClick={askToSignOutEverywhere}
	/>
	<ConfirmDialog
		bind:open={isSignOutEverywhereDialogOpen}
		title="Sign out of every device"
		consequence={signOutEverywhereError
			? undefined
			: "You're signed out on every device immediately, including this one."}
		confirmLabel="Sign out of every device"
		error={signOutEverywhereError}
		onConfirm={handleSignOutEverywhere}
	/>
{/snippet}

<RecordDetail
	title="Email you sign in with"
	serviceName={page.data.practiceName}
	backHref={resolve('/portal/(authenticated)/engagements/[engagementId]/account', { engagementId: page.params.engagementId! })}
	backLabel="Account"
	{outcome}
	{summary}
	sections={[{ heading: 'Sign out of every device', content: signOutEverywhere }]}
	read={address.frame('Loading your email address')}
/>
