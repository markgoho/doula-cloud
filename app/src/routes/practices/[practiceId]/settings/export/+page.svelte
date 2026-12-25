<script lang="ts">
	/*
	 * Download your data (#288, #3617): the whole Practice as one file. A
	 * download the browser fetches on its own, so the BFF's own address
	 * rather than resolve(). The BFF refuses it without a second factor
	 * (#1532), so without one the page says what it needs in place of a link
	 * that would land on the BFF's JSON.
	 */
	import { page } from '#lib/appState.svelte.js';
	import { practiceExportHref } from '#lib/practiceExport.js';
	import { exportedGroups } from '#lib/practiceExportContents.js';
	import { hasMedicaidBilling } from '#lib/medicaidBilling.js';
	import { hasSecondFactor as checkHasSecondFactor, isOwner } from '#lib/roles.js';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import SecondFactorNeeded from '#lib/components/molecules/SecondFactorNeeded.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import FormPage from '#lib/components/templates/FormPage.svelte';
	import type { PracticeSession } from '../../+layout.js';

	const session = $derived((page.data as { session: PracticeSession }).session);
	const canDownload = $derived(isOwner(session));
	const hasSecondFactor = $derived(checkHasSecondFactor(session));
	const exportHref = $derived(practiceExportHref(page.params.practiceId!));
	const contents = $derived(
		exportedGroups(hasMedicaidBilling(session)).map(({ label, kinds }) => ({
			label,
			value: kinds.map((kind) => kind.name).join(', ')
		}))
	);
</script>

{#snippet body()}
	{#if !canDownload}
		<Notice variant="info" message="Only a Practice Owner can download this Practice's data." />
	{:else}
		<Text text="One ZIP file of spreadsheets, PDFs and pictures." />
		<SummaryList rows={contents} />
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
