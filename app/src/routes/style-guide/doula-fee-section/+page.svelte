<script lang="ts" module>
	export const hasModal = true;
</script>

<script lang="ts">
	import { defined } from '#lib/defined.js';
	import DoulaFeeSection from '#lib/components/organisms/DoulaFeeSection.svelte';
	import type { DoulaFee } from '#lib/doulaFee.js';

	/*
	 * Two fees, every field's states between them (ADR-0025's Fixtures
	 * section): one still on the birth and not paid, one ended, paid, with
	 * the longest name, amount and note a Practice would write.
	 */
	const unpaid: DoulaFee = {
		attachmentId: 'att_1',
		staffId: 'staff_1',
		doulaName: 'Lena Vasquez',
		amountCents: 45_000,
		acceptedOn: '2026-10-27'
	};
	const paid: DoulaFee = {
		attachmentId: 'att_2',
		staffId: 'staff_2',
		doulaName: 'Alexandra Montgomery-Vasquez',
		amountCents: 425_000,
		acceptedOn: '2026-06-02',
		endedOn: '2026-09-14',
		paid: {
			id: 'fp_2',
			amountCents: 425_000,
			method: 'bank_transfer',
			note: 'Zelle to the business account, reference DC-2026-0914-backup',
			paidOn: '2026-09-30',
			recordedBy: 'Renata Alvarez-Whitfield',
			recordedAt: '2026-09-30T15:00:00Z'
		}
	};

	const sixFees: DoulaFee[] = Array.from({ length: 6 }, (_, index) => ({
		...(index % 2 === 0 ? paid : unpaid),
		attachmentId: `att_six_${index}`,
		staffId: `staff_six_${index}`,
		doulaName: defined(['Lena Vasquez', 'Alexandra Montgomery-Vasquez', 'Fern Okada', 'Yolanda Prieto', 'Trish Halvorsen', 'Kimiko Nakashima'][index])
	}));
</script>

<stack-l space="var(--space-6)">
	<h1>Doula fee section</h1>
	<p>Each contractor's accepted fee on an Engagement, and whether the Practice has recorded paying it.</p>

	<section>
		<h2>One paid, one not, unpaid first</h2>
		<DoulaFeeSection fees={[paid, unpaid]} practiceTimezone="America/New_York" onRecord={async () => {}} onRemove={async () => {}} />
	</section>

	<section>
		<h2>Six fees, three paid</h2>
		<DoulaFeeSection fees={sixFees} practiceTimezone="America/New_York" onRecord={async () => {}} onRemove={async () => {}} />
	</section>

	<section>
		<h2>One fee, not paid</h2>
		<DoulaFeeSection fees={[unpaid]} practiceTimezone="America/New_York" onRecord={async () => {}} onRemove={async () => {}} />
	</section>

	<section>
		<h2>No fee agreed</h2>
		<DoulaFeeSection fees={[]} practiceTimezone="America/New_York" onRecord={async () => {}} onRemove={async () => {}} />
	</section>
</stack-l>
