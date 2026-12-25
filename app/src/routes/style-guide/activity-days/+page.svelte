<script lang="ts">
	import { historyEntries } from '#lib/historyEntries.js';
	import ActivityDays from '#lib/components/molecules/ActivityDays.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Text from '#lib/components/atoms/Text.svelte';

	const now = Date.now();
	const hoursAgo = (hours: number) => new Date(now - hours * 3_600_000).toISOString();
	const zone = 'America/New_York';
	const history = historyEntries(
		[
			{ at: hoursAgo(1), icon: 'receipt', title: 'Invoice paid', who: 'Camille Boyd' },
			{
				at: hoursAgo(26),
				icon: 'pencil-simple',
				title: 'Answers changed: Allergies, Birth setting, Care provider and 3 more',
				who: 'Renata Alvarez',
				lists: [
					{
						summary: 'All 6 answers changed',
						items: [
							'Allergies',
							'Birth setting',
							'Care provider',
							'Consents to photos at the birth, including of the newborn in the first hour',
							'Pronouns',
							'Support people'
						]
					}
				]
			},
			{ at: hoursAgo(24 * 400), icon: 'notebook', title: 'Birth outcome corrected: Birth, Nov 3 to Loss, Nov 3', who: 'Maya Torres' }
		],
		zone
	);
</script>

<stack-l space="var(--space-6)">
	<Heading level={2} variant="section" text="Activity days" />
	<Text
		text="A record's history under a heading for each day, read a page at a time. An entry that counts what it did not name opens to name every one."
		tone="variant"
	/>
	<ActivityDays entries={history} timeZone={zone} more={{ hasMore: true, isLoading: false, error: "We couldn't load more activity.", onLoadMore: () => {} }} />
</stack-l>
