<script lang="ts">
	// PROTOTYPE (#3940): the Offers pane, where Staff record a meeting and confirm one Doula.
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import InPlaceConfirm from '#lib/components/molecules/InPlaceConfirm.svelte';
	import StatusCard from '#lib/components/molecules/StatusCard.svelte';
	import StatusCardList from '#lib/components/molecules/StatusCardList.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import Drawer from '#lib/components/organisms/Drawer.svelte';
	import Field from '../prototype-shared/Field.svelte';
	import OfferForm, { type Way } from './OfferForm.svelte';

	interface Properties {
		moment: 'form' | 'answers';
		confirmed: string | undefined;
		onConfirm: (name: string) => void;
	}
	let { moment, confirmed, onConfirm }: Properties = $props();

	// svelte-ignore state_referenced_locally
	let isFormOpen = $state(moment === 'form');
	let sent = $state<{ name: string; way: Way }[]>([]);
	const available = ['Lena Vasquez', 'Imani Brooks'];
	const met = $state<Record<string, string>>({ 'Lena Vasquez': '2027-01-04' });
	let meeting = $state<string>();
	let meetingDay = $state('2027-01-05');
	let confirming = $state<string>();

	const dayOf = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }); // dates:ignore -- a prototype's typed day.
	const other = (name: string) => available.find((each) => each !== name)!;

	function record(event: SubmitEvent) {
		event.preventDefault();
		if (meeting && meetingDay) met[meeting] = meetingDay;
		meeting = undefined;
	}

	function send(name: string, way: Way) {
		sent = [...sent, { name, way }];
		isFormOpen = false;
	}
</script>

<stack-l space="var(--space-4)">
	{#if moment === 'form'}
		<div class="top">
			<Text text={sent.length === 0 ? 'Nobody has been offered this work yet.' : `${sent.length} ${sent.length === 1 ? 'Offer' : 'Offers'} open, sent Dec 23.`} />
			<Button label="Offer this work" variant={sent.length > 0 ? 'secondary' : 'primary'} onClick={() => (isFormOpen = true)} />
		</div>
		{#if sent.length > 0}
			<StatusCardList>
				{#each sent as offer (offer.name)}
					<StatusCard hue="accent" icon="clock-counter-clockwise" status="Awaiting a decision" day="until Dec 30" title={offer.name} figure={offer.name === 'Priya Raman' ? undefined : '$1,200.00'} figureNote="offered Dec 23">
						<span class="fact"><Icon name="handshake" size={20} /> {offer.way === 'meet' ? 'The family meets first' : 'First yes gets it'}</span>
					</StatusCard>
				{/each}
			</StatusCardList>
		{/if}
	{:else}
		{#if confirmed}
			<Notice variant="status" message="{confirmed} is confirmed. {other(confirmed)} has been told." />
		{:else}
			<div class="top">
				<Text text="2 available. Confirm by Jan 8." />
				<Button label="Offer this work" variant="secondary" onClick={() => (isFormOpen = true)} />
			</div>
		{/if}
		<StatusCardList>
			{#each available as name (name)}
				{#snippet foot()}
					{#if meeting === name}
						<!-- stacked-form:ignore: one field inside a card. -->
						<form class="meeting" onsubmit={record} novalidate>
							<Field label="Day the family met {name}" kind="date" value={meetingDay} onInput={(value) => (meetingDay = value)} />
							<div class="acts">
								<Button label="Save" type="submit" />
								<Button label="Cancel" variant="secondary" onClick={() => (meeting = undefined)} />
							</div>
						</form>
					{:else if confirming === name}
						<InPlaceConfirm
							heading="Confirm {name}?"
							consequence="{met[name] ? '' : 'No meeting with the family is recorded. '}{name} joins this birth, and {other(name)} is told that another Doula was confirmed."
							confirmLabel="Confirm {name}"
							isRequest
							onConfirm={() => {
								confirming = undefined;
								onConfirm(name);
							}}
							onCancel={() => (confirming = undefined)}
						/>
					{:else}
						<div class="acts">
							<Button label="Confirm" ariaLabel="Confirm {name}" variant={met[name] ? 'primary' : 'secondary'} onClick={() => (confirming = name)} />
							<Button label={met[name] ? 'Change the day' : 'Family met'} variant={met[name] ? 'text' : 'secondary'} onClick={() => (meeting = name)} />
						</div>
					{/if}
				{/snippet}
				<StatusCard
					hue={confirmed && confirmed !== name ? 'neutral' : 'success'}
					icon={confirmed && confirmed !== name ? 'x' : (confirmed ? 'check-circle' : 'user-check')}
					status={confirmed === name ? 'Confirmed' : (confirmed ? 'Not chosen' : 'Available')}
					day={confirmed ? 'Jan 5' : 'until Jan 8'}
					title={name}
					figure="$1,200.00"
					figureNote="offered Dec 23"
					foot={confirmed ? undefined : foot}
				>
					<span class="fact"><Icon name="users" size={20} /> {met[name] ? `Family met ${dayOf(met[name])}` : 'Family not met yet'}</span>
				</StatusCard>
			{/each}
		</StatusCardList>
		<stack-l space="var(--space-3)">
			<Heading level={3} text="Earlier Offers" />
			<div class="earlier">
				<span class="fact"><Icon name="x" size={20} /> <strong>Declined</strong> Dec 24</span>
				<strong>Priya Raman</strong>
				<SummaryList rows={[{ label: 'Reason', value: 'Away the week of Mar 14' }]} isCompact />
			</div>
		</stack-l>
	{/if}
</stack-l>

<Drawer bind:open={isFormOpen} heading="Offer this work">
	{#if isFormOpen}
		<OfferForm settled={moment === 'answers' ? 'meet' : sent[0]?.way} onSend={send} onCancel={() => (isFormOpen = false)} />
	{/if}
</Drawer>

<style>
	.top,
	.acts {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-3) var(--space-6);
	}

	.acts {
		gap: var(--space-3);
	}

	.meeting {
		display: grid;
		gap: var(--space-4);
	}

	.fact {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}

	.earlier {
		display: grid;
		gap: var(--space-2);
		padding: var(--space-3) var(--space-4);
		border-radius: var(--radius-card);
		background-color: var(--color-surface-container);
	}
</style>
