<script lang="ts">
	import { resolve } from '$app/paths';
	import { sentAt } from '../feedback.ts';
	import { outcomeLabel, pageLink, questionFacts, type QuestionView } from '../questions.ts';
	import Heading from '$ui/atoms/Heading.svelte';
	import Link from '$ui/atoms/Link.svelte';
	import ListRow from '$ui/molecules/ListRow.svelte';
	import PanelHeader from '$ui/molecules/PanelHeader.svelte';
	import RecordFacts from '$ui/molecules/RecordFacts.svelte';
	import QuestionMarkForm from './QuestionMarkForm.svelte';

	let {
		question,
		rowHref,
		onmarked,
		onsignedout,
		fetcher = fetch
	}: {
		question: QuestionView;
		rowHref: (questionId: string) => string;
		onmarked: (question: QuestionView) => void;
		onsignedout: () => void;
		fetcher?: typeof fetch;
	} = $props();
</script>

<stack-l space="var(--space-6)">
	<PanelHeader name={question.question} line={sentAt(question.askedAt)} badge={{ label: outcomeLabel(question), variant: 'neutral' }} />
	<stack-l>
		<Heading level={3} variant="card" text="Answer" />
		<p class="words">{question.answer}</p>
		{#if question.pages.length > 0}
			<Heading level={4} variant="card" text="Pages named" />
			<ul>
				{#each question.pages as path (path)}
					{@const page = pageLink(path)}
					<li>{#if page.href}<Link href={page.href} label={page.label} />{:else}{page.label}{/if}</li>
				{/each}
			</ul>
		{/if}
	</stack-l>
	<RecordFacts facts={questionFacts(question)} />
	{#if question.run.length > 1}
		<stack-l>
			<Heading level={3} variant="card" text="Asked together" />
			<ol>
				{#each question.run as line (line.id)}
					<li>
						<ListRow href={rowHref(line.id)} name={line.question} status={outcomeLabel(line)} isCurrent={line.id === question.id} />
					</li>
				{/each}
			</ol>
		</stack-l>
	{/if}
	<QuestionMarkForm {question} mark="fix_this" {onmarked} {onsignedout} {fetcher} />
	<QuestionMarkForm {question} mark="write_about_this" {onmarked} {onsignedout} {fetcher} />
	<p><Link href={resolve('/questions/[questionId]/delete', { questionId: question.id })} label="Delete this question" variant="pill" /></p>
</stack-l>

<style>
	@layer components {
		.words {
			max-inline-size: var(--measure);
			overflow-wrap: anywhere;
			white-space: pre-wrap;
		}

		ul,
		ol {
			display: flex;
			flex-direction: column;
			gap: var(--space-1);
			margin: 0;
			padding: 0;
			list-style: none;
			overflow-wrap: anywhere;
		}
	}
</style>
