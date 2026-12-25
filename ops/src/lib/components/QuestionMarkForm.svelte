<script lang="ts">
	import { CheckAct } from '../checkAct.svelte.ts';
	import { MARK_LABELS, markFacts, NOTE_FIELD, NOTE_MAX, readQuestion, sendMark, type QuestionMark, type QuestionView } from '../questions.ts';
	import Button from '$ui/atoms/Button.svelte';
	import Heading from '$ui/atoms/Heading.svelte';
	import Textarea from '$ui/atoms/Textarea.svelte';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';
	import LabeledField from '$ui/molecules/LabeledField.svelte';
	import RecordFacts from '$ui/molecules/RecordFacts.svelte';

	let {
		question,
		mark,
		onmarked,
		onsignedout,
		fetcher = fetch
	}: {
		question: QuestionView;
		mark: QuestionMark;
		/**
		Given the question as it now stands.
		*/
		onmarked: (question: QuestionView) => void;
		onsignedout: () => void;
		fetcher?: typeof fetch;
	} = $props();

	const act = new CheckAct<QuestionView>({ onsignedout: () => onsignedout() });

	let note = $state('');

	const label = $derived(MARK_LABELS[mark]);
	const held = $derived(question.marks.find((one) => one.mark === mark));
	const noteError = $derived(act.errors.find((error) => error.targetId === NOTE_FIELD)?.message);

	async function change(event: SubmitEvent) {
		event.preventDefault();
		const isMarking = held === undefined;
		const body = isMarking && mark === 'fix_this' ? { mark, on: true, note } : { mark, on: isMarking };
		const changed = await act.run(async (key) => {
			const outcome = await sendMark(question.id, body, key, fetcher);
			return outcome.kind === 'ok' ? readQuestion(question.id, fetcher) : outcome;
		});
		if (!changed) return;
		note = '';
		act.renew();
		onmarked(changed);
	}
</script>

<form novalidate onsubmit={change}>
	<stack-l>
		<Heading level={3} variant="card" text={label} />
		<ErrorSummary errors={act.errors} />
		{#if held}
			{#if held.note}<p class="note">{held.note}</p>{/if}
			<RecordFacts facts={markFacts(held)} />
		{:else if mark === 'fix_this'}
			<LabeledField id={NOTE_FIELD} label="What to fix" hint="Use your own words. This goes on a GitHub issue." error={noteError}>
				{#snippet children({ id, describedBy, invalid })}
					<Textarea {id} {describedBy} {invalid} maxLength={NOTE_MAX} value={note} onInput={(next) => (note = next)} />
				{/snippet}
			</LabeledField>
		{/if}
		<!-- One button for both, so that it keeps the focus when the mark goes on or comes off. -->
		<Button label={held ? `Take off “${label}”` : `Mark “${label}”`} type="submit" variant="secondary" loading={act.isSending} />
	</stack-l>
</form>

<style>
	@layer components {
		.note {
			max-inline-size: var(--measure);
			overflow-wrap: anywhere;
			white-space: pre-wrap;
		}
	}
</style>
