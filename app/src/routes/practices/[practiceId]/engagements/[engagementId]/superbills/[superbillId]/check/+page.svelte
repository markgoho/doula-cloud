<script lang="ts">
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { formatPhoneNumber } from '#lib/contactDetails.js';
	import { formatCalendarDay } from '#lib/dates.js';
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
	import { RefusalError } from '#lib/formErrors.js';
	import { FormSubmission, orThrownMessage, type FormError } from '#lib/formSubmission.svelte.js';
	import {
		NOT_ENTERED,
		addressAnswer,
		birthDateAnswers,
		contractPriceAnswers,
		hoursAnswers,
		loadPreview,
		missingItems,
		namedDoulas,
		issueSuperbill,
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
	const engagementHref = $derived(resolve('/practices/[practiceId]/engagements/[engagementId]', { practiceId, engagementId }));
	const superbillsHref = $derived(`${engagementHref}#superbills`);
	const invoicesHref = $derived(`${engagementHref}#invoices`);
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
						value: addressAnswer(provider),
						changeHref: billingHref,
						changes: 'billing address'
					},
					{ label: 'Phone', value: provider.phone ? formatPhoneNumber(provider.phone) : NOT_ENTERED, changeHref: billingHref, changes: 'billing phone' },
					{ label: 'EIN', value: provider.ein || NOT_ENTERED, changeHref: billingHref, changes: 'EIN' },
					{ label: 'Billing NPI', value: provider.npi || NOT_ENTERED, changeHref: billingHref, changes: 'billing NPI' },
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
					{ label: 'Date of birth', value: client.dateOfBirth ? formatCalendarDay(client.dateOfBirth) : NOT_ENTERED, changeHref: clientHref, changes: 'date of birth' },
					{
						label: 'Address',
						value: addressAnswer(client),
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
						value: `${formatCalendarDay(line.serviceDate)}, ${labelOf(draft.options.serviceTypes, line.serviceType)}, ${line.procedureCode}${line.modifier ? `-${line.modifier}` : ''}, ${line.units} ${line.units === 1 ? 'unit' : 'units'}, ${labelOf(draft.options.placesOfService, line.placeOfService)}, diagnosis ${line.diagnosisCode}, ${formatMoney(line.chargeCents, 'usd')}`,
						changeHref: prepareHref,
						changes: `line ${index + 1}`
					})),
					{ label: 'Total charges', value: formatMoney(draft.onLinesCents, 'usd'), changeHref: prepareHref, changes: 'the charges' },
					{ label: 'Paid so far', value: formatMoney(draft.amountPaidCents, 'usd'), changeHref: invoicesHref, changes: 'what has been paid' },
					...contractPriceAnswers(draft).map((answer) => ({ ...answer, changeHref: `${prepareHref}#contract-price`, changes: 'whether the Contract price is included' })),
					...hoursAnswers(draft).map(({ visitId, ...answer }) => ({
						...answer,
						changeHref: visitId ? `${engagementHref}#visit-${visitId}` : `${prepareHref}#hours`,
						changes: visitId ? answer.label.toLowerCase() : 'whether the hours are included'
					})),
					...birthDateAnswers(draft).map((answer) => ({ ...answer, changeHref: `${prepareHref}#birth-date`, changes: 'whether the date of the birth is included' }))
				]
			}
		];
	});

	const canIssue = $derived(!read.value?.draft.includeHours || read.value.draft.hours.gaps.length === 0);
	const missing = $derived(read.value ? missingItems(read.value) : []);

	function issueRefusal(refusal: unknown): FormError[] {
		if (!(refusal instanceof RefusalError) || !refusal.details) return orThrownMessage(refusal);
		return Object.entries(refusal.details).map(([key, detail]) => {
			const line = /^lines\[(\d+)\]\./.exec(key);
			return { message: line ? `Line ${Number(line[1]) + 1}: ${detail}` : refusal.message };
		});
	}

	async function issue() {
		await submission.run(async () => {
			const issued = await issueSuperbill(practiceId, engagementId, superbillId);
			await gotoWithOutcome(superbillsHref, `Superbill ${issued.reference} issued.`);
		}, issueRefusal);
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
					{#if canIssue}
						<Text text="You can still issue this Superbill." />
					{/if}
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
