<script module lang="ts">
	import type { DemoVariant } from '../drag-surface/dragSurface.js';

	type Shown = 'feedback' | 'pick-list' | 'form';

	interface Properties {
		shown?: Shown;
	}

	export const variants: readonly DemoVariant<Properties>[] = [
		{ name: 'Drawer, a pick list', props: { shown: 'pick-list' } },
		{ name: 'Drawer, a form', props: { shown: 'form' } }
	];
</script>

<script lang="ts">
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import TextInput from '#lib/components/atoms/TextInput.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import Drawer from '#lib/components/organisms/Drawer.svelte';
	import FeedbackForm from '#lib/components/organisms/FeedbackForm.svelte';

	let { shown = 'feedback' }: Properties = $props();

	/*
	 * Open by default rather than behind a button: the continuum sweep
	 * (ADR-0025) mounts this page and measures it, but never clicks
	 * anything, so a demo that starts closed would leave the panel's own
	 * content forever unmeasured -- the same blind spot a closed
	 * `<details>` had before #710. This is also literally the ticket's
	 * own acceptance criterion: "shows it open with long content, at
	 * 320px and at full width."
	 */
	let isOpen = $state(true);

	const people = [
		{ first: 'Bethany', last: 'Kroll', fact: 'Free all 7 days', action: 'Put on call' },
		{ first: 'Marisol', last: 'Terrazas', fact: '1 other birth that week', action: 'Put on call' },
		{ first: 'Persephone', last: 'Adeyemi-Wollstonecraft', fact: 'Free all 7 days', action: 'Put on call' },
		{ first: 'Lena', last: 'Vasquez', fact: 'Contractor', action: 'Send an Offer' }
	];
</script>

<stack-l space="var(--space-6)">
	<h1>Drawer</h1>

	<section>
		<h2>Open, with long content</h2>
		<p>
			Slides in from the inline end and covers the screen; its width is
			<code>min(30rem, 100%)</code>, so at 320px this panel takes the whole screen (and opens
			as a modal), and past 30rem it sits at a fixed 30rem, its inner corners rounded, beside a
			screen that stays readable and scrollable. The heading, its one short line and the round
			close button stay in place while the body scrolls. It holds a form or a pick list; a dialog
			holds neither.
		</p>
		{#if shown === 'pick-list'}
			<Drawer bind:open={isOpen} heading="Casey Estrada" description="39 weeks, due Dec 16">
				<ul class="people">
					{#each people as person (person.last)}
						<li>
							<Avatar firstName={person.first} lastName={person.last} />
							<span class="who">
								<span>{person.first} {person.last}</span>
								<span class="fact">{person.fact}</span>
							</span>
							<Button label={person.action} variant="secondary" size="sm" />
						</li>
					{/each}
				</ul>
			</Drawer>
		{:else if shown === 'form'}
			<Drawer bind:open={isOpen} heading="Find a backup" description="January 10 and 11" initialFocus="first-field">
				<LabeledField label="Doula's name">
					{#snippet children({ id, describedBy, invalid })}
						<TextInput {id} {describedBy} {invalid} value="" onInput={() => {}} />
					{/snippet}
				</LabeledField>
				<LabeledField label="Email address">
					{#snippet children({ id, describedBy, invalid })}
						<TextInput {id} {describedBy} {invalid} type="email" value="" onInput={() => {}} />
					{/snippet}
				</LabeledField>
				<div><Button label="Send the Offer" /></div>
			</Drawer>
		{:else}
			<!--
				The real Feedback drawer (#1527), not an approximation of it:
				`organisms/FeedbackForm.svelte` is `/style-guide/feedback-form`'s
				own subject, so this page holds it inside a Drawer at its
				busiest -- the disclosure's role and Practice line included --
				the same way the panel actually appears on a Staff screen.
			-->
			<Drawer bind:open={isOpen} heading="Send feedback to DoulaCloud">
				<Text
					text="The DoulaCloud team reads every piece of feedback during the pilot. It is how we decide what to fix first."
				/>
				<FeedbackForm
					legend="What kind of feedback is it?"
					errorKind="Select what kind of feedback it is"
					textLabel="Tell us more"
					textHint="What were you trying to do, and what happened?"
					destination="This goes to the DoulaCloud team, not to your Practice."
					detailsSummary="What else we send with your feedback"
					roleAndPractice="Owner, Finger Lakes Birth Collective"
					onSend={async () => {}}
					onSent={() => {}}
				/>
			</Drawer>
		{/if}
	</section>
</stack-l>

<style>
	/* jscpd:ignore-start -- the drawer's own rows, drawn here as a plain list */
	.people {
		display: grid;
		gap: var(--space-3);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.people li {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: center;
		gap: var(--space-3);
	}

	.who {
		display: grid;
		min-inline-size: 0;
		overflow-wrap: anywhere;
	}

	.fact {
		color: var(--color-on-surface-variant);
	}
	/* jscpd:ignore-end */
</style>
