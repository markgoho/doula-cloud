<!--
@component
The capacity planner (#3092), added on top of the page's fixed worked
example. It renders only once the script is running. Until then, and for
good if the script never loads, a visitor sees a one-line note and no form
that does nothing.

The arithmetic is capacity.ts, the same module the example reads. There is
no form to submit and no storage: the answer is an `output` that updates as
the visitor changes a field, and nothing leaves the page.
-->
<script lang="ts">
	import { onMount, tick } from 'svelte';
	import Button from '$ui/atoms/Button.svelte';
	import TextInput from '$ui/atoms/TextInput.svelte';
	import ChoiceGroup from '$ui/molecules/ChoiceGroup.svelte';
	import LabeledField from '$ui/molecules/LabeledField.svelte';
	import {
		clampWeeks,
		DEFAULT_WINDOW,
		formatDate,
		MAX_WEEKS,
		parseDate,
		planMonths,
		windowFor,
		type CalendarDate
	} from './capacity.js';
	import MonthTable from './MonthTable.svelte';

	interface DueRow {
		id: number;
		value: string;
	}

	let isReady = $state(false);
	let nextId = 2;
	let rows = $state<DueRow[]>([{ id: 1, value: '' }]);
	let typedBirths = $state('3');
	let typedBefore = $state(String(DEFAULT_WINDOW.weeksBefore));
	let typedAfter = $state(String(DEFAULT_WINDOW.weeksAfter));
	let list: HTMLElement | undefined = $state();
	let addButton: HTMLElement | undefined = $state();

	onMount(() => {
		isReady = true;
	});

	// An empty box is not a zero: `valueAsNumber` read it as NaN.
	const numberOf = (text: string) => (text.trim() === '' ? NaN : Number(text));

	const onCall = $derived({
		weeksBefore: clampWeeks(numberOf(typedBefore)),
		weeksAfter: clampWeeks(numberOf(typedAfter))
	});
	const births = $derived(numberOf(typedBirths));
	const birthsPerMonth = $derived(Number.isFinite(births) ? Math.max(0, Math.trunc(births)) : 0);
	const parsed = $derived(rows.map((row) => parseDate(row.value)));
	const dueDates = $derived(parsed.filter((date): date is CalendarDate => date !== undefined));
	const months = $derived(planMonths(dueDates, onCall, birthsPerMonth));

	async function addRow() {
		rows.push({ id: nextId, value: '' });
		nextId += 1;
		await tick();
		const inputs = list?.querySelectorAll<HTMLInputElement>('input[type="date"]');
		inputs?.item(inputs.length - 1)?.focus();
	}

	async function removeRow(id: number) {
		rows = rows.filter((row) => row.id !== id);
		await tick();
		addButton?.querySelector('button')?.focus();
	}

	function windowWords(date: CalendarDate | undefined): string {
		if (date === undefined) return '';
		const { start, end } = windowFor(date, onCall);
		return `${formatDate(start)} to ${formatDate(end)}`;
	}
</script>

{#if !isReady}
	<p>The planner needs JavaScript. The example above shows how it works.</p>
{:else}
	<stack-l class="planner">
		<ChoiceGroup name="due-dates" legend="Due dates">
			<stack-l>
				<div bind:this={list} class="rows">
					{#each rows as row, index (row.id)}
						<div class="row">
							<LabeledField
								id={`due-${row.id}`}
								label="Due date {index + 1}"
								hint={parsed[index] === undefined ? '\u{A0}' : `Window: ${windowWords(parsed[index])}`}
							>
								{#snippet children({ id, describedBy })}
									<TextInput
										{id}
										{describedBy}
										type="date"
										value={row.value}
										onInput={(next) => (row.value = next)}
									/>
								{/snippet}
							</LabeledField>
							{#if rows.length > 1}
								<Button
									label="Remove"
									ariaLabel="Remove due date {index + 1}"
									variant="text"
									onClick={() => removeRow(row.id)}
								/>
							{/if}
						</div>
					{/each}
				</div>
				<div bind:this={addButton} class="add">
					<Button label="Add another due date" variant="secondary" onClick={addRow} />
				</div>
			</stack-l>
		</ChoiceGroup>

		<LabeledField id="births" label="Births you take a month" width={5}>
			{#snippet children({ id, describedBy, width })}
				<TextInput
					{id}
					{describedBy}
					{width}
					type="number"
					inputmode="numeric"
					min={0}
					step={1}
					value={typedBirths}
					onInput={(next) => (typedBirths = next)}
				/>
			{/snippet}
		</LabeledField>

		<ChoiceGroup name="window" legend="The window around each due date" hint="From 0 to {MAX_WEEKS} weeks">
			<div class="weeks">
				<LabeledField id="weeks-before" label="Weeks before" width={5}>
					{#snippet children({ id, describedBy, width })}
						<TextInput
							{id}
							{describedBy}
							{width}
							type="number"
							inputmode="numeric"
							min={0}
							max={MAX_WEEKS}
							step={1}
							value={typedBefore}
							onInput={(next) => (typedBefore = next)}
						/>
					{/snippet}
				</LabeledField>
				<LabeledField id="weeks-after" label="Weeks after" width={5}>
					{#snippet children({ id, describedBy, width })}
						<TextInput
							{id}
							{describedBy}
							{width}
							type="number"
							inputmode="numeric"
							min={0}
							max={MAX_WEEKS}
							step={1}
							value={typedAfter}
							onInput={(next) => (typedAfter = next)}
						/>
					{/snippet}
				</LabeledField>
			</div>
		</ChoiceGroup>

		<output class="result" aria-live="polite" for="births weeks-before weeks-after">
			{#if months.length === 0}
				<p>Enter a due date to see your months.</p>
			{:else}
				<MonthTable {months} {birthsPerMonth} caption="Clients who could give birth each month" />
			{/if}
		</output>
	</stack-l>
{/if}

<style>
	/* ReadingPage leaves a block holding a table uncapped, and this one
	   holds a table only once a date is typed. */
	.planner {
		box-sizing: border-box;
		inline-size: 100%;
		max-inline-size: var(--page-measure);
		margin-inline: auto;
	}

	.rows {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: end;
		gap: var(--space-3);
	}

	.weeks {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-4);
	}

	.add {
		align-self: start;
	}

	.result {
		display: block;
		padding: var(--space-4);
		border-radius: var(--radius-card);
		background-color: var(--color-surface-bright);
	}
</style>
