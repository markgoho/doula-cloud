<script lang="ts" module>
	export const hasModal = true;
</script>

<script lang="ts">
	import BirthOutcomeSection from '#lib/components/organisms/BirthOutcomeSection.svelte';
	import type { BirthOutcomeResult } from '#lib/engagementDetail.js';

	/*
	 * Six states, because every one of them is a different screen and a
	 * style-guide entry that shows one hides the rest (govuk-alignment.md,
	 * rule 4): the question itself while nothing is recorded, the same
	 * question answered by a row frozen elsewhere, a recorded live birth an
	 * Owner may correct, twins with one not born alive, a recorded loss read by somebody who may not, and
	 * the unrecorded state a contractor Doula sees -- no control at all.
	 *
	 * The recorded pair is a `loss` in one of them on purpose. That is the
	 * hardest thing this section ever says, and the sweep should measure
	 * the sentence a Practice will actually read rather than the cheerful
	 * one (ADR-0025).
	 */
	const recorded: BirthOutcomeResult = {
		kind: 'recorded',
		facts: { birthOutcome: 'live_birth', pregnancyEndedOn: '2026-08-14' }
	};
	const frozen: BirthOutcomeResult = {
		kind: 'confirmable',
		message:
			'this care already has a birth outcome; only a Practice Owner can correct it'
	};
</script>

<stack-l space="var(--space-6)">
	<h1>Birth outcome section</h1>

	<section>
		<h2>Nothing recorded, and this reader may record it</h2>
		<BirthOutcomeSection timeZone="America/New_York" kind="birth" canRecord canCorrect={false} onRecord={async () => recorded} />
	</section>

	<section>
		<h2>Nothing recorded, and the row is already frozen elsewhere</h2>
		<p>Submitting here answers with the press-through an Owner confirms.</p>
		<BirthOutcomeSection timeZone="America/New_York" kind="birth" canRecord canCorrect onRecord={async () => frozen} />
	</section>

	<section>
		<h2>Recorded, read by a Practice Owner</h2>
		<BirthOutcomeSection timeZone="America/New_York"
			outcome="live_birth"
			endedOn="2026-08-14"
			kind="birth"
			recordedBy="Priya Raman"
			recordedOn="Aug 15"
			canRecord
			canCorrect
			onRecord={async () => recorded}
		/>
	</section>

	<section>
		<h2>Recorded for twins, one of them not born alive</h2>
		<BirthOutcomeSection
			timeZone="America/New_York"
			outcome="live_birth"
			endedOn="2026-08-14"
			babies={2}
			babiesBornAlive={1}
			kind="birth"
			recordedBy="Priya Raman"
			recordedOn="Aug 15"
			canRecord
			canCorrect={false}
			onRecord={async () => recorded}
		/>
	</section>

	<section>
		<h2>Recorded, read by somebody who may not correct it</h2>
		<BirthOutcomeSection timeZone="America/New_York"
			outcome="loss"
			endedOn="2026-08-14"
			kind="birth"
			recordedBy="Priya Raman"
			recordedOn="Aug 15"
			canRecord
			canCorrect={false}
			onRecord={async () => recorded}
		/>
	</section>

	<section>
		<h2>A contractor Doula, who is offered nothing</h2>
		<BirthOutcomeSection timeZone="America/New_York"
			kind="birth"
			canRecord={false}
			canCorrect={false}
			onRecord={async () => recorded}
		/>
	</section>
</stack-l>
