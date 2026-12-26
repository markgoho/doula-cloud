<script lang="ts">
	import DisabledAndFocusDemo from '../DisabledAndFocusDemo.svelte';
	import RadioGroup from '#lib/components/molecules/RadioGroup.svelte';
	import Textarea from '#lib/components/atoms/Textarea.svelte';
	import { WORK_STATE_NAMES } from '#lib/workStates.js';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';

	const modeOptions: { value: 'signup' | 'login'; label: string }[] = [
		{ value: 'signup', label: "I'm new here — create an account with this email address" },
		{ value: 'login', label: 'I already have an account — sign in and add this Practice to it' }
	];

	/* The longest label the Start work form draws (#1596, #1518): a
	   double-barreled name and "(you)", which wraps beside its circle at
	   320px rather than under it. */
	const doulaOptions: { value: string; label: string }[] = [
		{ value: 'you', label: 'Maria-Guadalupe Hernandez-Castellanos (you)' },
		{ value: 'staff-2', label: 'Anneliese Vandenberghe-Okonkwo' },
		{ value: 'none', label: 'No Doula' }
	];

	const clientOptions: { value: 'existing' | 'new'; label: string; description?: string }[] = [
		{ value: 'existing', label: 'Sarah Whitfield', description: 'Added Mar 4, 2026. Due Jun 12, 2026.' },
		{ value: 'new', label: 'No, this is a different person' }
	];

	/* The approval screen's question (#2043): the reason is asked only
	   under Refuse. Opened on Refuse, since the sweep never clicks. */
	let decision = $state<'approve' | 'refuse'>('refuse');
	let reason = $state('');

	/*
	 * Past five answers, they are typed to find (ADR-0089).
	 */
	const roster = [
		'Maria-Guadalupe Hernandez-Castellanos (you)',
		'Anneliese Vandenberghe-Okonkwo',
		'Priya Raman',
		'Lena Vasquez',
		'Gwen Abara',
		'Tasha Bell',
		'Maya Okonkwo',
		'No Doula'
	].map((label) => ({ value: label, label }));
	let found = $state('');
	let workState = $state('');

	let mode = $state<'signup' | 'login'>('signup');
	let unchosenMode = $state<'signup' | 'login' | ''>('');
	let doula = $state('you');
	let method = $state('transfer');
	let client = $state<'existing' | 'new'>('existing');
</script>

{#snippet refusalReason()}
	<LabeledField label="Why are you declining this?" hint="The doula who asked will see this.">
		{#snippet children({ id, describedBy, invalid })}
			<Textarea {id} {describedBy} {invalid} value={reason} onInput={(value) => (reason = value)} />
		{/snippet}
	</LabeledField>
{/snippet}

<stack-l space="var(--space-6)">
	<h1>Radio group</h1>

	<section>
		<h2>Default</h2>
		<RadioGroup legend="Are you creating an account, or adding this Practice to one you already have?" options={modeOptions} value={mode} onChange={(value) => (mode = value)} />
	</section>

	<section>
		<h2>Nothing chosen</h2>
		<RadioGroup legend="Are you creating an account?" options={modeOptions} value={unchosenMode} onChange={(value) => (unchosenMode = value)} />
	</section>

	<section>
		<h2>Typed to find, past five answers</h2>
		<stack-l space="var(--space-field)">
			<RadioGroup legend="Who is the Doula?" findLabel="Find a Doula" options={roster} value={found} onChange={(value) => (found = value)} />
			<RadioGroup
				legend="Which state do you work from?"
				findLabel="Find a state"
				options={WORK_STATE_NAMES.map((name) => ({ value: name, label: name }))}
				value={workState}
				onChange={(value) => (workState = value)}
			/>
		</stack-l>
	</section>

	<section>
		<h2>Long labels</h2>
		<RadioGroup legend="Who is the Doula?" options={doulaOptions} value={doula} onChange={(value) => (doula = value)} />
	</section>

	<section>
		<h2>With a hint per option</h2>
		<RadioGroup legend="Is this the same person?" options={clientOptions} value={client} onChange={(value) => (client = value)} />
	</section>

	<section>
		<h2>With a conditional reveal</h2>
		<RadioGroup
			legend="Do you approve this care?"
			options={[
				{ value: 'approve', label: 'Approve', description: 'Uses 1 Credit. 2 left after this.' },
				{ value: 'refuse', label: 'Decline', conditional: refusalReason }
			]}
			value={decision}
			onChange={(value) => (decision = value)}
		/>
	</section>

	<section>
		<h2>Inline</h2>
		<!-- The Invoices list's filter (#2746): three short answers on one line where there is room, wrapping where there is not. The long labels show where a line breaks. -->
		<RadioGroup name="inline-doula" options={doulaOptions} value={doula} onChange={(value) => (doula = value)} isInline />
	</section>

	<section>
		<h2>Short answers, in a row</h2>
		<RadioGroup
			legend="Method"
			name="short-method"
			options={[
				{ value: 'check', label: 'Check' },
				{ value: 'transfer', label: 'Bank transfer' },
				{ value: 'cash', label: 'Cash' },
				{ value: 'other', label: 'Other' }
			]}
			value={method}
			onChange={(value) => (method = value)}
		/>
	</section>

	<section>
		<h2>Error</h2>
		<RadioGroup legend="Are you creating an account?" options={modeOptions} value="" onChange={() => {}} error="Select whether you are creating an account or signing in" />
	</section>

	<DisabledAndFocusDemo control="radio">
		<RadioGroup legend="Are you creating an account?" options={modeOptions} value="signup" onChange={() => {}} />
	</DisabledAndFocusDemo>
</stack-l>
