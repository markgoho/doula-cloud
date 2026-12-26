<script lang="ts">
	import type { ComponentProps, Snippet } from 'svelte';
	import { actStatus } from '#lib/actStatus.svelte.js';
	import { agreedHours } from '#lib/addedHours.js';
	import { formatScheduledVisit } from '#lib/dates.js';
	import { SERVICE_PROBLEM } from '#lib/formErrors.js';
	import { balanceLine, hoursKindLabel, lengthWords, type EngagementHours } from '#lib/hours.js';
	import { formatAmount } from '#lib/invoice.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Icon from '#lib/components/atoms/Icon.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Skeleton from '#lib/components/atoms/Skeleton.svelte';
	import EmptyState from '#lib/components/molecules/EmptyState.svelte';
	import HourCards from '#lib/components/molecules/HourCards.svelte';
	import HourVisits from '#lib/components/molecules/HourVisits.svelte';
	import type { HourVisit } from '#lib/components/molecules/HourVisits.types.js';
	import MenuButton from '#lib/components/molecules/MenuButton.svelte';
	import RecordFacts, { type RecordFact } from '#lib/components/molecules/RecordFacts.svelte';
	import StatusCardList from '#lib/components/molecules/StatusCardList.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import { keptVisitChange } from '#lib/keptVisitChange.svelte.js';
	import { heldLength } from '#lib/unsentOverlay.js';
	import { KEPT_NOT_SENT } from '#lib/unsentWrites.svelte.js';
	import type { HoursSection } from './hoursSection.svelte.js';
	import AddHours from './AddHours.svelte';
	import MissingLength from './MissingLength.svelte';
	import OutOfDateNotice from './OutOfDateNotice.svelte';

	interface Properties {
		section: Pick<HoursSection, 'read' | 'load' | 'recordLength' | 'setKind'>;
		timeZone: string;
		isClientErased: boolean;
		/**
		What adds hours to a signed Contract sold by the hour (#4284).
		*/
		adding?: Pick<ComponentProps<typeof AddHours>, 'section' | 'clientName' | 'firstName'>;
		loadFailure: Snippet<[string, () => void]>;
	}

	let { section, timeZone, isClientErased, adding, loadFailure }: Properties = $props();

	const acted = actStatus();
	let kindError = $state('');
	let isStatusFocused = $state(true);
	const keptLength = keptVisitChange();
	let refused = $state.raw<{ visitId: string; words: string }>();

	const hours = $derived(section.read.value);
	const rows = $derived(
		(hours?.visits ?? []).map((visit): HourVisit => ({
			visitId: visit.visitId,
			minutes: visit.minutes,
			kind: visit.kind,
			when: visit.at && formatScheduledVisit(visit.at, timeZone),
			at: visit.at,
			name: visit.name,
			personId: visit.staffId,
			pictureOf: visit.staffId
		}))
	);

	// Hours that came with the birth and hours bought since are one count.
	const isMoreBought = $derived(agreedHours(adding?.section.contract).some((added) => added.minutes !== undefined));
	const boughtWord = (isIncluded: boolean) => (isIncluded ? (isMoreBought ? 'in all' : 'included') : 'bought');

	function endedFacts({ balances, money }: EngagementHours): RecordFact[] {
		return [
			...balances.map((balance) => ({
				label: 'Hours',
				icon: 'clock' as const,
				value: `${balanceLine(balance, 'unused')} of ${lengthWords(balance.boughtMinutes)}`
			})),
			...(money?.worthCents === undefined ? [] : [{ label: 'Unused hours', icon: 'coins' as const, value: `Worth ${formatAmount(money.worthCents)}` }]),
			...(money
				? [
						{ label: 'Invoices', icon: 'receipt' as const, value: `Paid ${formatAmount(money.paidCents)}`, href: '#invoices' },
						{
							label: 'Refund',
							icon: 'hand-coins' as const,
							value: money.refundedCents > 0 ? `Refunded ${formatAmount(money.refundedCents)}` : 'No Refund'
						}
					]
				: [])
		];
	}

	async function recordLength(visitId: string, minutes: number) {
		acted.clear();
		refused = undefined;
		isStatusFocused = true;
		const saved = `Length saved: ${lengthWords(minutes)}`;
		const isKept = await section.recordLength(visitId, minutes);
		acted.say(isKept ? KEPT_NOT_SENT : saved);
		if (!isKept) return;
		keptLength.follow({
			visitId,
			onSent: () => {
				// Said without taking focus: the person may be on to the next length.
				if (!['', KEPT_NOT_SENT].includes(acted.message)) return;
				isStatusFocused = false;
				acted.say(saved);
			},
			onRefused: (words) => {
				acted.clear();
				refused = { visitId, words };
			}
		});
	}

	async function changeKind(visit: HourVisit) {
		const kind = visit.kind === 'overnight' ? 'daytime' : 'overnight';
		acted.clear();
		isStatusFocused = true;
		kindError = '';
		try {
			await section.setKind(visit.visitId, kind);
			acted.say(`${visit.when ?? 'No date'}: ${hoursKindLabel(kind)}`);
		} catch (error_) {
			kindError = error_ instanceof Error && error_.message ? error_.message : SERVICE_PROBLEM;
		}
	}
