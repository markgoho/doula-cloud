<script lang="ts">
	import { keepsTyped } from '#lib/components/keepsTyped.svelte.js';
	import { actStatus } from '#lib/actStatus.svelte.js';
	import { onMount } from 'svelte';
	import { apiFetchWithSession } from '#lib/api.js';
	import { formatActivityDay, formatCalendarDay } from '#lib/dates.js';
	import {
		PAYER_SEX_OPTIONS,
		checkEligibility,
		endPayer,
		isCheckedKind,
		isCheckable,
		loadPayerOffer,
		loadPayerPeriods,
		requiresJurisdiction,
		requiresMemberId,
		payerKindOptions,
		payerLabel,
		recordPayer,
		type PayerKind,
		type PayerOffer,
		type PayerPeriod
	} from '#lib/engagementPayer.js';
	import { connectionOr, errorsFromCause, SERVICE_PROBLEM } from '#lib/formErrors.js';
	import { FormSubmission, type FormError } from '#lib/formSubmission.svelte.js';
	import { dateFieldId, dateGroupRefusal, dateRefusalError, EMPTY_DATE_PARTS, joinCalendarDay, type DateParts } from '#lib/intakeDate.js';
	import { PageRead } from '#lib/pageRead.svelte.js';
	import { WORK_STATES } from '#lib/workStates.js';
	import { cancelOnEscape } from '#lib/components/cancelOnEscape.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Select from '#lib/components/atoms/Select.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import DateFields from '#lib/components/molecules/DateFields.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import RadioGroup, { radioFieldId } from '#lib/components/molecules/RadioGroup.svelte';
	import ReadFailure from '#lib/components/molecules/ReadFailure.svelte';

	interface Properties {
		practiceId: string;
		engagementId: string;
		read?: PageRead<PayerPeriod[]>;
		/**
		Whoever may write the Engagement's other facts.
		*/
		canWrite: boolean;
		/**
		Whether Medicaid billing is on (#4608): without it no Payer is checked, so nothing here says one was not.
		*/
		isBillingOn: boolean;
		/**
		Today in the Practice's zone, `YYYY-MM-DD`.
		*/
		today: string;
		timeZone: string;
		/**
		Called once a Payer is recorded, ended or checked and the list has been read again.
		*/
		onChanged?: () => void | Promise<void>;
	}

	let { practiceId, engagementId, read = new PageRead<PayerPeriod[]>(), canWrite, isBillingOn, today, timeZone, onChanged }: Properties = $props();

	const KIND_NAME = 'payer-kind';
	const SEX_NAME = 'payer-sex';
	const FROM_NAME = 'payer-from';
	const TO_NAME = 'payer-to';
	const ids = {
		kind: radioFieldId(KIND_NAME, payerKindOptions(false)[0].value),
		jurisdiction: 'payer-jurisdiction',
		memberId: 'payer-member-id',
		sex: radioFieldId(SEX_NAME, PAYER_SEX_OPTIONS[0].value),
		effectiveFrom: dateFieldId(FROM_NAME, 'month'),
		effectiveTo: dateFieldId(TO_NAME, 'month')
	};

	const periods = $derived((read.value ?? []).toReversed());
	const hasOpenPeriod = $derived(periods.some((item) => item.effectiveTo === undefined));
	let offer = $state<PayerOffer>();
	let mode = $state<'idle' | 'record' | 'end'>('idle');
	let endingId = $state('');
	let refocused = $state<'record' | 'offer' | 'end'>();
	let kind = $state<PayerKind>();
	let jurisdiction = $state('');
	let memberId = $state('');
	let sex = $state<string>();
	let fromParts = $state<DateParts>({ ...EMPTY_DATE_PARTS });
	let toParts = $state<DateParts>({ ...EMPTY_DATE_PARTS });
	const payerActed = actStatus();
	let checkingId = $state('');
	let checkError = $state('');
	const heard = $state<Record<string, PayerPeriod>>({});
	const submission = new FormSubmission();

	const failureMessage = (cause: unknown) => connectionOr(cause, "We couldn't load who pays.");
	const load = () => read.load(() => loadPayerPeriods(apiFetchWithSession, practiceId, engagementId), failureMessage);

	const readAgain = async () => void (await read.refresh(() => loadPayerPeriods(apiFetchWithSession, practiceId, engagementId), failureMessage));

	onMount(async () => {
		await load();
		if (!canWrite) return;
		try {
			offer = await loadPayerOffer(apiFetchWithSession, practiceId, engagementId);
		} catch {
			offer = undefined;
		}
	});

	let openedFrom: typeof refocused;
	const offerWords = $derived(offer ? payerLabel(offer) : '');
	const isOfferShown = $derived(canWrite && offer !== undefined && periods.length === 0 && mode === 'idle');

	function openRecord(from?: PayerOffer) {
		mode = 'record';
		refocused = undefined;
		openedFrom = from ? 'offer' : 'record';
		payerActed.clear();
		submission.errors = [];
		kind = from?.kind;
		jurisdiction = from?.jurisdiction ?? '';
		memberId = from?.memberId ?? '';
		sex = from?.sex;
		fromParts = { ...EMPTY_DATE_PARTS };
	}

	function openEnd(item: PayerPeriod) {
		mode = 'end';
		endingId = item.id;
		refocused = undefined;
		openedFrom = 'end';
		payerActed.clear();
		submission.errors = [];
		toParts = { ...EMPTY_DATE_PARTS };
	}

	function close() {
		refocused = openedFrom;
		mode = 'idle';
		submission.errors = [];
	}

	function mapRefusal(refusal: unknown): FormError[] {
		return Array.isArray(refusal) ? refusal : errorsFromCause(refusal, ids);
	}

	async function submitRecord(event: SubmitEvent) {
		event.preventDefault();
		await submission.run(async () => {
			const from = joinCalendarDay(fromParts, 'Start date');
			if (!from.ok) return [dateRefusalError(FROM_NAME, from)];
			const period = await recordPayer(apiFetchWithSession, practiceId, engagementId, {
				kind: kind ?? ('' as PayerKind),
				jurisdiction,
				plan: '',
				memberId,
				sex: sex ?? '',
				effectiveFrom: from.value
			});
			heard[period.id] = period;
			mode = 'idle';
			offer = undefined;
			await readAgain();
			payerActed.say(`${payerLabel(period)} recorded from ${formatCalendarDay(period.effectiveFrom)}.`);
			await onChanged?.();
		}, mapRefusal);
	}

	async function submitEnd(event: SubmitEvent) {
		event.preventDefault();
		await submission.run(async () => {
			const to = joinCalendarDay(toParts, 'Last day');
			if (!to.ok) return [dateRefusalError(TO_NAME, to)];
			if (to.value === '') return [{ message: 'Enter the last day this Payer covers', targetId: ids.effectiveTo }];
			const period = await endPayer(apiFetchWithSession, practiceId, engagementId, endingId, to.value);
			mode = 'idle';
			await readAgain();
			payerActed.say(`${payerLabel(period)} ends on ${formatCalendarDay(to.value)}.`);
			await onChanged?.();
		}, mapRefusal);
	}

	async function check(item: PayerPeriod) {
		checkingId = item.id;
		checkError = '';
		try {
			heard[item.id] = await checkEligibility(apiFetchWithSession, practiceId, engagementId, item.id);
			await readAgain();
			await onChanged?.();
		} catch (error) {
			checkError = error instanceof Error && error.message ? error.message : SERVICE_PROBLEM;
		} finally {
			checkingId = '';
		}
	}

	const latest = (item: PayerPeriod): PayerPeriod => ({ ...item, ...heard[item.id], effectiveTo: item.effectiveTo });

	const confirmedWords = (item: PayerPeriod) =>
		item.confirmedAt ? `Confirmed ${formatActivityDay(item.confirmedAt, timeZone)}` : 'Not confirmed';

	const coverageWords = (item: PayerPeriod) => {
		const lastCheck = item.lastCheck;
		if (!lastCheck?.coverageFrom) return '';
		return lastCheck.coverageThrough
			? `Payer says ${formatCalendarDay(lastCheck.coverageFrom)} to ${formatCalendarDay(lastCheck.coverageThrough)}`
			: `Payer says from ${formatCalendarDay(lastCheck.coverageFrom)}`;
	};

	const datesOf = (item: PayerPeriod) =>
		item.effectiveTo
			? `${formatCalendarDay(item.effectiveFrom)} to ${formatCalendarDay(item.effectiveTo)}`
			: `From ${formatCalendarDay(item.effectiveFrom)}`;

	const fromRefusal = $derived(dateGroupRefusal(submission.errors, FROM_NAME));
	const toRefusal = $derived(dateGroupRefusal(submission.errors, TO_NAME));
	const endingLabel = $derived(payerLabel(periods.find((item) => item.id === endingId) ?? { kind: 'private_pay' }));
