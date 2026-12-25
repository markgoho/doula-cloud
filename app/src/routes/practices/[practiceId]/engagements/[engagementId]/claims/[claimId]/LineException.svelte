<script lang="ts">
	import { formatInstant } from '#lib/dates.js';
	import { practiceTimeZone } from '#lib/practiceZone.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import RadioGroup from '#lib/components/molecules/RadioGroup.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import { stateClaimException, type ClaimDraft, type ClaimLine, type ClaimReference } from '../claim.js';

	interface Properties {
		line: ClaimLine;
		position: number;
		reference: ClaimReference;
		onChange: (claim: ClaimDraft) => void;
	}

	let { line, position, reference, onChange }: Properties = $props();

	const options = $derived((line.exceptionOptions ?? []).map(({ id, label }) => ({ value: id, label })));
	const rows = $derived(
		line.exception
			? [
					{ label: 'Why by video or phone', value: line.exception.label },
					{ label: 'Recorded by', value: `${line.exception.statedByName}, ${formatInstant(line.exception.statedAt, practiceTimeZone())}` }
				]
			: []
	);

	let chosen = $state<string>();
	let isChanging = $state(false);
	let isSaving = $state(false);
	let isSaved = $state(false);
	let problem = $state('');

	const isAsking = $derived(options.length > 0 && (!line.exception || isChanging));

	function startChange() {
		chosen = line.exception?.id;
		isSaved = false;
		isChanging = true;
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		problem = '';
		if (!chosen) {
			problem = 'Choose what happened';
			return;
		}
		isSaving = true;
		const result = await stateClaimException(reference, line.lineId, chosen);
		isSaving = false;
		if ('refusal' in result) {
			problem = result.refusal;
			return;
		}
		isChanging = false;
		isSaved = true;
		onChange(result.claim);
	}
</script>

{#if isSaved}
	<Notice variant="status" message="Reason saved for line {position}." isFocusedOnAppear />
{/if}
{#if isAsking}
	<StackedForm onSubmit={save} keeps="line-exception:{line.lineId}">
		<RadioGroup
			name="exception-{line.lineId}"
			legend="Why was this birth by video or phone?"
			{options}
			value={chosen}
			onChange={(value) => (chosen = value)}
			error={problem}
		/>
		<FormActions>
			<Button label="Save the reason" type="submit" variant="secondary" loading={isSaving} />
		</FormActions>
	</StackedForm>
{:else if rows.length > 0}
	<SummaryList {rows} />
	{#if options.length > 0}
		<div>
			<Button label="Change the reason" variant="link" onClick={startChange} />
		</div>
	{/if}
{/if}
