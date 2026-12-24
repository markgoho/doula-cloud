<!--
PROTOTYPE (#4427), B: questions first. Common questions with their answers
already on the page, grouped, and the box above them for anything else. The
common answers cost nothing and are there with no script.
-->
<script lang="ts">
	import EntrySection from '../src/lib/components/EntrySection.svelte';
	import MarketingPage from '../src/lib/components/MarketingPage.svelte';
	import About from './About.svelte';
	import QuestionForm from './QuestionForm.svelte';
	import ReplyBody from './ReplyBody.svelte';
	import { ask } from './ask.svelte.js';
	import { ANSWERS, GROUPS } from './fixtures.js';
</script>

<MarketingPage>
	<section class="first">
		<stack-l class="pitch">
			<h1>Questions about DoulaCloud</h1>
			<p class="lead">The common ones are below. Ask anything else here.</p>
		</stack-l>
		<div class="bill box">
			{#if !ask.isClosed}<QuestionForm />{/if}
			{#if ask.latest}
				<section class="yours" aria-label="Your question">
					<h2>{ask.latest.question}</h2>
					<ReplyBody exchange={ask.latest} />
				</section>
			{/if}
			<About />
		</div>
	</section>

	{#each GROUPS as group (group.name)}
		<EntrySection heading={group.name}>
			<div class="list">
				{#each group.questions as question (question)}
					<details>
						<summary>{question}</summary>
						<div class="inside">
							{#each ANSWERS[question]!.text as text (text)}<p>{text}</p>{/each}
							<p>{#each ANSWERS[question]!.sources ?? [] as source (source.path)}<a href={source.path}>{source.name}</a>{' '}{/each}</p>
						</div>
					</details>
				{/each}
			</div>
		</EntrySection>
	{/each}
</MarketingPage>

<style>
	.box {
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
		padding: var(--space-5) clamp(var(--space-4), 4cqi, var(--space-6));
		border-radius: var(--radius-card);
		background-color: var(--color-surface-bright);
	}

	.box :global(a:not(.start)) {
		color: var(--color-primary);
	}

	.yours {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding-block-start: var(--space-5);
		border-block-start: var(--border-thin) solid var(--color-outline-variant);
	}

	h2 {
		font-size: var(--text-subheading-size);
		font-weight: var(--text-subheading-weight);
		line-height: var(--text-subheading-leading);
		overflow-wrap: anywhere;
	}

	details + details {
		border-block-start: var(--border-thin) solid var(--color-outline-variant);
	}

	summary {
		min-block-size: var(--hit-target-min);
		padding-block: var(--space-3);
		color: var(--color-primary);
		font-weight: var(--font-weight-medium);
		cursor: pointer;
	}

	summary:focus-visible {
		outline: var(--focus-ring-width) solid var(--color-primary);
		outline-offset: var(--focus-ring-offset);
	}

	.inside {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding-block-end: var(--space-5);
	}
</style>
