<script lang="ts">
	import { onMount } from 'svelte';
	import { CheckRead } from '../checkRead.svelte.ts';
	import { readQuestion, type QuestionView } from '../questions.ts';
	import Heading from '$ui/atoms/Heading.svelte';
	import BackLink from '$ui/molecules/BackLink.svelte';
	import ErrorSummary from '$ui/molecules/ErrorSummary.svelte';
	import QuestionPanel from './QuestionPanel.svelte';

	let {
		questionId,
		backHref,
		onmarked,
		onsignedout,
		fetcher = fetch
	}: {
		questionId: string;
		backHref: string;
		onmarked: (question: QuestionView) => void;
		onsignedout: () => void;
		fetcher?: typeof fetch;
	} = $props();

	const read = new CheckRead<QuestionView>(() => onsignedout());

	onMount(() => read.load(() => readQuestion(questionId, fetcher)));

	function marked(question: QuestionView) {
		read.set(question);
		onmarked(question);
	}
</script>

<BackLink href={backHref} label="Back to Questions" />
{#if read.state.status === 'failed'}
	<ErrorSummary errors={read.errors} />
	<Heading level={1} text="Question" />
{:else if read.state.status === 'loaded'}
	<QuestionPanel question={read.state.value} onmarked={marked} {onsignedout} {fetcher} />
{/if}
