<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { CheckAct } from '#lib/checkAct.svelte.js';
	import { CheckRead } from '#lib/checkRead.svelte.js';
	import { sentAt } from '#lib/feedback.js';
	import { readQuestion, sendQuestionDeletion, type QuestionDeletionResult, type QuestionView } from '#lib/questions.js';
	import Button from '$ui/atoms/Button.svelte';
	import Heading from '$ui/atoms/Heading.svelte';
	import Link from '$ui/atoms/Link.svelte';
	import BackLink from '$ui/molecules/BackLink.svelte';
	import CheckboxGroup from '$ui/molecules/CheckboxGroup.svelte';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';
	import SummaryList from '$ui/molecules/SummaryList.svelte';

	const questionId = $derived(page.params.questionId ?? '');
	const list = { href: resolve('/questions/(browse)/[[filter=questionFilter]]', {}), label: 'All questions' };

	async function signedOut() {
		await goto(resolve('/sign-in'));
	}

	const read = new CheckRead<QuestionView>(signedOut);
	const act = new CheckAct<QuestionDeletionResult>({ onsignedout: signedOut });
	const errors = $derived(read.state.status === 'failed' ? read.errors : act.errors);

	let others = $state.raw<string[]>([]);

	onMount(() => read.load(() => readQuestion(questionId)));

	function choose(next: string[]) {
		others = next;
		// Another set is another act, so the one before can't answer for it.
		act.renew();
	}

	async function remove(event: SubmitEvent) {
		event.preventDefault();
		await act.run((key) => sendQuestionDeletion(questionId, others, key));
	}
</script>

<svelte:head><title>Delete a question – DoulaCloud operations</title></svelte:head>

{#if act.state.status === 'done'}
	{@const deleted = act.state.value.deleted}
	<div role="status">
		<Heading level={1} text={deleted === 1 ? 'Question deleted' : `${deleted} questions deleted`} focusOnAppearing />
	</div>
	<p><Link {...list} /></p>
{:else}
	<BackLink
		href={resolve('/questions/(browse)/[[filter=questionFilter]]/[questionId]', { questionId })}
		label="Back to the question"
	/>
	<ErrorSummary {errors} />
	{#if read.state.status === 'failed'}
		<Heading level={1} text="Delete a question" focusOnAppearing />
	{:else if read.state.status === 'loaded'}
		{@const question = read.state.value}
		{@const run = question.run.filter((line) => line.id !== question.id)}
		<Heading level={1} text="Check before you delete this question" focusOnAppearing />
		<form novalidate onsubmit={remove}>
			<stack-l>
				<SummaryList
					rows={[
						{ label: 'Question', value: question.question },
						{ label: 'Answer', value: question.answer },
						{ label: 'Asked', value: sentAt(question.askedAt) }
					]}
				/>
				{#if run.length > 0}
					<CheckboxGroup
						legend="Asked with it"
						hint="Choose any others to delete too."
						name="others"
						options={run.map((line) => ({ value: line.id, label: line.question, description: sentAt(line.askedAt) }))}
						value={others}
						onChange={choose}
					/>
				{/if}
				<p>This can’t be undone. Its marks go too, and an open “Fix this” issue closes.</p>
				<Button label="Delete" type="submit" variant="destructive" loading={act.isSending} />
			</stack-l>
		</form>
	{/if}
{/if}
