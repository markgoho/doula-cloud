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
	let typedBirths = $state(3);
	let typedBefore = $state(DEFAULT_WINDOW.weeksBefore);
	let typedAfter = $state(DEFAULT_WINDOW.weeksAfter);
	let list: HTMLElement | undefined = $state();
	let addButton: HTMLButtonElement | undefined = $state();

	onMount(() => {
		isReady = true;
	});

	const onCall = $derived({ weeksBefore: clampWeeks(typedBefore), weeksAfter: clampWeeks(typedAfter) });
	const birthsPerMonth = $derived(Number.isFinite(typedBirths) ? Math.max(0, Math.trunc(typedBirths)) : 0);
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
		addButton?.focus();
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
	<stack-l>
		<fieldset>
			<legend>Due dates</legend>
			<stack-l>
				<div bind:this={list} class="rows">
					{#each rows as row, index (row.id)}
						<div class="row">
							<div class="field">
								<label for={`due-${row.id}`}>Due date {index + 1}</label>
								<div class="inline">
									<input id={`due-${row.id}`} type="date" bind:value={row.value} aria-describedby={`window-${row.id}`} />
									{#if rows.length > 1}
										<button type="button" class="quiet" onclick={() => removeRow(row.id)}>
											Remove<span class="visually-hidden"> due date {index + 1}</span>
										</button>
									{/if}
								</div>
								<p id={`window-${row.id}`} class="hint">
									{#if parsed[index] === undefined}
										&nbsp;
									{:else}
										Window: {windowWords(parsed[index])}
									{/if}
								</p>
							</div>
						</div>
					{/each}
				</div>
				<button type="button" bind:this={addButton} onclick={addRow}>Add another due date</button>
			</stack-l>
		</fieldset>

		<div class="field">
			<label for="births">Births you take a month</label>
			<input
				id="births"
				type="number"
				inputmode="numeric"
				min="0"
				step="1"
				value={typedBirths}
				oninput={(event) => {
					typedBirths = event.currentTarget.valueAsNumber;
				}}
			/>
		</div>

		<fieldset>
			<legend>The window around each due date</legend>
			<div class="weeks">
				<div class="field">
					<label for="weeks-before">Weeks before</label>
					<input
						id="weeks-before"
						type="number"
						inputmode="numeric"
						min="0"
						max={MAX_WEEKS}
						step="1"
						value={typedBefore}
						oninput={(event) => {
							typedBefore = event.currentTarget.valueAsNumber;
						}}
					/>
				</div>
				<div class="field">
					<label for="weeks-after">Weeks after</label>
					<input
						id="weeks-after"
						type="number"
						inputmode="numeric"
						min="0"
						max={MAX_WEEKS}
						step="1"
						value={typedAfter}
						oninput={(event) => {
							typedAfter = event.currentTarget.valueAsNumber;
						}}
					/>
				</div>
			</div>
			<p class="hint">From 0 to {MAX_WEEKS} weeks</p>
		</fieldset>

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
	.rows {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		min-inline-size: 0;
	}

	.inline {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3);
	}

	.weeks {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-4);
	}

	label,
	legend {
		font-weight: var(--text-label-weight);
	}

	.hint {
		margin: 0;
		color: var(--color-on-surface-variant);
	}

	fieldset {
		min-inline-size: 0;
		margin: 0;
		padding: 0;
		border: 0;
	}

	legend {
		padding: 0;
		margin-block-end: var(--space-2);
	}

	input[type='number'],
	input[type='date'] {
		min-block-size: var(--space-12);
		padding: var(--space-3);
		border: var(--border-thin) solid var(--color-outline);
		border-radius: var(--radius);
		background-color: var(--color-surface);
		color: var(--color-on-surface);
		font: inherit;
	}

	input[type='number'] {
		inline-size: calc(var(--space-12) * 2);
	}

	input[type='date'] {
		max-inline-size: 100%;
	}

	button {
		padding: var(--space-3) var(--space-5);
		border: 0;
		border-radius: var(--radius);
		background-color: var(--color-primary);
		color: var(--color-on-primary);
		font: inherit;
		font-weight: var(--text-label-weight);
		cursor: pointer;
	}

	button:hover {
		background-color: var(--color-primary-hover);
	}

	button.quiet {
		border: var(--border-thin) solid var(--color-outline);
		background-color: transparent;
		color: var(--color-primary);
	}

	.visually-hidden {
		position: absolute;
		inline-size: 1px;
		block-size: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}

	.result {
		display: block;
		padding: var(--space-4);
		border: var(--border-thin) solid var(--color-outline-variant);
		border-radius: var(--radius);
		background-color: var(--color-surface-bright);
	}

	input:focus-visible,
	button:focus-visible {
		outline: var(--focus-ring-width) solid var(--color-primary);
		outline-offset: var(--focus-ring-offset);
	}
</style>
