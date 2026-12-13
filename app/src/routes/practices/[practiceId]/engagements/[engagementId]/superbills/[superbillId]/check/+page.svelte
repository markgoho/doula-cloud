<script lang="ts">
	/*
	 * The end of preparing a Superbill (#3393, GOV.UK's Check answers
	 * pattern): everything the document will carry and everything it lacks,
	 * with a way back to each, and the one write that issues it. Nothing
	 * missing blocks the press; the server refuses only what breaks a rule.
	 */
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { apiFetchWithSession } from '#lib/api.js';
	import { formatMoney } from '#lib/money.js';
	import { gotoWithOutcome } from '#lib/outcome.js';
	import { page } from '#lib/appState.svelte.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import ReadFailure from '#lib/components/molecules/ReadFailure.svelte';
	import CheckAnswers, { type AnswerSection } from '#lib/components/templates/CheckAnswers.svelte';
	import { FormSubmission, orThrownMessage } from '#lib/formSubmission.svelte.js';
	import {
		NOT_ENTERED,
		PLACES_OF_SERVICE,
		SERVICE_TYPES,
		addressText,
		loadPreview,
		missingItems,
		namedDoulas,
		refusalMessage,
		superbillsPath,
		type SuperbillPreview
	} from '../../superbill.js';
	import type { PageProps as PageProperties } from './$types';

	let { data }: PageProperties = $props();

	const read = new PageRead<SuperbillPreview>();
	const submission = new FormSubmission();

	const practiceId = $derived(page.params.practiceId!);
	const engagementId = $derived(page.params.engagementId!);
	const superbillId = $derived(page.params.superbillId!);
	const prepareHref = $derived(
		resolve('/practices/[practiceId]/engagements/[engagementId]/superbills/[superbillId]', { practiceId, engagementId, superbillId })
	);
	const engagementHref = $derived(`${resolve('/practices/[practiceId]/engagements/[engagementId]', { practiceId, engagementId })}#invoices`);
	const clientHref = $derived(resolve('/practices/[practiceId]/clients/[clientId]', { practiceId, clientId: data.clientId }));
	const billingHref = $derived(resolve('/practices/[practiceId]/settings/billing-details', { practiceId }));
	const staffHref = $derived(resolve('/practices/[practiceId]/staff', { practiceId }));

	const load = async () => {
		await read.load(() => loadPreview(practiceId, engagementId, superbillId), 'We could not load this Superbill.');
	};
	onMount(load);

	const labelOf = (options: readonly { value: string; label: string }[], value: string) =>
		options.find((option) => option.value === value)?.label ?? value;

	const sections = $derived.by<AnswerSection[]>(() => {
		const preview = read.value;
		if (!preview) return [];
		const { client, provider, draft } = preview;
		const doulas = namedDoulas(draft.lines);
		return [
			{
				heading: 'Provider',
				answers: [
					{ label: 'Billing name', value: provider.billingName || NOT_ENTERED, changeHref: billingHref, changes: 'billing name' },
					{
						label: 'Address',
						value: addressText([provider.addressLine1, provider.addressLine2, provider.addressLocality, provider.addressRegion, provider.addressPostalCode]),
						changeHref: billingHref,
						changes: 'billing address'
					},
					{ label: 'Phone', value: provider.phone || NOT_ENTERED, changeHref: billingHref, changes: 'billing phone' },
					{ label: 'EIN', value: provider.ein || NOT_ENTERED, changeHref: billingHref, changes: 'EIN' },
					{ label: 'Organization NPI', value: provider.npi || NOT_ENTERED, changeHref: billingHref, changes: 'organization NPI' },
					...doulas.map((doula) => ({
						label: `NPI for ${doula.name}`,
						value: doula.npi || NOT_ENTERED,
						changeHref: staffHref,
						changes: `NPI for ${doula.name}`
					}))
				]
			},
			{
				heading: 'Patient',
				answers: [
					{
						label: 'Name',
						value: [client.givenName, client.familyName].filter(Boolean).join(' '),
						changeHref: clientHref,
						changes: 'name'
					},
					{ label: 'Date of birth', value: client.dateOfBirth || NOT_ENTERED, changeHref: clientHref, changes: 'date of birth' },
					{
						label: 'Address',
						value: addressText([client.addressLine1, client.addressLine2, client.addressLocality, client.addressRegion, client.addressPostalCode]),
						changeHref: clientHref,
						changes: 'address'
					}
				]
			},
			{
				heading: 'Services',
				answers: [
					...draft.lines.map((line, index) => ({
						label: `Line ${index + 1}`,
						value: `${line.serviceDate}, ${labelOf(SERVICE_TYPES, line.serviceType)}, ${line.procedureCode}${line.modifier ? `-${line.modifier}` : ''}, ${line.units} ${line.units === 1 ? 'unit' : 'units'}, ${labelOf(PLACES_OF_SERVICE, line.placeOfService)}, diagnosis ${line.diagnosisCode}, ${formatMoney(line.chargeCents, 'usd')}`,
						changeHref: prepareHref,
						changes: `line ${index + 1}`
					})),
					{ label: 'Total charges', value: formatMoney(draft.onLinesCents, 'usd'), changeHref: prepareHref, changes: 'the charges' },
					{ label: 'Paid so far', value: formatMoney(draft.amountPaidCents, 'usd'), changeHref: engagementHref, changes: 'what has been paid' }
				]
			}
		];
	});

	const missing = $derived(read.value ? missingItems(read.value) : []);

	async function issue() {
		await submission.run(async () => {
			const response = await apiFetchWithSession(`${superbillsPath(practiceId, engagementId)}/${superbillId}/issue`, { method: 'POST' });
			if (!response.ok) {
				throw new Error(await refusalMessage(response));
			}
			const issued = (await response.json()) as { reference: string };
			await gotoWithOutcome(engagementHref, `Superbill ${issued.reference} issued.`);
		}, orThrownMessage);
	}
</script>

{#snippet errorSummary()}
	<ErrorSummary errors={submission.errors} />
{/snippet}

{#if read.state.status === 'failed'}
	<ReadFailure message={read.state.message} onRetry={load} />
{:else if read.state.status === 'loading'}
	<Skeleton variant="row" lines={4} label="Loading the Superbill" />
{:else}
	<CheckAnswers
		journey="superbill"
		steps={[]}
		backHref={prepareHref}
		title="Check your answers before issuing"
		caption="Superbill for {data.clientDisplayName}"
		{sections}
		errorSummary={submission.errors.length > 0 ? errorSummary : undefined}
	>
		{#snippet declaration()}
			<stack-l space="var(--space-3)">
				{#if missing.length > 0}
					<Heading level={2} variant="card" text="Missing details" />
					<Text text="You can still issue this Superbill." />
					<ul class="missing">
						{#each missing as item (item)}
							<li>{item}</li>
						{/each}
					</ul>
				{/if}
				<Text text="Once issued, a Superbill cannot be changed. To correct one, void it and issue a new one." />
			</stack-l>
		{/snippet}
		{#snippet actions()}
			<Button label="Issue Superbill" loading={submission.isSubmitting} onClick={issue} />
		{/snippet}
	</CheckAnswers>
{/if}

<style>
	@layer components {
		.missing {
			margin: 0;
			padding-inline-start: var(--space-5);
			overflow-wrap: anywhere;
		}
	}
</style>
