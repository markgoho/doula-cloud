<script lang="ts">
	/*
	 * Sending an Invoice, one question at a time (#3299, ADR-0055), in place of
	 * the Client's Invoices while it is open. What has been answered stays listed
	 * above the question, each with a Change, and Cancel leaves from any of them.
	 * The last step sends; nothing before it does. Which question is next is
	 * `InvoicePlanning`'s.
	 */
	import { untrack } from 'svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Details from '#lib/components/atoms/Details.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import MoneyInput from '#lib/components/atoms/MoneyInput.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import CheckboxGroup from '#lib/components/molecules/CheckboxGroup.svelte';
	import DateRangeFields from '#lib/components/molecules/DateRangeFields.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import HoursToBill from '#lib/components/molecules/HoursToBill.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import RadioGroup from '#lib/components/molecules/RadioGroup.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import { keepsAnswers } from '#lib/components/keepsTyped.svelte.js';
	import type { FormError } from '#lib/formErrors.js';
	import { shortAmount } from '#lib/invoice.js';
	import { hasHoursToBill } from '#lib/invoiceHours.js';
	import { invoiceEmails } from '#lib/invoiceEmails.js';
	import { ANOTHER_DAY, CHECK, InvoicePlanning, NOT_NOW, type InvoicePlan, type InvoicePlanFacts } from '#lib/invoicePlan.svelte.js';

	interface Properties {
		facts: InvoicePlanFacts;
		/**
		"Send" where the Client gets an email, and "Create" where none reaches them.
		*/
		verb: 'Send' | 'Create';
		/**
		Who is emailed now, or why nobody is.
		*/
		emailLine: string;
		onSend: (plan: InvoicePlan) => Promise<void>;
		onCancel: () => void;
	}

	let { facts, verb, emailLine, onSend, onCancel }: Properties = $props();

	const id = $props.id();
	const planning = new InvoicePlanning(id, () => facts);
	let isSending = $state(false);

	keepsAnswers(
		untrack(() => (facts.loadHours ? 'bill-hours' : 'send-invoice')),
		() => planning.answers,
		(kept) => planning.restore(kept)
	);

	const question = $derived(planning.question);
	// Escape is Cancel only while there is nothing to lose.
	const onEscape = $derived(planning.answered.length === 0 ? onCancel : undefined);
	const rows = $derived([
		...planning.answered,
		...(planning.current === CHECK && planning.restCents === 0 && planning.leftAfterCents > 0 ? [{ label: 'Left to bill after this', value: shortAmount(planning.leftAfterCents), changes: '', key: 'left' }] : [])
	]);
	const emails = $derived(facts.isEmailed ? invoiceEmails(planning.count, planning.chosenReminders.length > 0) : []);

	const errors = $derived.by((): FormError[] => {
		const { fill } = planning;
		if (!fill || question?.kind !== 'hours') return planning.errors;
		return [
			...(fill.fromError ? [{ message: fill.fromError, targetId: `${id}-days-from` }] : []),
			...(fill.toError ? [{ message: fill.toError, targetId: `${id}-days-to` }] : []),
			...(fill.error ? [{ message: fill.error }] : []),
			...planning.errors
		];
	});

	async function answer(event: SubmitEvent) {
		event.preventDefault();
		await planning.next();
	}

	async function send(event: SubmitEvent) {
		event.preventDefault();
		planning.errors = [];
		isSending = true;
		try {
			await onSend(planning.plan);
		} catch (error_) {
			await planning.refused(error_);
		} finally {
			isSending = false;
		}
	}
</script>

