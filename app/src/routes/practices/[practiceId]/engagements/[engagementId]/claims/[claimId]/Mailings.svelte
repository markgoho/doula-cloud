<script lang="ts">
	import Heading from '#lib/components/atoms/Heading.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import { formatCalendarDay } from '#lib/dates.js';
	import MailingForm from './MailingForm.svelte';
	import { correctMailing, mailedRows, recordNextMailing, type ClaimDraft, type ClaimMailing, type ClaimReference } from '../claim.js';

	interface Properties {
		claim: ClaimDraft;
		mailings: ClaimMailing[];
		reference: ClaimReference;
		onChange: (claim: ClaimDraft) => void;
	}

	let { claim, mailings, reference, onChange }: Properties = $props();
</script>

<section class="mailings" aria-labelledby="claim-mailings"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
	<Heading level={2} variant="section" id="claim-mailings" text="Mailed to the payer" />
	{#each mailings as mailing (`${mailing.mailingId} ${mailing.before?.length}`)}
		<div class="mailing">
			<SummaryList rows={mailedRows(mailing)} />
			{#if claim.mailing}
				<MailingForm
					id="mailing-{mailing.mailingId}"
					summary="Correct the mailing of {formatCalendarDay(mailing.says.mailedOn)}"
					button="Correct the mailing"
					question={claim.mailing}
					said={mailing.says}
					write={(stated) => correctMailing(reference, mailing.mailingId, stated)}
					{onChange}
				/>
			{/if}
		</div>
	{/each}
	{#if claim.mailing?.again}
		{#key mailings.length}
			<MailingForm
				id="next-mailing"
				summary="Record another mailing"
				button="Record the mailing"
				question={claim.mailing}
				write={(stated) => recordNextMailing(reference, stated)}
				{onChange}
			/>
		{/key}
	{/if}
</section>

<style>
	@layer components {
		.mailings,
		.mailing {
			display: grid;
			gap: var(--space-3);
			min-inline-size: 0;
			overflow-wrap: anywhere;
		}

		.mailings {
			row-gap: var(--space-6);
		}
	}
</style>
