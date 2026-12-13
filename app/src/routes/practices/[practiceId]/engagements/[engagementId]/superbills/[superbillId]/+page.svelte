<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { formatMoney } from '#lib/money.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Select from '#lib/components/atoms/Select.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import DocumentPage from '#lib/components/templates/DocumentPage.svelte';
	import {
		DIAGNOSIS_CODES,
		PLACES_OF_SERVICE,
		SERVICE_TYPES,
		centsToDollars,
		dollarsToCents,
		loadSuperbill,
		refusalText,
		superbillsPath,
		type ServiceType,
		type SuperbillDraft
	} from '../superbill.js';
	import type { PageProps as PageProperties } from './$types';

	let { data }: PageProperties = $props();

	interface EditableLine {
		visitId?: string;
		serviceDate: string;
		serviceType: ServiceType;
		procedureCode: string;
		modifier: string;
		minutes: string;
		units: string;
		placeOfService: string;
		diagnosisCode: string;
		charge: string;
		staffId?: string;
		staffName?: string;
	}

	const read = new PageRead<SuperbillDraft>();
	let lines = $state<EditableLine[]>([]);
	let amountPaidCents = $state(0);
	let onOtherCents = $state(0);
	let isSaving = $state(false);
	let error = $state('');
	let saved = $state('');
	let isConfirmingDelete = $state(false);

	const practiceId = $derived(page.params.practiceId!);
	const engagementId = $derived(page.params.engagementId!);
	const superbillId = $derived(page.params.superbillId!);
	const engagementHref = $derived(`${resolve('/practices/[practiceId]/engagements/[engagementId]', { practiceId, engagementId })}#invoices`);
	const checkHref = $derived(
		resolve('/practices/[practiceId]/engagements/[engagementId]/superbills/[superbillId]/check', { practiceId, engagementId, superbillId })
	);
	const heading = $derived(`Superbill for ${data.clientDisplayName}`);

	const onLinesCents = $derived(lines.reduce((sum, line) => sum + (dollarsToCents(line.charge) ?? 0), 0));
	const leftCents = $derived(amountPaidCents - onLinesCents - onOtherCents);

	function take(draft: SuperbillDraft) {
		amountPaidCents = draft.amountPaidCents;
		onOtherCents = draft.onOtherSuperbillsCents;
		lines = draft.lines.map((line) => ({
			visitId: line.visitId,
			serviceDate: line.serviceDate,
			serviceType: line.serviceType,
			procedureCode: line.procedureCode,
			modifier: line.modifier ?? '',
			minutes: line.minutes === undefined ? '' : String(line.minutes),
			units: String(line.units),
			placeOfService: line.placeOfService,
			diagnosisCode: line.diagnosisCode,
			charge: centsToDollars(line.chargeCents),
			staffId: line.staffId,
			staffName: line.staffName
		}));
	}

	onMount(() =>
		read.load(async () => {
			const draft = await loadSuperbill(practiceId, engagementId, superbillId);
			take(draft);
			return draft;
		}, 'We could not load this Superbill.')
	);

	function addLine() {
		saved = '';
		lines.push({
			visitId: undefined,
			serviceDate: '',
			serviceType: 'prenatal',
			procedureCode: 'T1032',
			modifier: '',
			minutes: '',
			units: '',
			placeOfService: '12',
			diagnosisCode: 'Z32.2',
			charge: '0.00',
			staffId: undefined,
			staffName: undefined
		});
	}

	function removeLine(index: number) {
		saved = '';
		lines.splice(index, 1);
	}

	function toRequest(line: EditableLine) {
		return {
			visitId: line.visitId,
			serviceDate: line.serviceDate,
			serviceType: line.serviceType,
			procedureCode: line.procedureCode.trim().toUpperCase(),
			modifier: line.modifier.trim() === '' ? undefined : line.modifier.trim().toUpperCase(),
			minutes: line.minutes.trim() === '' ? undefined : Number(line.minutes),
			units: line.units.trim() === '' ? undefined : Number(line.units),
			placeOfService: line.placeOfService,
			diagnosisCode: line.diagnosisCode,
			chargeCents: dollarsToCents(line.charge) ?? -1,
			staffId: line.staffId
		};
	}

	async function save() {
		if (isSaving) return;
		error = '';
		saved = '';
		isSaving = true;
		try {
			const response = await apiFetchWithSession(`${superbillsPath(practiceId, engagementId)}/${superbillId}/lines`, {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ lines: lines.map((line) => toRequest(line)) })
			});
			if (!response.ok) {
				error = await refusalText(response);
				return;
			}
			take((await response.json()) as SuperbillDraft);
			saved = 'Lines saved.';
		} finally {
			isSaving = false;
		}
	}

	async function saveAndCheck() {
		await save();
		if (saved) await goto(checkHref);
	}

	async function deleteDraft() {
		const response = await apiFetchWithSession(`${superbillsPath(practiceId, engagementId)}/${superbillId}`, { method: 'DELETE' });
		if (!response.ok) {
			error = await refusalText(response);
			return;
		}
		await goto(engagementHref);
	}
</script>