</script>

{#snippet cards({ balances, included }: EngagementHours)}
	<HourCards {balances} boughtWord={boughtWord(included)} />
{/snippet}

{#snippet dots()}
	<Icon name="dots-three" size={24} />
{/snippet}

{#snippet kindMenu(visit: HourVisit)}
	<MenuButton label="More acts, {visit.name}, {visit.when ?? 'no date'}" visual={dots} iconOnly align="end" closesOnButtonPress>
		<Button label={visit.kind === 'overnight' ? 'Count as daytime' : 'Count as overnight'} variant="menu" onClick={() => changeKind(visit)} />
	</MenuButton>
{/snippet}

{#if section.read.errorInPlace}
	{@render loadFailure('the Hours', () => void section.load())}
{:else if hours}
	<stack-l space="var(--space-6)">
		<OutOfDateNotice what="Hours" isOutOfDate={section.read.isOutOfDate} onRetry={section.load} />
		{#if acted.message}
			<Notice variant="status" message={acted.message} isFocusedOnAppear={isStatusFocused} />
		{/if}
		{#if kindError}
			<Notice variant="error" message={kindError} isFocusedOnAppear />
		{/if}

		{#if hours.missing.length > 0}
			<StatusCardList>
				{#each hours.missing as visit (visit.visitId)}
					<MissingLength
						{visit}
						{timeZone}
						held={heldLength(visit.visitId)}
						refusal={refused?.visitId === visit.visitId ? refused.words : undefined}
						canRecord={!isClientErased && !section.read.isOutOfDate}
						onRecord={recordLength}
					/>
				{/each}
			</StatusCardList>
		{/if}

		{#if hours.ended}
			<RecordFacts arrangement="card" facts={endedFacts(hours)} />
		{:else if hours.balances.length > 0}
			{#if adding && !hours.included}
				<AddHours
					section={adding.section}
					balances={hours.balances}
					clientName={adding.clientName}
					firstName={adding.firstName}
					{timeZone}
					canAdd={!isClientErased && !section.read.isOutOfDate}
				>
					{@render cards(hours)}
				</AddHours>
			{:else}
				{@render cards(hours)}
			{/if}
		{:else}
			<EmptyState message="No hours yet." />
		{/if}

		{#if rows.length > 0}
			<stack-l space="var(--space-3)">
				<Heading level={3} text="By Doula" />
				<div class="doulas">
					<SummaryList rows={hours.doulas.map((doula) => ({ label: doula.name, value: lengthWords(doula.minutes) }))} isCompact />
				</div>
			</stack-l>

			<stack-l space="var(--space-4)">
				<Heading level={3} text="Visits that used hours" />
				<HourVisits visits={rows} act={hours.tellsOvernight && !isClientErased && !section.read.isOutOfDate ? kindMenu : undefined} />
			</stack-l>
		{/if}
	</stack-l>
{:else}
	<Skeleton label="Loading the Hours" />
{/if}

<style>
	.doulas {
		/* tokens:ignore -- a name and its hours read as one line, not across the pane. */
		max-inline-size: 24rem;
	}
</style>
