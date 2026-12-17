<script lang="ts">
	/*
	 * One Visit as facts (ADR-0077, #3510): who, what kind, when and, where
	 * there are several Doulas, whose. Move takes it to another day or time
	 * here (#3631); Open record goes to the Visit on its Engagement, where its
	 * notes, timing and Doula are changed.
	 */
	import Avatar from '#lib/components/atoms/Avatar.svelte';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Dialog from '#lib/components/molecules/Dialog.svelte';
	import RecordFacts, { type RecordFact } from '#lib/components/molecules/RecordFacts.svelte';
	import { whenWords } from '#lib/scheduleMonth.js';
	import { NO_LONGER_ON_THIS_ENGAGEMENT, visitTypeLabel } from '#lib/engagementDetail.js';
	import type { ScheduledVisit } from '#lib/visitSchedule.js';

	interface Properties {
		open: boolean;
		visit: ScheduledVisit | undefined;
		hasManyDoulas: boolean;
		timeZone: string;
		now: Date;
		recordHref: string;
		onMove: () => void;
	}

	let { open = $bindable(), visit, hasManyDoulas, timeZone, now, recordHref, onMove }: Properties = $props();

	const clientName = $derived(visit?.clientName ?? '');
	const parts = $derived(clientName.trim().split(/\s+/));
	const holder = $derived(hasManyDoulas ? visit?.staffId : visit?.engagementId);
	const doulaParts = $derived((visit?.staffName ?? '').trim().split(/\s+/));
	const facts = $derived.by((): RecordFact[] => {
		if (!visit) return [];
		const when: RecordFact = {
			label: 'When',
			icon: 'clock',
			value: whenWords(visit.scheduledAt, timeZone, now)
		};
		if (!hasManyDoulas) return [when];
		return [
			when,
			visit.isOffEngagement
				? { label: 'Doula', icon: 'warning', value: NO_LONGER_ON_THIS_ENGAGEMENT, tone: 'attention' }
				: { label: 'Doula', lead: doula, value: visit.staffName }
		];
	});
</script>

{#snippet doula()}
	<Avatar firstName={doulaParts[0]!} lastName={doulaParts.length > 1 ? doulaParts.at(-1) : ''} size="xs" personId={visit?.staffId} />
{/snippet}

<Dialog bind:open label={clientName} initialFocus="heading">
	<div class="head">
		<Avatar firstName={parts[0]!} lastName={parts.length > 1 ? parts.at(-1) : ''} size="lg" personId={holder} />
		<div class="who">
			<Heading level={2} variant="section" text={clientName} />
			<p>{visit ? `${visitTypeLabel(visit.type)} visit` : ''}</p>
		</div>
		<Button label="Close" variant="secondary" icon="x" iconOnly onClick={() => (open = false)} />
	</div>
	<RecordFacts {facts} />
	<div class="acts">
		<Button label="Move" icon="calendar-blank" onClick={onMove} />
		<Link href={recordHref} label="Open record" variant="secondary" />
	</div>
</Dialog>

<style>
	@layer components {
		.head {
			display: flex;
			align-items: center;
			gap: var(--space-4);
			margin-block-end: var(--space-4);
		}

		.who {
			flex: 1;
			min-inline-size: 0;
		}

		p {
			margin: 0;
			color: var(--color-on-surface-muted);
		}

		.acts {
			display: flex;
			flex-wrap: wrap;
			gap: var(--space-3);
			margin-block-start: var(--space-5);
		}
	}
</style>