</script>

<stack-l space="var(--space-3)">
	{#if read.state.status === 'loading'}
		<Skeleton label="Loading who pays" />
	{:else if read.state.status === 'failed'}
		<ReadFailure message={read.state.message} variant="secondary" onRetry={readAgain} />
	{:else}
		{#if periods.length === 0}
			<Text text="Private pay" />
		{:else}
			<ul class="payers">
				{#each periods.map((entry) => latest(entry)) as item (item.id)}
					<li>
						<span class="what">{payerLabel(item)}</span>
						<span>{datesOf(item)}</span>
						{#if isBillingOn && isCheckedKind(item.kind)}
							<span>{confirmedWords(item)}</span>
						{/if}
						{#if isBillingOn && item.checkOpensOn}
							<span role="status">Eligibility check opens {formatCalendarDay(item.checkOpensOn)}</span>
						{/if}
						{#if item.lastCheck}
							<div role="status" class="check">
								<p>{item.lastCheck.message}</p>
								{#if item.lastCheck.planName}
									<p>Plan: {item.lastCheck.planName}</p>
								{/if}
								{#if coverageWords(item)}
									<p>{coverageWords(item)}</p>
								{/if}
							</div>
						{/if}
						{#if canWrite && isBillingOn && isCheckedKind(item.kind) && isCheckable(item, today)}
							<div>
								<Button
									label="Check eligibility"
									variant="secondary"
									onClick={() => check(item)}
									loading={checkingId === item.id}
								/>
							</div>
						{/if}
						{#if canWrite && item.effectiveTo === undefined && mode !== 'end'}
							<div>
								<Button
									label="End {payerLabel(item)}"
									variant={item.lastCheck?.outcome === 'not_covered' ? 'secondary' : 'link'}
									focusOnAppearing={refocused === 'end'}
									onClick={() => openEnd(item)}
								/>
							</div>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}

		{#if checkError}
			<Notice variant="error" message={checkError} />
		{/if}

		{#if payerActed.message}
			<Notice variant="status" message={payerActed.message} isFocusedOnAppear />
		{/if}

		{#if isOfferShown && offer}
			<stack-l space="var(--space-2)">
				<Text text="This Client was paid by {offerWords} for earlier care, with a member ID on file." />
				<div><Button label="Use these details" variant="secondary" focusOnAppearing={refocused === 'offer'} onClick={() => openRecord(offer)} /></div>
			</stack-l>
		{/if}

		{#if mode === 'record'}
			<!-- stacked-form:ignore: #1108 -- an in-place form inside the Payer section, which stacks its own fields. -->
			<form onsubmit={submitRecord} novalidate {@attach cancelOnEscape(close)} {@attach keepsTyped(() => `payer:${engagementId}`)}>
				<stack-l space="var(--space-3)">
					<Heading level={3} text={hasOpenPeriod ? 'Change who pays' : 'Record who pays'} focusOnAppearing />
					<ErrorSummary errors={submission.errors} />
					<RadioGroup
						legend="Who pays"
						name={KIND_NAME}
						options={payerKindOptions(isBillingOn)}
						value={kind}
						onChange={(value) => (kind = value)}
						error={submission.errorFor(ids.kind)}
					/>
					{#if kind && requiresJurisdiction(kind)}
						<LabeledField id={ids.jurisdiction} label="State" error={submission.errorFor(ids.jurisdiction)}> <!-- contact:ignore -- an editable field, not a drawn address -->
							{#snippet children({ id, describedBy, invalid })}
								<Select
									{id}
									{describedBy}
									{invalid}
									bind:value={jurisdiction}
									placeholder="Choose a state"
									options={WORK_STATES.map((state) => ({ value: state.code, label: state.name }))}
									width={20}
								/>
							{/snippet}
						</LabeledField>
					{/if}
					{#if kind && requiresMemberId(kind)}
						<LabeledField
							id={ids.memberId}
							label="Member ID"
							hint="Exactly as the payer writes it, from the card or the payer's record."
							error={submission.errorFor(ids.memberId)}
						>
							{#snippet children({ id, describedBy, invalid })}
								<TextInput {id} {describedBy} {invalid} value={memberId} onInput={(value) => (memberId = value)} autocomplete="off" width={20} />
							{/snippet}
						</LabeledField>
						<RadioGroup
							legend="Sex the payer records for the Client"
							name={SEX_NAME}
							options={PAYER_SEX_OPTIONS}
							value={sex as 'F' | 'M' | 'U' | undefined}
							onChange={(value) => (sex = value)}
							error={submission.errorFor(ids.sex)}
							isInline
						/>
					{/if}
					<DateFields
						name={FROM_NAME}
						legend="Covers from"
						hint={hasOpenPeriod ? 'The Payer now recorded ends the day before. For example, 4 23 2027.' : 'For example, 4 23 2027.'}
						parts={fromParts}
						onChange={(parts) => (fromParts = parts)}
						error={fromRefusal?.message}
						invalidField={fromRefusal?.fields}
					/>
					<FormActions>
						<Button type="submit" label={hasOpenPeriod ? 'Change who pays' : 'Record who pays'} loading={submission.isSubmitting} />
						<Button label="Cancel" variant="secondary" onClick={close} />
					</FormActions>
				</stack-l>
			</form>
		{:else if mode === 'end'}
			<!-- stacked-form:ignore: #1108 -- an in-place form inside the Payer section, which stacks its own fields. -->
			<form onsubmit={submitEnd} novalidate {@attach cancelOnEscape(close)} {@attach keepsTyped(() => `payer-end:${engagementId}`)}>
				<stack-l space="var(--space-3)">
					<Heading level={3} text="End {endingLabel}" focusOnAppearing />
					<ErrorSummary errors={submission.errors} />
					<DateFields
						name={TO_NAME}
						legend="Last day {endingLabel} covers"
						hint="For example, 4 23 2027."
						parts={toParts}
						onChange={(parts) => (toParts = parts)}
						error={toRefusal?.message}
						invalidField={toRefusal?.fields}
					/>
					<FormActions>
						<Button type="submit" label="End {endingLabel}" loading={submission.isSubmitting} />
						<Button label="Cancel" variant="secondary" onClick={close} />
					</FormActions>
				</stack-l>
			</form>
		{:else if canWrite && !isOfferShown}
			<div>
				<Button
					label={hasOpenPeriod ? 'Change who pays' : 'Record who pays'}
					variant="secondary"
					focusOnAppearing={refocused === 'record'}
					onClick={() => openRecord()}
				/>
			</div>
		{/if}
		{#if read.refreshError}
			<Notice variant="error" message={read.refreshError} />
		{/if}
	{/if}
</stack-l>

<style>
	@layer components {
		.payers {
			display: grid;
			gap: var(--space-3);
			margin: 0;
			padding: 0;
			list-style: none;
		}

		.payers li {
			display: grid;
			justify-items: start;
			gap: var(--space-1);
			padding: var(--space-4);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
			overflow-wrap: anywhere;
		}

		.payers li > span:not(.what) {
			color: var(--color-on-surface-variant);
		}

		.check {
			margin-block: var(--space-2);
		}

		.check p {
			margin: 0;
		}

		.what {
			font-weight: var(--font-weight-semibold);
		}
	}
</style>