{#snippet answered()}
	{#if rows.length > 0}
		<SummaryList {rows}>
			{#snippet action(row, describedBy)}
				<Button label="Change" variant="link" {describedBy} onClick={() => planning.go(row.key)} />
			{/snippet}
		</SummaryList>
	{/if}
{/snippet}

{#snippet problems()}
	{#if errors.length > 0}<ErrorSummary {errors} />{/if}
{/snippet}

{#if question}
	{@const title = planning.title(question)}
	{@const name = planning.fieldId(question)}
	{@render answered()}
	{#key question.key}
		<!-- typed-work:ignore: `keepsAnswers` above keeps every question's answer, not only the one on screen. -->
		<StackedForm onSubmit={answer} onCancel={onEscape}>
			<Heading level={3} variant="section" text={title} focusOnAppearing />
			{@render problems()}
			{#if question.kind === 'mode'}
				<RadioGroup
					legend={title}
					isLegendHidden
					hint="You answer this one time. A Practice Owner can change it later in Settings."
					{name}
					options={planning.modeOptions}
					value={planning.mode}
					onChange={(value) => (planning.mode = value)}
					error={planning.fieldError}
				/>
			{:else if question.kind === 'hours'}
				{@render hoursQuestion()}
			{:else if question.kind === 'how'}
				<RadioGroup
					legend={title}
					isLegendHidden
					{name}
					options={planning.howOptions}
					value={planning.how}
					onChange={(value) => planning.pickHow(value)}
					error={planning.fieldError}
				/>
			{:else if question.kind === 'part'}
				<LabeledField id={name} label="Amount (USD)" hint="Up to {shortAmount(facts.leftCents!)}" error={planning.fieldError} width={10}>
					{#snippet children({ id: fieldId, describedBy, invalid, width })}
						<MoneyInput id={fieldId} {describedBy} {invalid} {width} value={planning.part} onInput={(value) => (planning.part = value)} />
					{/snippet}
				</LabeledField>
			{:else if question.kind === 'due'}
				<RadioGroup
					legend={title}
					isLegendHidden
					{name}
					options={[
						...planning.dueOptions(question.index).map(({ value, label, day }) => ({ value, label, description: planning.say(day) })),
						{ value: ANOTHER_DAY, label: 'Another day' },
						...(planning.canWait(question.index) ? [{ value: NOT_NOW, label: 'Not now', description: 'You send it later' }] : [])
					]}
					value={planning.dues[question.index]!.choice}
					onChange={(value) => planning.pickDue(question.index, value)}
					error={planning.fieldError}
				/>
			{:else if question.kind === 'day'}
				{@const { typed } = planning.dues[question.index]!}
				<LabeledField id={name} label="Due on" hint={planning.weekWords(typed)?.replace('w', 'W')} error={planning.fieldError}>
					{#snippet children({ id: fieldId, describedBy, invalid })}
						<TextInput
							id={fieldId}
							{describedBy}
							{invalid}
							type="date"
							min={planning.earliestDay(question.index)}
							value={typed}
							onInput={(value) => planning.typeDay(question.index, value)}
						/>
					{/snippet}
				</LabeledField>
			{:else}
				<CheckboxGroup
					legend={title}
					isLegendHidden
					{name}
					options={planning.reminderOptions}
					value={planning.reminders}
					onChange={(value) => (planning.reminders = value)}
				/>
			{/if}
			<FormActions>
				{#if question.kind !== 'hours' || (planning.fill?.hours && hasHoursToBill(planning.fill.hours))}
					<Button label="Continue" type="submit" loading={planning.fill?.isLoading} />
				{/if}
				<Button label="Cancel" variant="secondary" onClick={onCancel} />
			</FormActions>
		</StackedForm>
	{/key}
{:else}
	<!-- typed-work:ignore: this step has no field, and `keepsAnswers` above keeps the answers. -->
	<StackedForm onSubmit={send} onCancel={onEscape}>
		<Heading level={3} variant="section" text="Check and {verb.toLowerCase()}" focusOnAppearing />
		{@render problems()}
		{@render answered()}
		<p class="email" id="{id}-email">{emailLine}</p>
		{#if emails.length > 0}
			<Details summary={emails.length > 1 ? 'See the emails' : 'See the email'}>
				<div class="emails">
					{#each emails as email (email.when)}
						<article aria-label="{email.when}: {email.subject}">
							<p class="when">{email.when}</p>
							<p class="subject">{email.subject}</p>
							{#each email.lines as line (line)}<p class:link={line === email.link}>{line}</p>{/each}
						</article>
					{/each}
				</div>
			</Details>
		{/if}
		<FormActions>
			<Button label={planning.sendLabel(verb)} type="submit" describedBy="{id}-email" loading={isSending} />
			<Button label="Cancel" variant="secondary" onClick={onCancel} />
		</FormActions>
	</StackedForm>
{/if}

<!-- #4761: the hours come first, so the days are one line until Change opens them. -->
{#snippet hoursQuestion()}
	{@const fill = planning.fill!}
	<SummaryList rows={[{ label: 'Dates', value: fill.shownWords, changes: 'the dates', isDetailShown: planning.isChoosingDays }]}>
		{#snippet action(row, describedBy)}
			<Button label="Change" variant="link" expanded={row.isDetailShown} {describedBy} onClick={() => planning.toggleDays()} />
		{/snippet}
		{#snippet detail()}
			<div class="days">
				<DateRangeFields id="{id}-days" bind:from={fill.from} bind:to={fill.to} fromError={fill.fromError || undefined} toError={fill.toError || undefined} />
				<Button label="Show hours" variant="secondary" loading={fill.isLoading} onClick={() => planning.didShowHours()} />
			</div>
		{/snippet}
	</SummaryList>
	{#if fill.hours}
		<HoursToBill hours={fill.hours} timeZone={facts.timeZone} />
	{:else if fill.isLoading}
		<Skeleton label="Loading the hours worked" />
	{/if}
{/snippet}

<style>
	@layer components {
		p {
			margin: 0;
			overflow-wrap: anywhere;
		}

		.email,
		.when {
			color: var(--color-on-surface-muted);
			font-size: var(--text-body-sm-size);
		}

		.emails {
			display: grid;
			gap: var(--space-3);
			padding-block-start: var(--space-3);
		}

		article {
			display: grid;
			gap: var(--space-2);
			padding: var(--space-4);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
		}

		.subject {
			font-weight: var(--font-weight-semibold);
		}

		.link {
			color: var(--color-primary);
			text-decoration: underline;
		}

		.days {
			display: flex;
			flex-wrap: wrap;
			align-items: flex-end;
			gap: var(--space-field) var(--space-related);
		}
	}
</style>
