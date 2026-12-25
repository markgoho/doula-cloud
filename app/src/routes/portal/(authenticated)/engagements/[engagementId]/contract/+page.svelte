<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import {
		contractVersionKey,
		loadClientContract,
		openContract,
		signContract,
		downloadClientSignedContractPdf,
		type Contract
	} from '#lib/contract.js';
	import { BlobDownload } from '#lib/blobDownload.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import {
		CONTRACT_CHANGED_NOTICE,
		NO_CONTRACT_MESSAGE,
		contractOpenedNotice,
		contractSignedNotice,
		contractStatusLabel,
		contractVoidedNotice
	} from '#lib/clientRegister.js';
	import { formatAmount } from '#lib/invoice.js';
	import { agreedHours, downloadClientAddedHoursPdf } from '#lib/addedHours.js';
	import AgreedHours from '#lib/components/molecules/AgreedHours.svelte';
	import ContractView from '#lib/components/molecules/ContractView.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import SignContract from '#lib/components/organisms/SignContract.svelte';
	import Badge from '#lib/components/atoms/Badge.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import DocumentPage from '#lib/components/templates/DocumentPage.svelte';

	/*
	 * The status as a Badge, the Tag row's pattern (#2037): "Ready for your
	 * signature" is the one state that waits on her, so it is info; signed
	 * is done; a voided or draft Contract is neither, so neutral.
	 */
	const STATUS_BADGE_VARIANT: Record<string, 'accent' | 'success' | 'neutral'> = {
		sent: 'accent',
		signed: 'success'
	};

	// `null` once loaded is "no Contract sent yet"; not loaded is the
	// read's own state, never the value standing in for it.
	const contractRead = new PageRead<Contract | null>({ hold: 'portal-contract', holdSearch: [] });
	const contract = $derived(contractRead.value);
	const pdf = new BlobDownload();
	const termRows = $derived.by(() => {
		const { terms = [], postpartumHours, amountCents, mergeFields = [] } = contract ?? {};
		const isPriced = postpartumHours?.included === false && amountCents !== undefined && !mergeFields.includes('price');
		const agreed = agreedHours(contract);
		return [
			...terms,
			...(isPriced ? [{ label: 'Price', value: formatAmount(agreed[0]?.contractAmountBeforeCents ?? amountCents) }] : []),
			...(amountCents !== undefined && agreed.length > 0 ? [{ label: 'Price with added hours', value: formatAmount(amountCents) }] : [])
		];
	});
	// Set only by a signature made on this visit, so the Notice is news
	// and takes focus; a signed Contract loaded fresh announces nothing.
	let isSignedHere = $state(false);

	onMount(() =>
		contractRead.load(
			() => loadClientContract(apiFetchWithSession, page.params.engagementId!),
			"We couldn't load the contract."
		)
	);

	let openedVersion = $state<string>();
	let isRefusedHere = $state(false);
	const version = $derived(contract ? contractVersionKey(contract) : undefined);
	const isSent = $derived(contract?.status === 'sent');
	const hasChanged = $derived(isSent && openedVersion !== undefined && version !== openedVersion);
	$effect(() => {
		if (isSent) openedVersion ??= version;
	});

	let openSentFor: string | undefined;
	async function recordOpen() {
		try {
			await openContract(apiFetchWithSession, page.params.engagementId!);
		} catch {
			// Not shown to her: the next visit records the open.
		}
	}
	$effect(() => {
		if (contract?.status !== 'sent' || openSentFor === contract.id) return;
		openSentFor = contract.id;
		void recordOpen();
	});

	async function handleSign(fullLegalName: string, isAttestation: boolean) {
		const result = await signContract(
			apiFetchWithSession,
			page.params.engagementId!,
			contract!,
			fullLegalName,
			isAttestation
		);
		isRefusedHere = result.hasChanged;
		isSignedHere = !result.hasChanged;
		contractRead.set(result.contract);
	}

	// #302: a fetch that fails here (#305 is the one still live in
	// local/CI) is reported in words rather than swallowed -- the anchor
	// triggerBlobDownload creates never reaches the DOM tree, so there's
	// no href for a screen reader or a failed navigation to fall back on.
	function handleDownloadSignedContractPdf() {
		void pdf.start(
			() => downloadClientSignedContractPdf(apiFetchWithSession, page.params.engagementId!),
			'signed-contract.pdf',
			"We couldn't download the signed contract. Try again."
		);
	}
</script>

<DocumentPage
	title="Contract"
	serviceName={page.data.practiceName}
	read={contractRead.frame('Loading contract')}
	empty={contract === null ? NO_CONTRACT_MESSAGE : undefined}
>
	{#snippet content()}
		<!-- `content` renders only once the Template's own states are past,
		     so `contract` is a loaded Contract here. -->
		{#if contract}
			<!--
				NH-G5 (#212): a Client label, not the Staff `ContractStatus`
				component's bare enum -- `clientRegister.ts` is the one place that
				decides both the status label and the voided notice's wording.
			-->
			<Badge label={contractStatusLabel(contract.status)} variant={STATUS_BADGE_VARIANT[contract.status] ?? 'neutral'} />
			{#if contract.status === 'voided'}
				<Notice variant="info" message={contractVoidedNotice(page.data.practiceName)} />
			{/if}
			{#if contract.status === 'sent'}
				<Notice variant="info" message={contractOpenedNotice(page.data.practiceName)} />
			{/if}
			{#if hasChanged}
				{#key version}
					<Notice variant="warning" message={CONTRACT_CHANGED_NOTICE} isFocusedOnAppear={isRefusedHere} />
				{/key}
			{/if}
			{#if termRows.length > 0}
				<SummaryList rows={termRows} />
			{/if}
			<ContractView prose={contract.prose} values={contract.values} headingLevel={2} />
			{#if contract.status === 'sent'}
				<SignContract version={contractVersionKey(contract)} onSign={handleSign} />
			{:else if isSignedHere}
				<!-- Where the form stood, and focused: the Sign button that
				     caused it is gone (the Notification banner row, #1598). -->
				<Notice variant="status" message={contractSignedNotice(page.data.practiceName)} isFocusedOnAppear />
			{/if}
			<!--
				#1119: the control is gated on the PDF existing, never on the
				Contract's status. A Contract her Practice has since voided is
				still the one she signed, and the endpoint has always served it
				(#299) -- gating on `status === 'signed'` here was the reason she
				met no way to her own copy the moment it was voided.
			-->
			{#if contract.hasSignedPdf}
				<Button
					label="Download signed PDF"
					icon="file-text"
					variant="secondary"
					onClick={handleDownloadSignedContractPdf}
					loading={pdf.isBusy}
				/>
				{#if pdf.error}
					<Notice variant="error" message={pdf.error} />
				{/if}
			{/if}
			{#if agreedHours(contract).length > 0}
				<Heading level={2} text="Added hours" />
				<AgreedHours
					hours={agreedHours(contract)}
					timeZone={page.data.practiceTimezone}
					fetchPdf={(id) => downloadClientAddedHoursPdf(apiFetchWithSession, page.params.engagementId!, id)}
				/>
			{/if}
		{/if}
	{/snippet}
</DocumentPage>
