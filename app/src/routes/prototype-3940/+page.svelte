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
		{ name: 'The Offer', who: 'Renata, Owner.', caption: 'One question is new: “When a Doula says yes”. Press “The family meets first”.' },
		{ name: 'Doula is asked', who: 'Lena, contractor Doula.', caption: 'A yes here means available, not booked.' },
		{ name: 'Doula waits', who: 'Lena, contractor Doula.', caption: 'Said yes, and waiting. Only what the Offer already showed; nothing from the Client’s record.' },
		{ name: 'Staff confirm one', who: 'Renata, Owner, on Jan 5.', caption: 'Three Doulas asked: two available, one declined. Record a meeting, then confirm one.' },
		{ name: 'Chosen', who: `${firstName(chosen)}, contractor Doula.`, caption: 'Confirmed. The birth opens from here for the first time.' },
		{ name: 'Not chosen', who: `${firstName(other)}, contractor Doula.`, caption: 'Also said yes. The Client’s details are gone from the Offer.' },
		{ name: 'The family', who: 'Hannah, Client.', caption: `The portal shows nothing about Offers or who was asked. Once confirmed, ${firstName(chosen)} appears under “Your doula”, as any Doula does.` }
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
