<script lang="ts">
	import LinkRows, { type LinkRow } from '#lib/components/molecules/LinkRows.svelte';

	/*
	 * A row's name and value at their longest (ADR-0025): a Practice's own
	 * question label, and a pasted URL with no break opportunity.
	 */
	const settings: LinkRow[] = [
		{ label: 'Practice name', value: 'Rooted Birth Collective', href: '#practice-name' },
		{ label: 'Timezone', value: 'Eastern time (New York)', href: '#timezone' },
		{ label: 'Plan Templates', value: 'Care Plan: 9 questions. Birth Plan: 15 questions.', href: '#plan-templates' },
		{
			label: 'Your website',
			value: 'https://portal.highland-midwifery-group.example.org/referrals/2027/persephone?source=intake',
			href: '#website'
		}
	];

	const questions: LinkRow[] = [
		{ label: 'Who do you want in the room with you?', value: 'Long answer', href: '#question-a' },
		{ label: 'After the birth', value: 'Section heading', href: '#question-b' },
		{ label: 'Preferred pharmacy', value: 'No longer asked' }
	];
</script>

<stack-l space="var(--space-6)">
	<h1>Link rows</h1>

	<section>
		<h2>Settings</h2>
		<LinkRows rows={settings} />
	</section>

	<section>
		<h2>Questions, one row without a link</h2>
		<LinkRows rows={questions} />
	</section>

	<section>
		<h2>Plain, on the page's own ground</h2>
		<LinkRows rows={questions} isPlain />
	</section>
</stack-l>
