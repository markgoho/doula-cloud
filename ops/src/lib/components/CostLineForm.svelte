<script lang="ts">
	import Button from '$ui/atoms/Button.svelte';
	import LabeledField from '$ui/molecules/LabeledField.svelte';
	import TextInput from '$ui/atoms/TextInput.svelte';
	import Textarea from '$ui/atoms/Textarea.svelte';
	import RadioGroup from '$ui/molecules/RadioGroup.svelte';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';
	import Heading from '$ui/atoms/Heading.svelte';
	import Link from '$ui/atoms/Link.svelte';
	import { resolve } from '$app/paths';
	import { CheckAct } from '../checkAct.svelte.ts';
	import type { StepUpDependencies } from '../stepUp.ts';
	import { monthName } from '../monthlyCredits.ts';
	import { money } from '../money.ts';
	import {
		COST_AMOUNT_FIELD,
		COST_KIND_FIELD,
		COST_KIND_TARGET,
		COST_NOTE_FIELD,
		COST_VENDOR_FIELD,
		costLineErrors,
		kindLabel,
		sendCostLine,
		type CostKind,
		type EnteredCostLine
	} from '../unitCost.ts';
	import StepUpFields from './StepUpFields.svelte';

	let {
		month,
		email,
		stepUp,
		onsignedout,
		fetcher = fetch
	}: {
		month: string | undefined;
		email: string;
		stepUp: StepUpDependencies;
		onsignedout: () => void | Promise<void>;
		fetcher?: typeof fetch;
	} = $props();

	const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
	const validMonth = $derived(month !== undefined && MONTH.test(month) ? month : undefined);

	let vendor = $state('');
	let kind = $state<CostKind | undefined>();
	let amount = $state('');
	let note = $state('');

	const act = new CheckAct<EnteredCostLine>({
		onsignedout: () => onsignedout(),
		stepUp: {
			email: () => email,
			freshIdToken: (...answers) => stepUp.freshIdToken(...answers),
			get fetcher() {
				return fetcher;
			}
		}
	});
	const errorFor = (field: string) => act.errors.find((error) => error.targetId === field)?.message;

	async function enter(event: SubmitEvent, chosen: string) {
		event.preventDefault();
		const answers = { month: chosen, vendor, kind, amount, note };
		const errors = costLineErrors(answers);
		if (errors.length > 0) return act.refuse(errors);
		await act.run((key) => sendCostLine(answers, key, fetcher));
	}

	function enterAnother(event: MouseEvent) {
		event.preventDefault();
		vendor = '';
		kind = undefined;
		amount = '';
		note = '';
		act.renew();
	}
</script>

<ErrorSummary errors={act.errors} />

{#if act.value}
	{@const line = act.value}
	<stack-l role="status">
		<Heading level={1} text="Cost line entered" focusOnAppearing />
		<dl>
			<dt>Month</dt>
			<dd>{monthName(line.month)}</dd>
			<dt>Vendor</dt>
			<dd>{line.vendor}</dd>
			<dt>Kind</dt>
			<dd>{kindLabel(line.kind)}</dd>
			<dt>Amount</dt>
			<dd>{money(line.amountCents)}</dd>
		</dl>
	</stack-l>
	<p>
		<Link
			href="{resolve('/costs/lines')}?month={encodeURIComponent(line.month)}"
			label="Enter another line"
			onClick={enterAnother}
		/>
	</p>
	<p><Link href="{resolve('/costs')}?month={encodeURIComponent(line.month)}" label="Back to Unit cost" /></p>
{:else if validMonth === undefined}
	<Heading level={1} text="Enter a cost line" />
	<p><Link href={resolve('/costs')} label="Choose a month on Unit cost" /></p>
{:else}
	<Heading level={1} text="Enter a cost line for {monthName(validMonth)}" />
	<form novalidate onsubmit={(event) => enter(event, validMonth)}>
		<stack-l>
			<LabeledField id={COST_VENDOR_FIELD} label="Vendor" error={errorFor(COST_VENDOR_FIELD)} width={30}>
				{#snippet children({ id, describedBy, invalid, width })}
					<TextInput {id} {describedBy} {invalid} {width} autocomplete="off" value={vendor} onInput={(next) => (vendor = next)} />
				{/snippet}
			</LabeledField>
			<RadioGroup
				name={COST_KIND_FIELD}
				legend="Kind"
				options={[
					{ value: 'platform', label: 'Platform' },
					{ value: 'overhead', label: 'Overhead' }
				]}
				value={kind}
				onChange={(next) => (kind = next)}
				error={errorFor(COST_KIND_TARGET)}
			/>
			<LabeledField id={COST_AMOUNT_FIELD} label="Amount in dollars" error={errorFor(COST_AMOUNT_FIELD)} width={10}>
				{#snippet children({ id, describedBy, invalid, width })}
					<TextInput
						{id}
						{describedBy}
						{invalid}
						{width}
						prefix="$"
						inputmode="decimal"
						autocomplete="off"
						value={amount}
						onInput={(next) => (amount = next)}
					/>
				{/snippet}
			</LabeledField>
			<LabeledField id={COST_NOTE_FIELD} label="Note" error={errorFor(COST_NOTE_FIELD)}>
				{#snippet children({ id, describedBy, invalid })}
					<Textarea {id} {describedBy} {invalid} value={note} onInput={(next) => (note = next)} />
				{/snippet}
			</LabeledField>
			<StepUpFields {email} errors={act.errors} bind:password={act.password} bind:code={act.code} />
			<Button label="Enter the line" type="submit" loading={act.isSending} />
		</stack-l>
	</form>
{/if}

<style>
	dl {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
		gap: var(--space-1) var(--space-4);
		margin: 0;
	}

	dt {
		font-weight: bold;
	}

	dd {
		margin: 0;
		overflow-wrap: anywhere;
	}
</style>
