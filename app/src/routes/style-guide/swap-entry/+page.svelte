<script lang="ts">
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import SwapEntry from '#lib/components/molecules/SwapEntry.svelte';

	/*
	 * A Doula's note at its real length (40 to 90 words) and a long name with
	 * no break opportunity, so the drag surface shows how the facts and the
	 * body hold at every width (ADR-0025). One entry is drawn closed and one
	 * open, since a demo page never clicks.
	 */
	const note =
		'Went over the birth plan with Camille and Devon. The plan is to labor at home as long as possible, and Devon is nervous about the drive. We practiced the counter-pressure hold twice and agreed the hospital bag stays by the door from 36 weeks. Insurance cards go in the bag. Next time we cover the first week at home.';
</script>

<stack-l space="var(--space-6)">
	<Heading level={2} variant="section" text="Swap entry" />
	<Text
		text="One entry of a log of tinted cards whose body swaps for a form: the facts stay, and the note and its Buttons become the form while it is open. The facts sit beside the body when the entry is wide enough and over it when not."
		tone="variant"
	/>

	<stack-l space="var(--space-4)">
		<h2>A note with its Button, then an entry with its form open</h2>
		<ul class="log">
			<SwapEntry id="swap-entry-closed" isOpen={false}>
				{#snippet facts()}
					<strong>Thu Dec 10, 2:00pm</strong>
					<span>Prenatal, Anne-Marie Ochieng-Whitfield</span>
				{/snippet}
				{#snippet body()}
					<p>{note}</p>
					<Button label="Change" variant="secondary" size="sm" />
				{/snippet}
				{#snippet form()}
					<Heading level={4} text="Change the Visit" />
				{/snippet}
			</SwapEntry>
			<SwapEntry id="swap-entry-open" isOpen>
				{#snippet facts()}
					<strong>Not yet scheduled</strong>
					<span>Postpartum, Priya Raman</span>
				{/snippet}
				{#snippet body()}
					<p>No notes yet.</p>
					<Button label="Write notes" variant="secondary" size="sm" />
				{/snippet}
				{#snippet form()}
					<Heading level={4} text="Change the Visit" />
					<Button label="Cancel" variant="secondary" />
				{/snippet}
			</SwapEntry>
		</ul>
	</stack-l>
</stack-l>

<style>
	.log {
		display: grid;
		gap: var(--space-2);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	p {
		margin: 0;
		max-inline-size: var(--measure);
	}
</style>
