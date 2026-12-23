<script lang="ts">
	// PROTOTYPE (#3940): the family meets a Doula before that Doula is confirmed. Throwaway.
	import PageTitle from '#lib/components/PageTitle.svelte';
	import Stage from '../prototype-shared/Stage.svelte';
	import StaffFrame from '../prototype-shared/StaffFrame.svelte';
	import { startStep, type Step } from '../prototype-shared/step.js';
	import EngagementScreen from './EngagementScreen.svelte';
	import InboxScreen, { type InboxMoment } from './InboxScreen.svelte';

	let confirmed = $state<string>();
	const chosen = $derived(confirmed ?? 'Lena Vasquez');
	const other = $derived(chosen === 'Lena Vasquez' ? 'Imani Brooks' : 'Lena Vasquez');
	const firstName = (name: string) => name.split(' ', 1)[0]!;

	const steps = $derived<readonly Step[]>([
		{ name: 'The Offer', who: 'Renata, Owner.', caption: 'New question: “Who gets this work?”' },
		{ name: 'Doula is asked', who: 'Lena, contractor Doula.', caption: 'New: “Who gets it” and “Family decides by”.' },
		{ name: 'Doula waits', who: 'Lena, contractor Doula.', caption: 'After saying yes.' },
		{ name: 'Staff book one', who: 'Renata, Owner, on Jan 5.', caption: 'Two available, one declined. Book one.' },
		{ name: 'Chosen', who: `${firstName(chosen)}, contractor Doula.`, caption: 'Booked.' },
		{ name: 'Not chosen', who: `${firstName(other)}, contractor Doula.`, caption: 'Not booked.' },
		{ name: 'The family', who: 'Hannah, Client.', caption: `Nothing about Offers in the portal. ${firstName(chosen)} shows under “Your doula” once booked.` }
	]);
	const inbox: Partial<Record<number, InboxMoment>> = { 1: 'asked', 2: 'waiting', 4: 'chosen', 5: 'other' };

	// svelte-ignore state_referenced_locally
	let current = $state(startStep(steps));
	const moment = $derived(inbox[current]);
	const reader = $derived(moment === 'other' ? other : (moment === 'chosen' ? chosen : 'Lena Vasquez'));
</script>

<PageTitle page="The family meets the Doula first" />

<Stage title="The family meets the Doula first" {steps} {current} onGo={(index) => (current = index)}>
	{#key current}
		{#if moment}
			<StaffFrame place="Offers" person={reader} isContractor>
				<InboxScreen {moment} saidYes={reader === 'Lena Vasquez' ? 'Dec 23' : 'Dec 24'} onYes={() => (current += 1)} />
			</StaffFrame>
		{:else if current === 6}
			<div class="none">No screen</div>
		{:else}
			<StaffFrame place="Clients" person="Renata Alvarez">
				<EngagementScreen moment={current === 0 ? 'form' : 'answers'} confirmed={current === 0 ? undefined : confirmed} onConfirm={(name) => (confirmed = name)} />
			</StaffFrame>
		{/if}
	{/key}
</Stage>

<style>
	.none {
		display: grid;
		flex: 1;
		place-items: center;
		color: var(--color-on-surface-muted);
	}
</style>
