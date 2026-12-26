<script lang="ts">
	import { keepsAnswers } from '#lib/components/keepsTyped.svelte.js';
	import { onMount, tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '#lib/appState.svelte.js';
	import { FormSubmission, orThrownErrors, type FormError } from '#lib/formSubmission.svelte.js';
	import { formatCalendarDay } from '#lib/dates.js';
	import { EMPTY_DATE_PARTS, dateFieldId, dateGroupRefusal, dateRefusalError, joinCalendarDay, splitDate, type DateParts } from '#lib/intakeDate.js';
	import { formatMoney } from '#lib/money.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Checkbox from '#lib/components/atoms/Checkbox.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import MoneyInput from '#lib/components/atoms/MoneyInput.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import DateFields from '#lib/components/molecules/DateFields.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import FieldRow from '#lib/components/molecules/FieldRow.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import RecordFacts from '#lib/components/molecules/RecordFacts.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import RadioGroup from '#lib/components/molecules/RadioGroup.svelte';
	import DocumentPage from '#lib/components/templates/DocumentPage.svelte';
	import {
		loadSuperbill,
		deleteSuperbillDraft,
		saveSuperbillLines,
		type ServiceType,
		type SuperbillDraft,
		type SuperbillLine,
		type SuperbillOptions,
		type VisitLine
	} from '../superbill.js';
	import { centsToDollars, dollarsToCentsOrZero } from '#lib/money.js';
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
		hoursGap?: string;
	}

	const FIELD_SUFFIXES = {
		visitId: 'visit',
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
	let visitLines = $state.raw<VisitLine[]>([]);
	let addedIndex = $state<number>();
	let amountPaidCents = $state(0);
	let onOtherCents = $state(0);
	let contractPrice = $state.raw<SuperbillDraft['contractPrice']>();
	let contractPriceRefusal = $state<string>();
	let isContractPriceIncluded = $state(false);
	let hasRate = $state(false);
	let isHoursIncluded = $state(false);
	let birthDate = $state<string>();
	let isBirthDateIncluded = $state(false);
	let deleteError = $state('');
	let saved = $state('');
	let isConfirmingDelete = $state(false);
	let shouldCheck = false;

	const practiceId = $derived(page.params.practiceId!);
	const engagementId = $derived(page.params.engagementId!);
	const superbillId = $derived(page.params.superbillId!);
	const recordHref = $derived(resolve('/practices/[practiceId]/engagements/[engagementId]', { practiceId, engagementId }));
	const engagementHref = $derived(`${recordHref}#superbills`);
	const checkHref = $derived(
		resolve('/practices/[practiceId]/engagements/[engagementId]/superbills/[superbillId]/check', { practiceId, engagementId, superbillId })
	);
	const heading = $derived(`Superbill for ${data.clientDisplayName}`);

	const onLinesCents = $derived(lines.reduce((sum, line) => sum + (dollarsToCentsOrZero(line.charge) ?? 0), 0));
	const leftCents = $derived(amountPaidCents - onLinesCents - onOtherCents);
	const hasPostpartumLine = $derived(lines.some((line) => line.serviceType === 'postpartum'));
	const linesWithNoHours = $derived(
		lines.flatMap((line, index) => (isHoursIncluded && line.serviceType === 'postpartum' && line.hoursGap ? [index + 1] : []))
	);
	const visitsToAdd = $derived(visitLines.filter((visit) => lines.every((line) => line.visitId !== visit.visitId)));
	const fieldIds = $derived(
		Object.fromEntries([
			['includeContractPrice', 'contract-price'],
			...lines.flatMap((_, index) => [
				[`lines[${index}].serviceDate`, dateFieldId(`line-${index}-date`, 'month')],
				...Object.entries(FIELD_SUFFIXES).map(([key, suffix]) => [`lines[${index}].${key}`, `line-${index}-${suffix}`])
			])
		])
	);

	function toEditable(line: Omit<SuperbillLine, 'lineId'>): EditableLine {
		return {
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
		};
	}

	function take(draft: SuperbillDraft) {
		amountPaidCents = draft.amountPaidCents;
		onOtherCents = draft.onOtherSuperbillsCents;
		options = draft.options;
		visitLines = draft.visitLines;
		contractPrice = draft.contractPrice;
		contractPriceRefusal = draft.contractPriceRefusal;
		isContractPriceIncluded = draft.includeContractPrice;
		hasRate = draft.hours.hasRate;
		isHoursIncluded = draft.includeHours;
		birthDate = draft.birthDate;
		isBirthDateIncluded = draft.includeBirthDate;
		const gaps = new Map(draft.hours.gaps.map((gap) => [gap.line, gap.detail]));
		lines = draft.lines.map((line, index) => ({ ...toEditable(line), hoursGap: gaps.get(index) }));
	}

	onMount(() =>
		read.load(async () => {
			const draft = await loadSuperbill(practiceId, engagementId, superbillId);
			take(draft);
			return draft;
		}, "We couldn't load this Superbill.")
	);

	const kept = keepsAnswers(
		`superbill:${page.params.superbillId}`,
		() => (options ? { lines, isContractPriceIncluded, isHoursIncluded, isBirthDateIncluded } : undefined),
		(answers) => ({ lines, isContractPriceIncluded, isHoursIncluded, isBirthDateIncluded } = answers)
	);

	function doulaChoices(line: EditableLine) {
		const named = options?.doulas.map((doula) => ({ value: doula.staffId, label: doula.name })) ?? [];
		if (line.staffId && named.every((choice) => choice.value !== line.staffId)) {
			named.push({ value: line.staffId, label: line.staffName ?? 'Doula' });
		}
		return [{ value: '', label: 'No doula' }, ...named];
	}

	const doulaOf = (line: EditableLine) => doulaChoices(line).find((choice) => choice.value === line.staffId && choice.value !== '')?.label;

	const visitWords = (visit: VisitLine) =>
		[formatCalendarDay(visit.serviceDate), options?.serviceTypes.find((type) => type.value === visit.serviceType)?.label].filter(Boolean).join(', ');

	function clearNotices() {
		saved = '';
		addedIndex = undefined;
	}

	function addVisit(visit: VisitLine) {
		clearNotices();
		lines.push(toEditable(visit));
		addedIndex = lines.length - 1;
	}

	function addLine() {
		if (!options) return;
		clearNotices();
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

	async function removeLine(index: number) {
		clearNotices();
		submission.errors = [];
		lines.splice(index, 1);
		await tick();
		const next = lines.length === 0 ? 'no-lines' : `line-${Math.min(index, lines.length - 1)}-visit`;
		document.querySelector<HTMLElement>(`#${next}`)?.focus();
	}

	function request(): FormError[] | { lines: object[]; includeContractPrice: boolean; includeHours: boolean; includeBirthDate: boolean } {
		const errors: FormError[] = [];
		const body = lines.map((line, index) => {
			const date = joinCalendarDay(line.date, 'Date of service');
			if (!date.ok) errors.push(dateRefusalError(`line-${index}-date`, date));
			else if (date.value === '') errors.push({ message: 'Enter the date of service', targetId: dateFieldId(`line-${index}-date`, 'month') });
			const chargeCents = dollarsToCentsOrZero(line.charge);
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
		return errors.length > 0
			? errors
			: {
					lines: body,
					includeContractPrice: isContractPriceIncluded,
					includeHours: isHoursIncluded && hasPostpartumLine,
					includeBirthDate: isBirthDateIncluded && hasPostpartumLine
				};
	}

	async function handleSubmit(event: SubmitEvent) {
		event.preventDefault();
		const isChecking = shouldCheck;
		shouldCheck = false;
		clearNotices();
		await submission.run(
			async () => {
				const body = request();
				if (Array.isArray(body)) return body;
				take(await saveSuperbillLines(practiceId, engagementId, superbillId, body));
				kept.sent();
				saved = 'Lines saved.';
			},
			(refusal) => orThrownErrors(fieldIds)(refusal)
		);
		if (isChecking && saved) await goto(checkHref);
	}

	async function deleteDraft() {
		deleteError = '';
		const refusal = await deleteSuperbillDraft(practiceId, engagementId, superbillId);
		if (refusal) {
			deleteError = refusal;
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
				<RecordFacts
					facts={[
						{ label: 'Paid so far', value: formatMoney(amountPaidCents, 'usd') },
						{ label: 'On lines', value: formatMoney(onLinesCents + onOtherCents, 'usd') },
						{ label: 'Left', value: formatMoney(leftCents, 'usd'), tone: leftCents < 0 ? 'overdue' : undefined }
					]}
					isPacked
				/>
				{#if leftCents < 0}
					<Notice variant="info" message="The lines come to more than has been paid. A Superbill can't be issued until they come to no more." />
				{/if}
				<ErrorSummary errors={submission.errors} />
				{#if saved}
					<Notice variant="status" message={saved} />
				{/if}

				<!-- typed-work:ignore: `keepsAnswers` keeps the lines, which a person adds and removes. -->
				<StackedForm onSubmit={handleSubmit}>
						<stack-l space="var(--space-4)">
							{#if lines.length === 0}
								<div class="empty" id="no-lines" tabindex="-1"><Text text="No lines yet. Add a line for care you gave." /></div>
							{/if}
							{#each lines as line, index (index)}
								{@const dateRefusal = dateGroupRefusal(submission.errors, `line-${index}-date`)}
								{@const visitError = submission.errorFor(`line-${index}-visit`)}
								<section class="line" aria-label="Line {index + 1}" id="line-{index}-visit" tabindex="-1">
									<stack-l space="var(--space-3)">
										<Heading level={2} variant="card" text="Line {index + 1}{doulaOf(line) ? `, ${doulaOf(line)}` : ''}" />
										{#if addedIndex === index}
											<Notice variant="status" message="Line {index + 1} added from the Visit." isFocusedOnAppear />
										{/if}
										{#if visitError}
											<Notice variant="error" message={visitError} />
										{/if}
										{#if linesWithNoHours.includes(index + 1)}
											<Notice
												variant="error"
												message={line.hoursGap!}
												link={line.visitId ? { href: `${recordHref}#visit-${line.visitId}`, label: 'Open the Visit' } : undefined}
											/>
										{/if}
										<DateFields
											legend="Date of service"
											hint="For example, 4 23 2027 for April 23, 2027."
											name="line-{index}-date"
											parts={line.date}
											onChange={(next) => (line.date = next)}
											error={dateRefusal?.message}
											invalidField={dateRefusal?.fields}
										/>
										<RadioGroup
											legend="Care given"
											fieldId={`line-${index}-type`}
											findLabel="Find a kind of care"
											options={offered.serviceTypes}
											value={line.serviceType}
											onChange={(value) => (line.serviceType = value as typeof line.serviceType)}
											error={submission.errorFor(`line-${index}-type`)}
										/>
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
										<FieldRow>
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
										</FieldRow>
										<RadioGroup
											legend="Place of service"
											fieldId={`line-${index}-place`}
											findLabel="Find a place"
											options={offered.placesOfService}
											value={line.placeOfService}
											onChange={(value) => (line.placeOfService = value)}
											error={submission.errorFor(`line-${index}-place`)}
										/>
										<RadioGroup
											legend="Diagnosis code"
											fieldId={`line-${index}-diagnosis`}
											findLabel="Find a code"
											options={offered.diagnosisCodes}
											value={line.diagnosisCode}
											onChange={(value) => (line.diagnosisCode = value)}
											error={submission.errorFor(`line-${index}-diagnosis`)}
										/>
										<RadioGroup
											legend="Doula"
											fieldId={`line-${index}-doula`}
											findLabel="Find a Doula"
											options={doulaChoices(line)}
											value={line.staffId}
											onChange={(value) => (line.staffId = value)}
											error={submission.errorFor(`line-${index}-doula`)}
										/>
										<LabeledField id="line-{index}-charge" label="Charge" width={10} error={submission.errorFor(`line-${index}-charge`)}>
											{#snippet children({ id, describedBy, invalid, width })}
												<MoneyInput {id} {describedBy} {invalid} {width} value={line.charge} onInput={(value) => (line.charge = value)} />
											{/snippet}
										</LabeledField>
										<div><Button label="Remove line {index + 1}" variant="secondary" onClick={() => removeLine(index)} /></div>
									</stack-l>
								</section>
							{/each}
						</stack-l>

						{#if visitsToAdd.length > 0}
							<stack-l space="var(--space-3)">
								<Heading level={2} variant="card" text="Visits not on a line" />
								<ul class="visits">
									{#each visitsToAdd as visit (visit.visitId)}
										<li>
											<span class="visit">
												<span class="what">{visitWords(visit)}</span>
												<span class="who">{visit.staffName}</span>
											</span>
											<Button label="Add" variant="secondary" size="sm" ariaLabel="Add, {visitWords(visit)}, {visit.staffName}" onClick={() => addVisit(visit)} />
										</li>
									{/each}
								</ul>
							</stack-l>
						{/if}

						{#if contractPrice || isContractPriceIncluded}
							<LabeledField
								id="contract-price"
								label="Include the Contract price and what isn't paid"
								error={submission.errorFor('contract-price') ?? contractPriceRefusal}
								orientation="inline"
							>
								{#snippet children(control)}
									<Checkbox {...control} checked={isContractPriceIncluded} onChange={(checked) => (isContractPriceIncluded = checked)} />
								{/snippet}
							</LabeledField>
						{/if}

						{#if hasPostpartumLine}
							<LabeledField
								id="hours"
								label={hasRate ? 'Include the hours and the Contract rate' : 'Include the hours'}
								error={linesWithNoHours.length > 0 ? `No hours on ${linesWithNoHours.length === 1 ? 'line' : 'lines'} ${linesWithNoHours.join(', ')}` : undefined}
								orientation="inline"
							>
								{#snippet children(control)}
									<Checkbox {...control} checked={isHoursIncluded} onChange={(checked) => (isHoursIncluded = checked)} />
								{/snippet}
							</LabeledField>
							{#if birthDate}
								<LabeledField id="birth-date" label="Include the date of the birth, {formatCalendarDay(birthDate)}" orientation="inline">
									{#snippet children(control)}
										<Checkbox {...control} checked={isBirthDateIncluded} onChange={(checked) => (isBirthDateIncluded = checked)} />
									{/snippet}
								</LabeledField>
							{/if}
						{/if}

						<FormActions>
							<Button label="Add a line" variant="secondary" onClick={addLine} />
							<Button label="Save lines" type="submit" variant="secondary" loading={submission.isSubmitting} />
							<Button label="Save and check your answers" type="submit" onClick={() => (shouldCheck = true)} loading={submission.isSubmitting} />
						</FormActions>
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
		.line {
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
			padding: var(--space-4);
		}

		.line:focus-visible,
		.empty:focus-visible {
			outline: var(--focus-ring-width) solid var(--color-primary);
			outline-offset: var(--focus-ring-offset);
		}

		.visits {
			display: grid;
			gap: var(--space-2);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.visits li {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-2) var(--space-3);
			padding: var(--space-3) var(--space-4);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
		}

		.visit {
			display: grid;
			flex: 1 1 calc(15 * var(--digit-width));
			max-inline-size: calc(30 * var(--digit-width));
			min-inline-size: 0;
			overflow-wrap: anywhere;
		}

		.what {
			font-weight: var(--font-weight-semibold);
		}

		.who {
			color: var(--color-on-surface-variant);
		}
	}
</style>
