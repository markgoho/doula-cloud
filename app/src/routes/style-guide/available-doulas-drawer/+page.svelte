<script module lang="ts">
	import type { DemoVariant } from '../drag-surface/dragSurface.js';

	type Shown = 'list' | 'none' | 'failed';

	interface Properties {
		shown?: Shown;
	}

	export const variants: readonly DemoVariant<Properties>[] = [
		{ name: 'Available Doulas, a list', props: { shown: 'list' } },
		{ name: 'Available Doulas, no one free', props: { shown: 'none' } },
		{ name: 'Available Doulas, the read failed', props: { shown: 'failed' } }
	];
</script>

<script lang="ts">
	import type { HoleTarget } from '#lib/availableDoulas.js';
	import type { Fetcher } from '#lib/fetcher.js';
	import AvailableDoulasDrawer from '#lib/components/organisms/AvailableDoulasDrawer.svelte';

	let { shown = 'list' }: Properties = $props();

	let isOpen = $state(true);

	// jscpd:ignore-start -- the spec declares the same hole and Staff member
	const hole: HoleTarget = {
		practiceId: 'practice',
		clock: { timeZone: 'America/New_York', changesAt: '08:00' },
		engagementId: 'casey',
		clientName: 'Casey Estrada-Hollingsworth',
		dueDate: '2026-12-16',
		start: '2026-12-24',
		end: '2026-12-30',
		kind: 'nobody',
		gapIds: []
	};

	const member = (staffId: string, name: string, employmentType: string) => ({
		staffId,
		name,
		email: '',
		roles: ['doula'],
		employmentType,
		workState: 'NY',
		workStateReportedAt: '',
		hasNpi: false
	});
	// jscpd:ignore-end

	const busy = (staffId: string) => ({
		engagementId: `birth-${staffId}`,
		clientName: 'Another Client',
		window: { start: '2026-12-01', end: '2027-01-30' },
		onCall: [{ staffId, name: '', days: [{ start: '2026-12-26', end: '2027-01-05' }], narrowed: false }],
		gaps: [],
		unstaffedDays: [],
		uncovered: false
	});

	const members = [
		member('bethany', 'Bethany Kroll', 'employee'),
		member('marisol', 'Marisol Terrazas', 'employee'),
		member('persephone', 'Persephone Adeyemi-Wollstonecraft', 'employee'),
		member('priya', 'Priya Raman', 'employee'),
		member('lena', 'Lena Vasquez', 'contractor')
	];

	const answer = (body: unknown) => Response.json(body, { status: 200 });
	const fetcher: Fetcher = async (path) => {
		if (shown === 'failed') return new Response('{}', { status: 500 });
		if (path.includes('/staff')) return answer({ members: shown === 'none' ? [] : members, invitations: { items: [], hasMore: false } });
		return answer({
			from: hole.start,
			to: hole.end,
			today: '2026-12-15',
			windows: [busy('marisol'), busy('priya')],
			noWindow: [],
			doulas: []
		});
	};
</script>

<stack-l space="var(--space-6)">
	<h1>Available Doulas drawer</h1>

	<section>
		<h2>Who could take the days nobody is on call</h2>
		<p>
			Opened from a gap in an on call bar, or from "Add a Doula". It reads who is at the Practice and
			who is on call for what in those days, and says one fact for each: free, or how many other
			births. An employee is put on call; a contractor is sent an Offer, which asks for a fee.
		</p>
		<AvailableDoulasDrawer
			bind:open={isOpen}
			{hole}
			{fetcher}
			description="39 weeks, due Dec 16"
		/>
	</section>
</stack-l>
