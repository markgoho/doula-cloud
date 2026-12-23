<script lang="ts">
	// PROTOTYPE (#3937): what the Client reads and agrees to in the portal.
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Checkbox from '#lib/components/atoms/Checkbox.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import RecordFacts from '#lib/components/molecules/RecordFacts.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import StatusCard from '#lib/components/molecules/StatusCard.svelte';
	import StatusCardList from '#lib/components/molecules/StatusCardList.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import PortalShell, { type PortalNavItem } from '#lib/components/organisms/PortalShell.svelte';
	import DocumentPage from '#lib/components/templates/DocumentPage.svelte';
	import Field from '../prototype-shared/Field.svelte';
	import HourCards from './HourCards.svelte';
	import VisitRows from './VisitRows.svelte';
	import { camilleVisits, money, type Walk } from './walk.svelte.js';

	let { walk, moment, onNext }: { walk: Walk; moment: 'asked' | 'agree' | 'hours'; onNext: () => void } = $props();

	const place = (label: string, icon: PortalNavItem['icon'], isInBar: boolean): PortalNavItem => ({ label, icon, isInBar, href: `#/portal-${label}`, current: label === 'Your care' });
	const navItems = [
		place('Your care', 'hand-heart', true),
		place('Messages', 'chat-circle', true),
		place('Contract', 'signature', false),
		place('Invoices', 'receipt', true),
		place('Notifications', 'tray', false)
	];
	const signOut = async () => ({ ok: true }) as const;

	const isAgreed = $derived(moment === 'hours');
	const visits = $derived(camilleVisits.map((visit) => ({ ...visit, minutes: visit.minutes ?? walk.recorded ?? 180 })));
	const used = (kind?: 'day' | 'night') => visits.reduce((sum, visit) => sum + (kind === undefined || visit.kind === kind ? visit.minutes : 0), 0);
	const day = $derived(Number(walk.dayHours) + (isAgreed ? Number(walk.addDay) : 0));
	const night = $derived(Number(walk.nightHours) + (isAgreed ? Number(walk.addNight) : 0));
	const buckets = $derived(
		walk.hasNight
			? [{ label: 'Day hours', bought: day, usedMinutes: used('day') }, { label: 'Night hours', bought: night, usedMinutes: used('night') }]
			: [{ label: 'Hours', bought: day, usedMinutes: used() }]
	);

	let legalName = $state('');
	let isAttested = $state(false);
	let nameError = $state<string>();
	let attestError = $state<string>();

	function agree(event: SubmitEvent) {
		event.preventDefault();
		nameError = legalName.trim() === '' ? 'Enter your full legal name' : undefined;
		attestError = isAttested ? undefined : 'Confirm that you agree';
		if (!nameError && !attestError) onNext();
	}
</script>

{#snippet see()}
	<Link href="#/agree" label="Read and agree" variant="pill" onClick={onNext} />
{/snippet}

{#snippet home()}
	<div class="grid">
		<div class="main">
			{#if moment === 'asked'}
				<section>
					<Heading level={2} text="Needs you" />
					<StatusCardList>
						<StatusCard hue="warning" icon="clock" status="More hours to agree to" title={walk.addedWords} figure={money(walk.addedCents)} foot={see} />
					</StatusCardList>
				</section>
			{/if}
			<section>
				<Heading level={2} text="Your next visit" />
				<RecordFacts
					arrangement="card"
					facts={[
						{ label: 'Doula', avatar: { name: 'Lena Vasquez', personId: 'Lena Vasquez' }, value: 'Lena Vasquez' },
						{ label: 'Visit', icon: 'calendar-blank', value: 'Mon, Dec 28, 10:00pm' }
					]}
				/>
			</section>
			<section>
				<Heading level={2} text="Your hours" />
				<HourCards {buckets} boughtWord="in your contract" /> <!-- voice:ignore -- a screen a Client reads: lowercase contract. -->
			</section>
			<section>
				<Heading level={3} text="Visits that used them" />
				<VisitRows {visits} hasKinds={walk.hasNight} />
			</section>
		</div>
		<div class="side">
			<RecordFacts
				arrangement="card"
				facts={[
					{ label: 'Contract', icon: 'signature', value: isAgreed ? 'Contract, changed Dec 23' : 'Contract, signed Dec 2', href: '#/contract' },
					{ label: 'Invoices', icon: 'receipt', value: 'Invoices, nothing to pay', href: '#/invoices' }
				]}
			/>
			<section>
				<Heading level={2} text="Your doulas" />
				<ul>
					{#each ['Priya Raman', 'Lena Vasquez', 'Imani Brooks'] as doula (doula)}
						<li><Avatar personId={doula} size="md" /><strong>{doula}</strong></li>
					{/each}
				</ul>
				<div><Link href="#/messages" label="Send a message" variant="pill" icon="chat-circle" /></div>
			</section>
		</div>
	</div>
{/snippet}

{#snippet agreement()}
	<stack-l space="var(--space-8)">
		<SummaryList
			rows={[
				{ label: 'Hours to add', value: walk.addedWords },
				{ label: 'Price of these hours', value: money(walk.addedCents) },
				{ label: 'Your contract price now', value: money(walk.hourPriceCents) }, // voice:ignore -- a screen a Client reads.
				{ label: 'Your new contract price', value: money(walk.hourPriceCents + walk.addedCents) } // voice:ignore -- a screen a Client reads.
			]}
			isBordered
		/>
		<StackedForm onSubmit={agree}>
			<Field label="Full legal name" value={legalName} error={nameError} onInput={(value) => (legalName = value)} />
			<LabeledField label="I agree to these hours and this price, and I am signing electronically" orientation="inline" error={attestError}>
				{#snippet children(control)}
					<Checkbox checked={isAttested} onChange={(checked) => (isAttested = checked)} {...control} />
				{/snippet}
			</LabeledField>
			<cluster-l space="var(--space-3)" align="center">
				<Button label="Agree" type="submit" />
				<Link href="#/messages" label="Send a message" />
			</cluster-l>
		</StackedForm>
	</stack-l>
{/snippet}

<PortalShell practiceName="Rooted Birth Collective" switcherLabel="Rooted Birth Collective, December 2026" {navItems} name="Camille Boyd" accountHref="#/account" {signOut}>
	{#if moment === 'agree'}
		<DocumentPage title="More hours" backHref="#/care" backLabel="Your care" content={agreement} />
	{:else}
		<DocumentPage isWide title="Your care" content={home} />
	{/if}
</PortalShell>

<style>
	section,
	.main,
	.side {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		min-inline-size: 0;
	}

	.grid {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		gap: var(--space-8);
	}

	.main,
	.side {
		gap: var(--space-8);
	}

	/* tokens:ignore -- a prototype's own size, on a branch that never merges. */
	.main {
		flex: 1 1 24rem;
		max-inline-size: 34rem;
	}

	/* tokens:ignore -- a prototype's own size, on a branch that never merges. */
	.side {
		flex: 1 1 16rem;
		max-inline-size: 22rem;
	}

	ul {
		display: grid;
		gap: var(--space-3);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		display: flex;
		align-items: center;
		gap: var(--space-3);
	}
</style>
