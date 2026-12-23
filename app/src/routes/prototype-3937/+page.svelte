<script lang="ts">
	// PROTOTYPE (#3937): how postpartum care is sold, as a walk through the screens it touches. Throwaway.
	import PageTitle from '#lib/components/PageTitle.svelte';
	import Stage from '../prototype-shared/Stage.svelte';
	import StaffFrame from '../prototype-shared/StaffFrame.svelte';
	import { startStep, type Step } from '../prototype-shared/step.js';
	import EngagementScreen, { type Moment } from './EngagementScreen.svelte';
	import PortalScreen from './PortalScreen.svelte';
	import RatesScreen from './RatesScreen.svelte';
	import { Walk, type Rates } from './walk.svelte.js';

	const steps: readonly Step[] = [
		{ name: 'Rates', who: 'Renata, Owner.', caption: 'This Practice sells postpartum all three ways. Changes here carry into the next screens.' },
		{ name: 'Rates, births only', who: 'Maya, a solo doula.', caption: 'Sells births and nothing else: one box filled in.' },
		{ name: 'Draft Contract', who: 'Renata, Owner.', caption: 'Asked only because the Practice sells both ways. Untick one on screen 1 and the question goes.' },
		{ name: 'Contract, ready to send', who: 'Renata, Owner.', caption: 'The same draft, saved.' },
		{ name: 'Hours', who: 'Renata, Owner.', caption: 'Used hours come from the length on each Visit. One Visit has no length: type 180 and save.' },
		{ name: 'Hours with a birth', who: 'Renata, Owner.', caption: 'A birth with postpartum hours included. Only postpartum Visits use them.' },
		{ name: 'Add hours', who: 'Renata, Owner.', caption: 'Nothing changes on the Contract until Camille agrees.' },
		{ name: 'Client is asked', who: 'Camille, Client.', caption: 'The portal home.' },
		{ name: 'Client agrees', who: 'Camille, Client.', caption: 'Signed the way the Contract was.' },
		{ name: 'Price raised', who: 'Renata, Owner.', caption: 'Camille agreed. The added price is left to bill, on an ordinary Invoice.' },
		{ name: 'Client’s hours', who: 'Camille, Client.', caption: 'Hours left, and the Visits that used them.' },
		{ name: 'Care ended', who: 'Renata, Owner.', caption: 'Hours unused. Nothing happens by itself; a Refund is made from Invoices, as today.' }
	];
	const staffMoments: Partial<Record<number, Moment>> = { 2: 'form', 3: 'draft', 4: 'care', 5: 'birth', 6: 'adding', 9: 'raised', 11: 'ended' };
	const portalMoments: Partial<Record<number, 'asked' | 'agree' | 'hours'>> = { 7: 'asked', 8: 'agree', 10: 'hours' };

	const walk = new Walk();
	const solo = $state<Rates>({ birth: '1900.00', included: '', soldBy: [], price: '', hourly: '', night: '' });
	let current = $state(startStep(steps));
	const go = (index: number) => (current = index);
	const next = () => go(current + 1);
	const staff = $derived(staffMoments[current]);
	const portal = $derived(portalMoments[current]);
</script>

<PageTitle page="How postpartum care is sold" />

<Stage title="How postpartum care is sold" {steps} {current} onGo={go}>
	{#key current}
		{#if portal}
			<PortalScreen {walk} moment={portal} onNext={next} />
		{:else if staff}
			<StaffFrame place="Clients" person="Renata Alvarez">
				<EngagementScreen {walk} moment={staff} onNext={next} />
			</StaffFrame>
		{:else if current === 1}
			<StaffFrame place="Settings" person="Maya Okonkwo" practiceName="Okonkwo Doula Care">
				<RatesScreen rates={solo} practiceName="Okonkwo Doula Care" />
			</StaffFrame>
		{:else}
			<StaffFrame place="Settings" person="Renata Alvarez">
				<RatesScreen rates={walk.rates} practiceName="Rooted Birth Collective" />
			</StaffFrame>
		{/if}
	{/key}
</Stage>
