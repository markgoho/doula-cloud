<script lang="ts">
	import { resolve } from '$app/paths';
	import { sentAt } from '../feedback.ts';
	import { outcomeLabel, pageLink, questionFacts, questionHref, type QuestionView } from '../questions.ts';
	import Badge from '$ui/atoms/Badge.svelte';
	import Heading from '$ui/atoms/Heading.svelte';
	import Link from '$ui/atoms/Link.svelte';
	import ListRow from '$ui/molecules/ListRow.svelte';
	import RecordFacts from '$ui/molecules/RecordFacts.svelte';
	import QuestionMarkForm from './QuestionMarkForm.svelte';

	let {
		question,
		onmarked,
		onsignedout,
		fetcher = fetch
	}: {
		question: QuestionView;
		onmarked: (question: QuestionView) => void;
		onsignedout: () => void;
		fetcher?: typeof fetch;
	} = $props();
</script>

<div class="opened">
	<stack-l space="var(--space-6)">
		<stack-l>
			<div class="heading"><Heading level={1} variant="section" text={question.question} focusOnAppearing /></div>
			<div class="state">
				<Badge label={outcomeLabel(question)} variant="neutral" />
				<span>{sentAt(question.askedAt)}</span>
			</div>
		</stack-l>
		<stack-l>
			<Heading level={2} variant="card" text="Answer" />
			<p class="words">{question.answer}</p>
			{#if question.pages.length > 0}
				<Heading level={3} variant="card" text="Pages named" />
				<ul>
					{#each question.pages as path (path)}
						{@const page = pageLink(path)}
						<li>{#if page.href}<Link href={page.href} label={page.label} />{:else}{page.label}{/if}</li>
					{/each}
				</ul>
			{/if}
		</stack-l>
		{#if question.run.length > 1}
			<stack-l>
				<Heading level={2} variant="card" text="Asked together" />
				<ol>
					{#each question.run as line (line.id)}
						<li>
							<ListRow href={questionHref(line.id)} name={line.question} status={line.id === question.id ? 'This question' : outcomeLabel(line)} isCurrent={line.id === question.id} />
						</li>
					{/each}
				</ol>
			</stack-l>
		{/if}
	</stack-l>
	<stack-l space="var(--space-6)">
		<QuestionMarkForm {question} mark="fix_this" {onmarked} {onsignedout} {fetcher} />
		<QuestionMarkForm {question} mark="write_about_this" {onmarked} {onsignedout} {fetcher} />
		<RecordFacts facts={questionFacts(question)} />
		<p><Link href={resolve('/questions/[questionId]/delete', { questionId: question.id })} label="Delete this question" variant="pill" /></p>
	</stack-l>
</div>

<style>
	@layer components {
		/* The marks sit beside the answer where both columns fit, and under it where they don't. */
		.opened {
			display: grid;
			grid-template-columns: repeat(auto-fit, minmax(min(100%, 24rem), 1fr));
			align-items: start;
			gap: var(--space-8) var(--space-12);
		}

		.opened > * {
			min-inline-size: 0;
		}

		.heading {
			max-inline-size: var(--measure);
			overflow-wrap: anywhere;
		}

		.state {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			gap: var(--space-1) var(--space-3);
			color: var(--color-on-surface-muted);
		}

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

		ol {
			margin-inline: calc(-1 * var(--space-3));
		}
	}
</style>
