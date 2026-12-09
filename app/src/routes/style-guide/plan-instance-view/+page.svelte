<script lang="ts">
	import PlanInstanceView from '#lib/components/molecules/PlanInstanceView.svelte';
	import type { Field } from '#lib/planTemplate.js';

	/*
	 * The longest realistic value, not a representative one (ADR-0025): a
	 * Practice writes its own plan template, so every label and option here
	 * is a whole question rather than a word, and the free-text answer is
	 * where a Client pastes a link -- the one value a browser will not
	 * break (#521).
	 */
	const fields: Field[] = [
		{
			id: 'labor',
			type: 'section_header',
			label: 'During labor and immediately after the birth',
			order: 1
		},
		{
			id: 'pain',
			type: 'single_select',
			label: 'What pain relief do you want offered, and when?',
			options: ['Epidural, as early as it can be given', 'Nothing unless I ask for it'],
			order: 2
		},
		{
			id: 'people',
			type: 'multi_select',
			label: 'Who do you want in the room with you?',
			options: ['My partner, for the whole labor', 'My Doula from Highland Midwifery'],
			order: 3
		},
		{ id: 'music', type: 'checkbox', label: 'Music playing throughout the labor', order: 4 },
		{
			id: 'notes',
			type: 'long_text',
			label: 'Anything else your Doula and the birth team should know',
			order: 5
		}
	];
</script>

<stack-l space="var(--space-6)">
	<h1>Plan instance view</h1>

	<section>
		<h2>Answered</h2>
		<PlanInstanceView
			{fields}
			headingLevel={3}
			answers={{
				pain: 'Epidural, as early as it can be given',
				people: ['My partner, for the whole labor', 'My Doula from Highland Midwifery'],
				music: true,
				notes:
					'Lights low, and the playlist is at https://portal.highland-midwifery-group.example.org/referrals/2027/persephone?source=intake'
			}}
			masthead={{
				clientName: 'Anne-Marie Ochieng-Whitfield',
				doulas: ['Persephone Abernathy-Castellanos', 'Lena Vasquez'],
				practiceName: 'Highland Midwifery and Doula Group of the Finger Lakes',
				changedOn: '2026-10-27'
			}}
		/>
	</section>

	<section>
		<h2>Unanswered &mdash; every value falls back to an em dash</h2>
		<PlanInstanceView {fields} answers={{}} headingLevel={3} />
	</section>

	<section>
		<h2>On a record &mdash; answers only, taking the column</h2>
		<PlanInstanceView
			{fields}
			headingLevel={3}
			answeredOnly
			width="column"
			answers={{
				pain: 'Epidural, as early as it can be given',
				people: ['My partner, for the whole labor', 'My Doula from Highland Midwifery'],
				notes:
					'Lights low, and the playlist is at https://portal.highland-midwifery-group.example.org/referrals/2027/persephone?source=intake'
			}}
		/>
	</section>

	<section>
		<h2>On a record, folded &mdash; each part a row; opening one closes the other</h2>
		<PlanInstanceView
			headingLevel={3}
			isFolded
			fields={[
				...fields,
				{ id: 'after', type: 'section_header', label: 'After the birth', order: 6 },
				{ id: 'feeding', type: 'short_text', label: 'How do you plan to feed the baby, and who should know?', order: 7 },
				{ id: 'visitors', type: 'long_text', label: 'Visitors', order: 8 }
			]}
			answers={{
				pain: 'Epidural, as early as it can be given',
				people: ['My partner, for the whole labor', 'My Doula from Highland Midwifery'],
				notes:
					'Lights low, and the playlist is at https://portal.highland-midwifery-group.example.org/referrals/2027/persephone?source=intake'
			}}
		/>
	</section>

	<section>
		<h2>Folded, with no section header &mdash; laid open</h2>
		<PlanInstanceView
			headingLevel={3}
			isFolded
			fields={fields.filter((field) => field.type !== 'section_header')}
			answers={{ pain: 'Nothing unless I ask for it' }}
		/>
	</section>
</stack-l>
