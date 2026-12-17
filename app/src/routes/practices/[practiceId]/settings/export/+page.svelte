<script lang="ts">
	/*
	 * Download your data (#288, #3617): the whole Practice as one file. A
	 * download the browser fetches on its own, so the BFF's own address
	 * rather than resolve(). The BFF refuses it without a second factor
	 * (#1532), so without one the page says what it needs in place of a link
	 * that would land on the BFF's JSON.
	 */
	import { page } from '#lib/appState.svelte.js';
	import { apiBaseURL } from '#lib/api.js';
	import { hasSecondFactor as checkHasSecondFactor, isOwner } from '#lib/roles.js';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import SecondFactorNeeded from '#lib/components/molecules/SecondFactorNeeded.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import type { PracticeSession } from '../../+layout.js';

	const session = $derived((page.data as { session: PracticeSession }).session);
	const canDownload = $derived(isOwner(session));
	const hasSecondFactor = $derived(checkHasSecondFactor(session));
	const exportHref = $derived(`${apiBaseURL()}/api/practices/${page.params.practiceId}/export`);
</script>

{#snippet body()}
	{#if !canDownload}
		<Notice variant="status" message="Only a Practice Owner can download this Practice's data." />
	{:else}
		<Text text="Every Client, Contract, Invoice and Message, as one file." />
		{#if hasSecondFactor}
			<div><Link href={exportHref} label="Download" variant="secondary" /></div>
		{:else}
			<SecondFactorNeeded
				message="You need two-factor authentication before you can download this Practice's data."
				returnTo={page.url.pathname}
			/>
		{/if}
	{/if}
{/snippet}

<FormPage title="Download your data" fieldsets={[{ content: body }]} />
