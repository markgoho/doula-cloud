<script lang="ts">
	import type { ErasureHold } from '#lib/clientErasure.js';
	import { formatCalendarDay, formatInstant } from '#lib/dates.js';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
	import ConfirmDialog from '#lib/components/molecules/ConfirmDialog.svelte';
	import RecordFacts, { type RecordFact } from '#lib/components/molecules/RecordFacts.svelte';

	import type { ErasedContact } from './clientSections.js';

	interface Properties {
		hold: ErasureHold;
		name: string;
		zone: string;
		error: string;
		contact?: ErasedContact;
		isTelling: boolean;
		onTold: () => Promise<void>;
		onFinish: () => Promise<void>;
	}

	let { hold, name, zone, error, contact, isTelling, onTold, onFinish }: Properties = $props();

	let isConfirmOpen = $state(false);

	const OPEN_REASONS: Record<NonNullable<ErasureHold['openReason']>, string> = {
		mailing_unrecorded: 'Claim mailing not recorded',
		payer_undecided: 'Payer not finished with the Claim',
		no_period: 'No period set by the payer'
	};

	const facts: RecordFact[] = $derived([
		{ label: 'Kept', value: 'Name, date of birth, address, member ID' },
		{ label: 'Why', value: 'Medicaid claim' },
		hold.until
			? { label: 'Kept until', value: formatCalendarDay(hold.until), datetime: hold.until }
			: { label: 'Kept until', value: 'No date yet', more: hold.openReason && OPEN_REASONS[hold.openReason] },
		...(hold.toldAt ? [{ label: 'Client told', value: formatInstant(hold.toldAt, zone), more: hold.toldBy }] : [])
	]);
	const reach: RecordFact[] = $derived(
		contact && !hold.toldAt
			? [
					...(contact.emailHref ? [{ label: 'Email', icon: 'envelope-simple' as const, value: contact.email, href: contact.emailHref }] : []),
					...(contact.phoneHref ? [{ label: 'Phone', icon: 'phone' as const, value: contact.phoneNumber, href: contact.phoneHref }] : [])
				]
			: []
	);
</script>

<RecordFacts {facts} />
{#if error}
	<Notice variant="error" message={error} />
{/if}
<div class="words">
	<Heading level={3} variant="card" text={contact ? `Words for ${contact.name}` : 'Words for the Client'} focusOnAppearing={contact !== undefined} />
	<blockquote><Text text={hold.notice ?? ''} /></blockquote>
	{#if reach.length > 0}
		<RecordFacts facts={reach} />
		<Text step="body-sm" tone="variant" text="These are erased from the record too. You will not see them again once you leave this page." />
	{/if}
	{#if !hold.toldAt}
		<div><Button label="Record that the Client was told" variant="secondary" loading={isTelling} onClick={onTold} /></div>
	{/if}
</div>
{#if hold.canFinish}
	<div><Button label="Finish deleting {name}'s records" variant="secondary" onClick={() => (isConfirmOpen = true)} /></div>
	<ConfirmDialog
		bind:open={isConfirmOpen}
		title="Finish deleting {name}'s records"
		consequence="This permanently deletes the name, date of birth, address and member ID kept for {name}'s Medicaid claim. This cannot be undone."
		confirmLabel="Finish deleting"
		{error}
		onConfirm={onFinish}
	/>
{/if}

<style>
	@layer components {
		.words {
			display: flex;
			flex-direction: column;
			gap: var(--space-3);
			max-inline-size: var(--measure);
		}

		.words > :global(h3) {
			scroll-margin-block-start: calc(var(--top-bar-height) + var(--space-4));
		}

		blockquote {
			margin: 0;
			padding: var(--space-4);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
		}
	}
</style>