<DocumentPage title={heading} backHref={engagementHref} backLabel={data.clientName} read={read.frame('Loading the Superbill')}>
	{#snippet content()}
		<stack-l space="var(--space-5)">
			<dl class="figures">
				<div><dt>Paid so far</dt><dd>{formatMoney(amountPaidCents, 'usd')}</dd></div>
				<div><dt>On lines</dt><dd>{formatMoney(onLinesCents + onOtherCents, 'usd')}</dd></div>
				<div><dt>Left</dt><dd>{formatMoney(leftCents, 'usd')}</dd></div>
			</dl>
			{#if leftCents < 0}
				<Notice variant="info" message="The lines come to more than has been paid. A Superbill cannot be issued until they come to no more." />
			{/if}
			{#if error}
				<Notice variant="error" message={error} />
			{/if}
			{#if saved}
				<Notice variant="status" message={saved} />
			{/if}

			<stack-l space="var(--space-4)">
				{#if lines.length === 0}
					<Text text="No lines yet. Add a line for care you gave." />
				{/if}
				{#each lines as line, index (index)}
					<section class="line" aria-label="Line {index + 1}">
						<stack-l space="var(--space-3)">
							<Heading level={2} variant="card" text="Line {index + 1}{line.staffName ? `, ${line.staffName}` : ''}" />
							<LabeledField id="line-{index}-date" label="Date of service" hint="For example, 2027-04-23">
								{#snippet children({ id, describedBy, invalid })}
									<TextInput {id} {describedBy} {invalid} type="date" value={line.serviceDate} onInput={(value) => (line.serviceDate = value)} />
								{/snippet}
							</LabeledField>
							<LabeledField id="line-{index}-type" label="Care given">
								{#snippet children({ id, describedBy, invalid })}
									<Select {id} {describedBy} {invalid} options={SERVICE_TYPES} bind:value={line.serviceType} />
								{/snippet}
							</LabeledField>
							<LabeledField id="line-{index}-code" label="Procedure code" hint="Pick one of T1032, T1033, S9445, 99600 or 59899, or type another 5-character code" width={10}>
								{#snippet children({ id, describedBy, invalid, width })}
									<TextInput {id} {describedBy} {invalid} {width} value={line.procedureCode} onInput={(value) => (line.procedureCode = value)} />
								{/snippet}
							</LabeledField>
							<LabeledField id="line-{index}-modifier" label="Modifier (optional)" hint="2 letters or numbers" width={3}>
								{#snippet children({ id, describedBy, invalid, width })}
									<TextInput {id} {describedBy} {invalid} {width} value={line.modifier} onInput={(value) => (line.modifier = value)} />
								{/snippet}
							</LabeledField>
							<LabeledField id="line-{index}-minutes" label="Minutes" width={5}>
								{#snippet children({ id, describedBy, invalid, width })}
									<TextInput {id} {describedBy} {invalid} {width} inputmode="numeric" value={line.minutes} onInput={(value) => (line.minutes = value)} />
								{/snippet}
							</LabeledField>
							<LabeledField id="line-{index}-units" label="Units" hint="Leave blank to work them out from the minutes" width={5}>
								{#snippet children({ id, describedBy, invalid, width })}
									<TextInput {id} {describedBy} {invalid} {width} inputmode="numeric" value={line.units} onInput={(value) => (line.units = value)} />
								{/snippet}
							</LabeledField>
							<LabeledField id="line-{index}-place" label="Place of service">
								{#snippet children({ id, describedBy, invalid })}
									<Select {id} {describedBy} {invalid} options={PLACES_OF_SERVICE} bind:value={line.placeOfService} />
								{/snippet}
							</LabeledField>
							<LabeledField id="line-{index}-diagnosis" label="Diagnosis code">
								{#snippet children({ id, describedBy, invalid })}
									<Select {id} {describedBy} {invalid} options={DIAGNOSIS_CODES} bind:value={line.diagnosisCode} />
								{/snippet}
							</LabeledField>
							<LabeledField id="line-{index}-charge" label="Charge" width={10}>
								{#snippet children({ id, describedBy, invalid, width })}
									<TextInput {id} {describedBy} {invalid} {width} prefix="$" inputmode="decimal" value={line.charge} onInput={(value) => (line.charge = value)} />
								{/snippet}
							</LabeledField>
							<div><Button label="Remove line {index + 1}" variant="secondary" onClick={() => removeLine(index)} /></div>
						</stack-l>
					</section>
				{/each}
			</stack-l>

			<cluster-l space="var(--space-3)">
				<Button label="Add a line" variant="secondary" onClick={addLine} />
				<Button label="Save lines" variant="secondary" onClick={save} loading={isSaving} />
				<Button label="Save and check your answers" onClick={saveAndCheck} loading={isSaving} />
			</cluster-l>

			<stack-l space="var(--space-3)">
				{#if isConfirmingDelete}
					<Text text="Delete this draft? Its Visits become free for another Superbill." />
					<cluster-l space="var(--space-3)">
						<Button label="Yes, delete this draft" variant="destructive" onClick={deleteDraft} />
						<Button label="Keep the draft" variant="secondary" onClick={() => (isConfirmingDelete = false)} />
					</cluster-l>
				{:else}
					<div><Button label="Delete this draft" variant="secondary" onClick={() => (isConfirmingDelete = true)} /></div>
				{/if}
			</stack-l>
		</stack-l>
	{/snippet}
</DocumentPage>

<style>
	@layer components {
		.figures {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-3);
			margin: 0;
		}

		.figures div {
			display: grid;
			flex: 1 1 12rem;
			gap: var(--space-1);
		}

		.figures dt {
			color: var(--color-on-surface-muted);
		}

		.figures dd {
			margin: 0;
			font-weight: var(--font-weight-semibold, 600);
			overflow-wrap: anywhere;
		}

		.line {
			border: var(--border-thin) solid var(--color-outline-variant);
			border-radius: var(--radius);
			padding: var(--space-4);
		}
	}
</style>
