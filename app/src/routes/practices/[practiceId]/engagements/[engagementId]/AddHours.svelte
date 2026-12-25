<script lang="ts">
	import type { Snippet } from 'svelte';
	import { actStatus } from '#lib/actStatus.svelte.js';
	import {
		ADDED_HOURS_FIELD_IDS,
		ContractMoved,
		addedPriceCents,
		agreedHours,
		askedHours,
		leftWithThese,
		moreHoursWords,
		waitingHours
	} from '#lib/addedHours.js';
	import { formatInstantThisYear } from '#lib/dates.js';
	import { isFormErrors, SERVICE_PROBLEM } from '#lib/formErrors.js';
	import { FormSubmission, orThrownErrors } from '#lib/formSubmission.svelte.js';
	import type { HoursBalance } from '#lib/hours.js';
	import { formatAmount } from '#lib/invoice.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import AmountField from '#lib/components/molecules/AmountField.svelte';
	import ErrorSummary from '#lib/components/molecules/ErrorSummary.svelte';
	import FieldRow from '#lib/components/molecules/FieldRow.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import StatusCard from '#lib/components/molecules/StatusCard.svelte';
	import StatusCardList from '#lib/components/molecules/StatusCardList.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import Drawer from '#lib/components/organisms/Drawer.svelte';
	import type { ContractSection } from './contractSection.svelte.js';

	/*
	 * Hours added to a Contract sold by the hour (#4284), around the hours
	 * left: the set waiting for the Client above them, and the way to add one below.
	 */
	interface Properties {
		section: Pick<ContractSection, 'contract' | 'canDecide' | 'addHours' | 'withdrawHours'>;
		balances: readonly HoursBalance[];
		clientName: string;
		firstName: string;
		timeZone: string;
		/**
		Care goes on and the Client's record stands.
		*/
		canAdd: boolean;
		children: Snippet;
	}

	let { section, balances, clientName, firstName, timeZone, canAdd, children }: Properties = $props();

	const acted = actStatus();
	const submission = new FormSubmission();
	let isAdding = $state(false);
	let typed = $state({ hours: '', overnightHours: '' });
	let isWithdrawing = $state(false);
	let refusal = $state('');

	const contract = $derived(section.contract);
	const terms = $derived(contract?.status === 'signed' && contract.postpartumHours?.included === false ? contract.postpartumHours : undefined);
	const hasOvernight = $derived(terms?.overnightHourlyCents !== undefined);
	const waiting = $derived(waitingHours(contract));
	const isOffered = $derived(canAdd && section.canDecide && terms !== undefined && !waiting);
	const priceNow = $derived(contract?.amountCents ?? 0);
	const asked = $derived(askedHours(typed, hasOvernight));
	const priceOfThese = $derived(contract && !isFormErrors(asked) ? addedPriceCents(asked, contract, [...balances]) : undefined);
	const left = $derived(isFormErrors(asked) ? '' : leftWithThese(asked, balances));
	const fieldIds = ADDED_HOURS_FIELD_IDS;

	function open() {
		acted.clear();
		refusal = '';
		typed = { hours: '', overnightHours: '' };
		submission.errors = [];
		isAdding = true;
	}

	async function send(event: SubmitEvent) {
		event.preventDefault();
		await submission.run(async () => {
			if (isFormErrors(asked)) return asked;
			try {
				await section.addHours(asked);
			} catch (error_) {
				if (error_ instanceof ContractMoved || !waitingHours(section.contract)) throw error_;
				isAdding = false;
				refusal = error_ instanceof Error ? error_.message : SERVICE_PROBLEM;
				return;
			}
			isAdding = false;
			acted.say(`Sent to ${clientName}`);
		}, orThrownErrors(fieldIds));
	}

	async function withdraw(id: string) {
		acted.clear();
		refusal = '';
		isWithdrawing = true;
		try {
			await section.withdrawHours(id);
			acted.say('Hours withdrawn');
		} catch (error_) {
			refusal = error_ instanceof Error ? error_.message : SERVICE_PROBLEM;
		} finally {
			isWithdrawing = false;
		}
	}

	const errorFor = (id: string) => submission.errorFor(id);
	const wasAgreed = $derived(agreedHours(contract).length > 0);
</script>

{#if acted.message}
	<Notice variant="status" message={acted.message} isFocusedOnAppear />
{/if}
{#if refusal}
	<Notice variant="error" message={refusal} isFocusedOnAppear />
{/if}

{#if waiting}
	{#snippet foot()}
		<Button label="Withdraw" ariaLabel="Withdraw {moreHoursWords(waiting)}" variant="secondary" size="sm" onClick={() => withdraw(waiting.id)} loading={isWithdrawing} />
	{/snippet}
	<StatusCardList>
		<StatusCard
			hue="warning"
			icon="clock-counter-clockwise"
			status="Waiting for {clientName}"
			title={moreHoursWords(waiting)}
			figure={waiting.amountCents === undefined ? undefined : formatAmount(waiting.amountCents)}
			foot={section.canDecide ? foot : undefined}
		>
			<span>Sent {formatInstantThisYear(waiting.added.at, timeZone)} by {waiting.added.by}</span>
		</StatusCard>
	</StatusCardList>
{/if}

<stack-l space="var(--space-4)">
	{@render children()}
	{#if isOffered}
		<cluster-l space="var(--space-3)">
			<Button label={wasAgreed ? 'Add more hours' : 'Add hours'} icon="plus" variant="secondary" onClick={open} />
		</cluster-l>
	{/if}
</stack-l>

<Drawer bind:open={isAdding} heading="Add hours" description={clientName} initialFocus="first-field">
	{#if isAdding && terms}
		<StackedForm onSubmit={send} onCancel={() => (isAdding = false)} keeps="add-hours">
			{#if submission.errors.length > 0}
				<ErrorSummary errors={submission.errors} />
			{/if}
			<FieldRow>
				<AmountField
					id={fieldIds.minutes}
					label={hasOvernight ? 'Hours, daytime' : 'Hours'}
					unit="hours"
					value={typed.hours}
					error={errorFor(fieldIds.minutes)}
					onInput={(hours) => (typed.hours = hours)}
				/>
				{#if hasOvernight}
					<AmountField
						id={fieldIds.overnightMinutes}
						label="Hours, overnight"
						unit="hours"
						value={typed.overnightHours}
						error={errorFor(fieldIds.overnightMinutes)}
						onInput={(overnightHours) => (typed.overnightHours = overnightHours)}
					/>
				{/if}
			</FieldRow>
			<div aria-live="polite">
				<SummaryList
					rows={[
						{ label: hasOvernight ? 'Daytime rate, per hour' : 'Hourly rate', value: formatAmount(terms.hourlyCents!) },
						...(hasOvernight ? [{ label: 'Overnight rate, per hour', value: formatAmount(terms.overnightHourlyCents!) }] : []),
						{ label: 'Contract price now', value: formatAmount(priceNow) },
						...(priceOfThese === undefined
							? []
							: [
									{ label: 'These hours', value: formatAmount(priceOfThese) },
									{ label: 'New Contract price', value: formatAmount(priceNow + priceOfThese) },
									...(left ? [{ label: 'With these hours', value: left }] : [])
								])
					]}
					isCompact
				/>
			</div>
			<FormActions>
				<Button label="Send to {firstName}" type="submit" loading={submission.isSubmitting} />
				<Button label="Cancel" variant="secondary" onClick={() => (isAdding = false)} />
			</FormActions>
		</StackedForm>
	{/if}
</Drawer>
