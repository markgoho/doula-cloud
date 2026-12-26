<script lang="ts">
	import { timezoneOptions } from '#lib/timezones.js';
	import RadioGroup from './RadioGroup.svelte';

	interface Properties {
		/**
		 * The IANA zone name, e.g. "America/New_York" -- the value the API
		 * stores, not a label. Bind it and send it as-is.
		 */
		value: string;
		/**
		 * Fixed by the route where the error summary has to link to this
		 * control (#467). Left generated everywhere else.
		 */
		id?: string;
		error?: string;
		/**
		 * The sentence beneath the label. Both screens that ask this
		 * question ask it for the same reason, but only one of them is
		 * changing an answer that already governs recorded work, so the
		 * consequence sentence belongs to the caller rather than here.
		 */
		hint: string;
		isLabelHidden?: boolean;
	}

	const uid = $props.id();

	let { value = $bindable(''), id = uid, error, hint, isLabelHidden = false }: Properties = $props();

	/* The seven US zones, plus whatever this Practice already holds when
	   that is not one of them -- see timezoneOptions. Derived, not
	   computed once, because the stored zone arrives after the first
	   render on the settings screen. */
	const options = $derived(timezoneOptions(value));
</script>

<!--
	The full IANA list is deliberately not what a person is handed: a doula
	knows her own clock is on Eastern time, not that it is America/New_York.
	The API, which checks the real database, decides whether a zone is a zone.
-->
<RadioGroup
	fieldId={id}
	{error}
	legend="What timezone does this Practice work in?"
	{hint}
	isLegendHidden={isLabelHidden}
	findLabel="Find a timezone"
	{options}
	{value}
	onChange={(chosen) => (value = chosen)}
/>
