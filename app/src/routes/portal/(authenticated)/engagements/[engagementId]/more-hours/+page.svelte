<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { resolve } from '$app/paths';
	import { agreedHours, downloadClientAddedHoursPdf, signAddedHours, waitingHours } from '#lib/addedHours.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { ADDED_CARE_CONSENT_LABEL, ADDED_HOURS_CHANGED_NOTICE, ADDED_HOURS_CONSENT_LABEL, NO_ADDED_HOURS_MESSAGE } from '#lib/clientRegister.js';
	import { loadClientContract, type Contract } from '#lib/contract.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import AgreedHours from '#lib/components/molecules/AgreedHours.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import SignContract from '#lib/components/organisms/SignContract.svelte';
	import DocumentPage from '#lib/components/templates/DocumentPage.svelte';

	const contractRead = new PageRead<Contract | null>({ hold: 'portal-more-hours', holdSearch: [] });
	const contract = $derived(contractRead.value);
	const waiting = $derived(waitingHours(contract));
	let signedId = $state<string>();
	const signed = $derived(agreedHours(contract).filter((added) => added.id === signedId));
	let isChanged = $state(false);

	const engagementId = $derived(page.params.engagementId!);
	const messages = $derived(resolve('/portal/(authenticated)/engagements/[engagementId]/messages', { engagementId }));

	onMount(() =>
		contractRead.load(() => loadClientContract(apiFetchWithSession, page.params.engagementId!), "We couldn't load this page.")
	);

	async function agree(fullLegalName: string, isAttestation: boolean) {
		const { id } = waiting!;
		const result = await signAddedHours(apiFetchWithSession, engagementId, id, fullLegalName, isAttestation);
		isChanged = result.hasChanged;
		if (!result.hasChanged) signedId = id;
		contractRead.set(result.contract);
	}
</script>

<DocumentPage
	title="More care"
	serviceName={page.data.practiceName}
	backHref={resolve('/portal/(authenticated)/engagements/[engagementId]', { engagementId })}
	backLabel="Your care"
	read={contractRead.frame('Loading what was added')}
	empty={waiting || signed.length > 0 || isChanged ? undefined : NO_ADDED_HOURS_MESSAGE}
>
	{#snippet content()}
		{#if isChanged}
			{#key waiting?.id}
				<Notice variant="warning" message={waiting ? ADDED_HOURS_CHANGED_NOTICE : NO_ADDED_HOURS_MESSAGE} isFocusedOnAppear />
			{/key}
		{/if}
		{#if waiting}
			<SummaryList rows={waiting.terms} isBordered />
			<SignContract
				version={waiting.id}
				thing={waiting.description ? 'this care' : 'these hours'}
				consentLabel={waiting.description ? ADDED_CARE_CONSENT_LABEL : ADDED_HOURS_CONSENT_LABEL}
				consentError={`Confirm that you agree to ${waiting.description ? 'this care' : 'these hours'} and this price`}
				signLabel="Agree"
				onSign={agree}
			/>
			<Link href={messages} label="Send a message" />
		{:else if signed.length > 0}
			<Notice variant="status" message="Agreed" isFocusedOnAppear />
			<AgreedHours
				hours={signed}
				timeZone={page.data.practiceTimezone}
				fetchPdf={(id) => downloadClientAddedHoursPdf(apiFetchWithSession, engagementId, id)}
			/>
		{/if}
	{/snippet}
</DocumentPage>
