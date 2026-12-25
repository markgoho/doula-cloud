<script lang="ts">
	/*
	 * The two questions a Practice's first terms are drafted from (#4591):
	 * what the Contract covers, then the few numbers in it. A number left
	 * empty stays a blank in the draft, which the editor marks and a save
	 * refuses.
	 */
	import { keepsTyped } from '#lib/components/keepsTyped.svelte.js';
	import { fillProse } from '#lib/contract.js';
	import { sampleValues } from '#lib/contractTemplate.js';
	import { draftTerms, exampleAnswers, TOPICS, topicText, type Topic } from '#lib/contractTopics.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import CheckboxGroup from '#lib/components/molecules/CheckboxGroup.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';

	interface Properties {
		practiceName: string;
		/**
		 * The drafted terms, or nothing where the starting terms are kept.
		 */
		onDone: (prose?: string) => void;
	}

	let { practiceName, onDone }: Properties = $props();

	let picked = $state<string[]>(TOPICS.filter(({ isUsual }) => isUsual).map(({ key }) => key));
	const answers = $state<Record<string, string>>({});
	let isAsking = $state(false);
	let error = $state<string>();

	const chosen = $derived(TOPICS.filter(({ key }) => picked.includes(key)));
	const asking = $derived(chosen.filter(({ asks }) => asks !== undefined));

	// Each topic is read with example numbers, on one line.
	const example = (topic: Topic) => fillProse(topicText(topic, exampleAnswers(topic)), sampleValues(practiceName)).replaceAll(/\n+/g, ' ').replace(/^• /, '');
	const options = $derived(TOPICS.map((topic) => ({ value: topic.key, label: topic.title, description: example(topic) })));

	const finish = () => onDone(draftTerms(chosen, answers));

	function next() {
		error = picked.length === 0 ? 'Pick at least one' : undefined;
		if (error) return;
		if (asking.length === 0) finish();
		else isAsking = true;
	}
</script>

<stack-l space="var(--space-field)" {@attach keepsTyped(() => 'contract-terms-start')}>
	{#if isAsking}
		<Heading level={3} text="Your numbers" focusOnAppearing />
		{#each asking as topic (topic.key)}
			{#each topic.asks! as { blank, question, example: sample } (blank)}
				<LabeledField label={question} hint="For example, {sample}">
					{#snippet children({ id, describedBy, invalid })}
						<TextInput {id} {describedBy} {invalid} width={10} value={answers[blank] ?? ''} onInput={(value) => (answers[blank] = value)} />
					{/snippet}
				</LabeledField>
			{/each}
		{/each}
		<FormActions>
			<Button label="Make my Contract" onClick={finish} />
			<Button variant="text" label="Back" onClick={() => (isAsking = false)} />
		</FormActions>
	{:else}
		<CheckboxGroup legend="What should your Contract cover?" hint="You can change every word later" {options} {error} value={picked} onChange={(keys) => (picked = keys)} />
		<FormActions>
			<Button label="Continue" onClick={next} />
			<Button variant="text" label="Use the starting terms" onClick={() => onDone()} />
		</FormActions>
	{/if}
</stack-l>
