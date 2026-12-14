<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { apiFetchWithSession } from '#lib/api.js';
	import { apiErrorMessage } from '#lib/apiErrorMessage.js';
	import { refusalError } from '#lib/formErrors.js';
	import { FormSubmission, orThrownErrors, type FormError } from '#lib/formSubmission.svelte.js';
	import { EMPTY_DATE_PARTS, dateFieldId, dateGroupRefusal, dateRefusalError, joinCalendarDay, splitDate, type DateParts } from '#lib/intakeDate.js';
	import { formatMoney } from '#lib/money.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Select from '#lib/components/atoms/Select.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import DateFields from '#lib/components/molecules/DateFields.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import DocumentPage from '#lib/components/templates/DocumentPage.svelte';
	import {
		centsToDollars,
		dollarsToCents,
		loadSuperbill,
		superbillsPath,
		type ServiceType,
		type SuperbillDraft,
		type SuperbillOptions
	} from '../superbill.js';
	import type { PageProps as PageProperties } from './$types';

	let { data }: PageProperties = $props();

	interface EditableLine {
		visitId?: string;
		date: DateParts;
		serviceType: ServiceType;
		procedureCode: string;
		modifier: string;
		minutes: string;
		units: string;
		placeOfService: string;
		diagnosisCode: string;
		charge: string;
		staffId: string;
		staffName?: string;
	}

	const FIELD_SUFFIXES = {
		serviceType: 'type',
		procedureCode: 'code',
		modifier: 'modifier',
		minutes: 'minutes',
		units: 'units',
		placeOfService: 'place',
		diagnosisCode: 'diagnosis',
		chargeCents: 'charge',
		staffId: 'doula'
	};

	const read = new PageRead<SuperbillDraft>();
	const submission = new FormSubmission();
	let options = $state<SuperbillOptions>();
	let lines = $state<EditableLine[]>([]);
	let amountPaidCents = $state(0);
	let onOtherCents = $state(0);
	let deleteError = $state('');
	let saved = $state('');
	let isConfirmingDelete = $state(false);
	let shouldCheck = false;

	const practiceId = $derived(page.params.practiceId!);
	const engagementId = $derived(page.params.engagementId!);
	const superbillId = $derived(page.params.superbillId!);
	const engagementHref = $derived(`${resolve('/practices/[practiceId]/engagements/[engagementId]', { practiceId, engagementId })}#superbills`);
	const checkHref = $derived(
		resolve('/practices/[practiceId]/engagements/[engagementId]/superbills/[superbillId]/check', { practiceId, engagementId, superbillId })
	);
	const heading = $derived(`Superbill for ${data.clientDisplayName}`);

	const onLinesCents = $derived(lines.reduce((sum, line) => sum + (dollarsToCents(line.charge) ?? 0), 0));
	const leftCents = $derived(amountPaidCents - onLinesCents - onOtherCents);
	const fieldIds = $derived(
		Object.fromEntries(
			lines.flatMap((_, index) => [
				[`lines[${index}].serviceDate`, dateFieldId(`line-${index}-date`, 'month')],
				...Object.entries(FIELD_SUFFIXES).map(([key, suffix]) => [`lines[${index}].${key}`, `line-${index}-${suffix}`])
			])
		)
	);

	function take(draft: SuperbillDraft) {
		amountPaidCents = draft.amountPaidCents;
		onOtherCents = draft.onOtherSuperbillsCents;
		options = draft.options;
		lines = draft.lines.map((line) => ({
			visitId: line.visitId,
			date: splitDate(line.serviceDate),
			serviceType: line.serviceType,
			procedureCode: line.procedureCode,
			modifier: line.modifier ?? '',
			minutes: line.minutes === undefined ? '' : String(line.minutes),
			units: String(line.units),
			placeOfService: line.placeOfService,
			diagnosisCode: line.diagnosisCode,
			charge: centsToDollars(line.chargeCents),
			staffId: line.staffId ?? '',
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

	function doulaChoices(line: EditableLine) {
		const named = options?.doulas.map((doula) => ({ value: doula.staffId, label: doula.name })) ?? [];
		if (line.staffId && named.every((choice) => choice.value !== line.staffId)) {
			named.push({ value: line.staffId, label: line.staffName ?? 'Doula' });
		}
		return [{ value: '', label: 'No doula' }, ...named];
	}

	const doulaOf = (line: EditableLine) => doulaChoices(line).find((choice) => choice.value === line.staffId && choice.value !== '')?.label;

	function addLine() {
		if (!options) return;
		saved = '';
		const { defaults } = options;
		lines.push({
			visitId: undefined,
			date: { ...EMPTY_DATE_PARTS },
			serviceType: defaults.serviceType,
			procedureCode: defaults.procedureCode,
			modifier: '',
			minutes: '',
			units: '',
			placeOfService: defaults.placeOfService,
			diagnosisCode: defaults.diagnosisCode,
			charge: '0.00',
			staffId: '',
			staffName: undefined
		});
	}

	function removeLine(index: number) {
		saved = '';
		lines.splice(index, 1);
	}

	function request(): FormError[] | { lines: object[] } {
		const errors: FormError[] = [];
		const body = lines.map((line, index) => {
			const date = joinCalendarDay(line.date, 'Date of service');
			if (!date.ok) errors.push(dateRefusalError(`line-${index}-date`, date));
			else if (date.value === '') errors.push({ message: 'Enter the date of service', targetId: dateFieldId(`line-${index}-date`, 'month') });
			const chargeCents = dollarsToCents(line.charge);
			if (chargeCents === undefined) errors.push({ message: 'Enter the charge in dollars, like 75.00', targetId: `line-${index}-charge` });
			return {
				visitId: line.visitId,
				serviceDate: date.ok ? date.value : '',
				serviceType: line.serviceType,
				procedureCode: line.procedureCode.trim().toUpperCase(),
				modifier: line.modifier.trim() === '' ? undefined : line.modifier.trim().toUpperCase(),
				minutes: line.minutes.trim() === '' ? undefined : Number(line.minutes),
				units: line.units.trim() === '' ? undefined : Number(line.units),
				placeOfService: line.placeOfService,
				diagnosisCode: line.diagnosisCode,
				chargeCents,
				staffId: line.staffId === '' ? undefined : line.staffId
			};
		});
		return errors.length > 0 ? errors : { lines: body };
	}

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		const isChecking = shouldCheck;
		shouldCheck = false;
		saved = '';
		await submission.run(
			async () => {
				const body = request();
				if (Array.isArray(body)) return body;
				const response = await apiFetchWithSession(`${superbillsPath(practiceId, engagementId)}/${superbillId}/lines`, {
					method: 'PUT',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify(body)
				});
				if (!response.ok) throw await refusalError(response);
				take((await response.json()) as SuperbillDraft);
				saved = 'Lines saved.';
			},
			(refusal) => orThrownErrors(fieldIds)(refusal)
		);
		if (isChecking && saved) await goto(checkHref);
	}

	async function deleteDraft() {
		deleteError = '';
		const response = await apiFetchWithSession(`${superbillsPath(practiceId, engagementId)}/${superbillId}`, { method: 'DELETE' });
		if (!response.ok) {
			deleteError = await apiErrorMessage(response);
			return;
		}
		await goto(engagementHref);
	}
</script>

<DocumentPage title={heading} backHref={engagementHref} backLabel={data.clientName} read={read.frame('Loading the Superbill')}>
	{#snippet content()}
		{#if options}
			{@const offered = options}
			<stack-l space="var(--space-5)">
				<dl class="figures">
					<div><dt>Paid so far</dt><dd>{formatMoney(amountPaidCents, 'usd')}</dd></div>
					<div><dt>On lines</dt><dd>{formatMoney(onLinesCents + onOtherCents, 'usd')}</dd></div>
					<div><dt>Left</dt><dd>{formatMoney(leftCents, 'usd')}</dd></div>
				</dl>
				{#if leftCents < 0}
					<Notice variant="info" message="The lines come to more than has been paid. A Superbill cannot be issued until they come to no more." />
				{/if}
				<ErrorSummary errors={submission.errors} />
				{#if saved}
					<Notice variant="status" message={saved} />
				{/if}

				<StackedForm onSubmit={handleSubmit}>
						<stack-l space="var(--space-4)">
							{#if lines.length === 0}
								<Text text="No lines yet. Add a line for care you gave." />
							{/if}
							{#each lines as line, index (index)}
								{@const dateRefusal = dateGroupRefusal(submission.errors, `line-${index}-date`)}
								<section class="line" aria-label="Line {index + 1}">
									<stack-l space="var(--space-3)">
										<Heading level={2} variant="card" text="Line {index + 1}{doulaOf(line) ? `, ${doulaOf(line)}` : ''}" />
										<DateFields
											legend="Date of service"
											hint="For example, 4 23 2027 for April 23, 2027."
											name="line-{index}-date"
											parts={line.date}
											onChange={(next) => (line.date = next)}
											error={dateRefusal?.message}
											invalidField={dateRefusal?.fields}
										/>
										<LabeledField id="line-{index}-type" label="Care given" error={submission.errorFor(`line-${index}-type`)}>
											{#snippet children({ id, describedBy, invalid })}
												<Select {id} {describedBy} {invalid} options={offered.serviceTypes} bind:value={line.serviceType} />
											{/snippet}
										</LabeledField>
										<LabeledField
											id="line-{index}-code"
											label="Procedure code"
											hint="Pick one of {offered.procedureCodes.join(', ')}, or type another 5-character code"
											width={10}
											error={submission.errorFor(`line-${index}-code`)}
										>
											{#snippet children({ id, describedBy, invalid, width })}
												<TextInput {id} {describedBy} {invalid} {width} value={line.procedureCode} onInput={(value) => (line.procedureCode = value)} />
											{/snippet}
										</LabeledField>
										<LabeledField id="line-{index}-modifier" label="Modifier (optional)" hint="2 letters or numbers" width={3} error={submission.errorFor(`line-${index}-modifier`)}>
											{#snippet children({ id, describedBy, invalid, width })}
												<TextInput {id} {describedBy} {invalid} {width} value={line.modifier} onInput={(value) => (line.modifier = value)} />
											{/snippet}
										</LabeledField>
										<LabeledField id="line-{index}-minutes" label="Minutes" width={5} error={submission.errorFor(`line-${index}-minutes`)}>
											{#snippet children({ id, describedBy, invalid, width })}
												<TextInput {id} {describedBy} {invalid} {width} inputmode="numeric" value={line.minutes} onInput={(value) => (line.minutes = value)} />
											{/snippet}
										</LabeledField>
										<LabeledField id="line-{index}-units" label="Units" hint="Leave blank to work them out from the minutes" width={5} error={submission.errorFor(`line-${index}-units`)}>
											{#snippet children({ id, describedBy, invalid, width })}
												<TextInput {id} {describedBy} {invalid} {width} inputmode="numeric" value={line.units} onInput={(value) => (line.units = value)} />
											{/snippet}
										</LabeledField>
										<LabeledField id="line-{index}-place" label="Place of service" error={submission.errorFor(`line-${index}-place`)}>
											{#snippet children({ id, describedBy, invalid })}
												<Select {id} {describedBy} {invalid} options={offered.placesOfService} bind:value={line.placeOfService} />
											{/snippet}
										</LabeledField>
										<LabeledField id="line-{index}-diagnosis" label="Diagnosis code" error={submission.errorFor(`line-${index}-diagnosis`)}>
											{#snippet children({ id, describedBy, invalid })}
												<Select {id} {describedBy} {invalid} options={offered.diagnosisCodes} bind:value={line.diagnosisCode} />
											{/snippet}
										</LabeledField>
										<LabeledField id="line-{index}-doula" label="Doula" error={submission.errorFor(`line-${index}-doula`)}>
											{#snippet children({ id, describedBy, invalid })}
												<Select {id} {describedBy} {invalid} options={doulaChoices(line)} bind:value={line.staffId} />
											{/snippet}
										</LabeledField>
										<LabeledField id="line-{index}-charge" label="Charge" width={10} error={submission.errorFor(`line-${index}-charge`)}>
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
							<Button label="Save lines" type="submit" variant="secondary" loading={submission.isSubmitting} />
							<Button label="Save and check your answers" type="submit" onClick={() => (shouldCheck = true)} loading={submission.isSubmitting} />
						</cluster-l>
				</StackedForm>

				<stack-l space="var(--space-3)">
					{#if deleteError}
						<Notice variant="error" message={deleteError} />
					{/if}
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
		{/if}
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
			font-weight: var(--font-weight-semibold);
			overflow-wrap: anywhere;
		}

		.line {
			border: var(--border-thin) solid var(--color-outline-variant);
			border-radius: var(--radius);
			padding: var(--space-4);
		}
	}
</style>
