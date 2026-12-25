<script lang="ts">
	/*
	 * The questions a Practice's first terms are drafted from (#4591): the
	 * care it offers (#4625), what the Contract covers, then the few numbers
	 * in it. A number left
	 * empty stays a blank in the draft, which the editor marks and a save
	 * refuses.
	 */
	import { keepsTyped } from '#lib/components/keepsTyped.svelte.js';
	import { fillProse } from '#lib/contract.js';
	import { sampleValues } from '#lib/contractTemplate.js';
	import { draftTerms, exampleAnswers, topicsFor, topicText, type CareSold, type Topic } from '#lib/contractTopics.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import CheckboxGroup from '#lib/components/molecules/CheckboxGroup.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import RadioGroup from '#lib/components/molecules/RadioGroup.svelte';

	interface Properties {
		practiceName: string;
		/**
		 * What the Practice's Rates say it offers, ticked when the question
		 * opens.
		 */
		sold?: CareSold;
		/**
		 * The drafted terms, or none where the starting terms are kept, and
		 * the care they are for where it was answered.
		 */
		onDone: (prose?: string, care?: CareSold) => void;
	}

	let { practiceName, sold, onDone }: Properties = $props();

	const CARE = [
		{ value: 'birth', label: 'Births' },
		{ value: 'postpartum', label: 'Postpartum care' },
		{ value: 'both', label: 'Both' }
	] as const;

	let care = $derived(sold);
	let step = $state<'care' | 'topics' | 'numbers'>('care');
	const topics = $derived(care ? topicsFor(care) : []);
	let picked = $derived<string[]>(topics.filter(({ isUsual }) => isUsual).map(({ key }) => key));
	const answers = $state<Record<string, string>>({});
	let error = $state<string>();

	const chosen = $derived(topics.filter(({ key }) => picked.includes(key)));
	const asking = $derived(chosen.filter(({ asks }) => asks !== undefined));

	// Each topic is read with example numbers, on one line.
	const example = (topic: Topic) => fillProse(topicText(topic, exampleAnswers(topic)), sampleValues(practiceName)).replaceAll(/\n+/g, ' ').replace(/^• /, '');
	const options = $derived(topics.map((topic) => ({ value: topic.key, label: topic.title, description: example(topic) })));

	const finish = () => onDone(draftTerms(chosen, answers), care);

	function askTopics() {
		error = care ? undefined : 'Pick one';
		if (!error) step = 'topics';
	}

	function askNumbers() {
		error = picked.length === 0 ? 'Pick at least one' : undefined;
		if (error) return;
		if (asking.length === 0) finish();
		else step = 'numbers';
	}

	function backTo(earlier: 'care' | 'topics') {
		error = undefined;
		step = earlier;
	}
</script>

<stack-l space="var(--space-field)" {@attach keepsTyped(() => 'contract-terms-start')}>
	{#if step === 'numbers'}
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
			<Button variant="text" label="Back" onClick={() => backTo('topics')} />
		</FormActions>
	{:else if step === 'topics'}
		<CheckboxGroup legend="What should your Contract cover?" hint="You can change every word later" {options} {error} value={picked} onChange={(keys) => (picked = keys)} />
		<FormActions>
			<Button label="Continue" onClick={askNumbers} />
			<Button variant="text" label="Back" onClick={() => backTo('care')} />
		</FormActions>
	{:else}
		<RadioGroup legend="What care do you offer?" name="contract-care" options={CARE} {error} value={care} onChange={(value) => (care = value)} />
		<FormActions>
			<Button label="Continue" onClick={askTopics} />
			<Button variant="text" label="Use the starting terms" onClick={() => onDone(undefined, care)} />
		</FormActions>
	{/if}
</stack-l>
