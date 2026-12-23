<script lang="ts">
	// PROTOTYPE (#3940): OfferSection's own form, with one question added.
	import Button from '#lib/components/atoms/Button.svelte';
	import Textarea from '#lib/components/atoms/Textarea.svelte';
	import FieldRow from '#lib/components/molecules/FieldRow.svelte';
	import FormActions from '#lib/components/molecules/FormActions.svelte';
	import LabeledField from '#lib/components/molecules/LabeledField.svelte';
	import RadioGroup from '#lib/components/molecules/RadioGroup.svelte';
	import StackedForm from '#lib/components/molecules/StackedForm.svelte';
	import SummaryList from '#lib/components/molecules/SummaryList.svelte';
	import Field from '../prototype-shared/Field.svelte';

	export type Way = 'first' | 'meet';
	interface Properties {
		/**
		The answer an open Offer for this work already carries: said, and not asked again.
		*/
		settled?: Way;
		onSend: (name: string, way: Way) => void;
		onCancel: () => void;
	}
	let { settled, onSend, onCancel }: Properties = $props();

	const doulas = ['Lena Vasquez', 'Imani Brooks', 'Priya Raman'];
	let target = $state<'staff' | 'email' | undefined>();
	let doula = $state<string>();
	let email = $state('');
	let fee = $state('1200.00');
	let way = $state<Way>();
	let confirmBy = $state('2027-01-08');
	let initial = $state('H');
	let area = $state('Brighton');
	let due = $state('2027-03-14');
	let terms = $state('Two prenatal Visits, the birth, one Visit after.');
	let wayError = $state<string>();
	let doulaError = $state<string>();
	let targetError = $state<string>();

	function send(event: SubmitEvent) {
		event.preventDefault();
		const name = target === 'email' ? email.trim() : doula;
		const answer = settled ?? way;
		targetError = target ? undefined : 'Select who to offer this work to';
		doulaError = name ? undefined : 'Select a Doula';
		wayError = answer ? undefined : 'Select what happens when a Doula says yes';
		if (name && answer) onSend(name, answer);
	}
</script>

{#snippet confirmByField()}
	<Field label="Confirm by" hint="A yes stands until this day" kind="date" value={confirmBy} onInput={(value) => (confirmBy = value)} />
{/snippet}

<StackedForm onSubmit={send}>
	<RadioGroup
		legend="Offer this work to"
		options={[
			{ value: 'staff', label: 'Someone already at this Practice' },
			{ value: 'email', label: 'Someone new, by email' }
		]}
		value={target}
		onChange={(value) => {
			target = value;
			targetError = undefined;
		}}
		error={targetError}
	/>
	{#if target === 'email'}
		<Field label="Email address" value={email} onInput={(value) => (email = value)} />
	{:else if target === 'staff'}
		<RadioGroup legend="Doula" options={doulas.map((name) => ({ value: name, label: name }))} value={doula} onChange={(value) => (doula = value)} error={doulaError} />
	{/if}
	{#if settled}
		<SummaryList
			rows={[
				{ label: 'When a Doula says yes', value: settled === 'meet' ? 'The family meets first' : 'First yes gets it' },
				...(settled === 'meet' ? [{ label: 'Confirm by', value: 'Jan 8, 2027' }] : [])
			]}
			isBordered
		/>
	{:else}
		<RadioGroup
			legend="When a Doula says yes"
			options={[
				{ value: 'first', label: 'First yes gets it', description: 'The first Doula to accept is booked at once.' },
				{ value: 'meet', label: 'The family meets first', description: 'A yes means available. You confirm one Doula.', conditional: confirmByField }
			]}
			value={way}
			onChange={(value) => {
				way = value;
				wayError = undefined;
			}}
			error={wayError}
		/>
	{/if}
	{#if doula !== 'Priya Raman' || target === 'email'}
		<Field label="Fee (USD)" kind="money" width={10} value={fee} onInput={(value) => (fee = value)} />
	{/if}
	<FieldRow>
		<Field label="Client's first initial" width={2} value={initial} onInput={(value) => (initial = value)} />
		<Field label="General area" width={20} value={area} onInput={(value) => (area = value)} />
		<Field label="Due date" kind="date" value={due} onInput={(value) => (due = value)} />
	</FieldRow>
	<LabeledField label="Terms">
		{#snippet children({ id, describedBy, invalid })}
			<Textarea {id} {describedBy} {invalid} value={terms} onInput={(value) => (terms = value)} />
		{/snippet}
	</LabeledField>
	<FormActions>
		<Button label="Send Offer" type="submit" />
		<Button label="Cancel" variant="secondary" onClick={onCancel} />
	</FormActions>
</StackedForm>
