<script lang="ts">
	import { WORK_STATE_NAMES } from '#lib/workStates.js';
	import RadioGroup from './RadioGroup.svelte';

	interface Properties {
		/**
		 * The full state name, e.g. "New York". Bind, then convert with
		 * workStateCode() before sending it to the API, which stores the
		 * USPS two-letter code.
		 */
		value: string;
		/**
		 * Fixed by the route where the error summary has to link to this
		 * control (#467). Left generated everywhere else.
		 */
		id?: string;
		error?: string;
	}

	const uid = $props.id();

	let { value = $bindable(''), id = uid, error }: Properties = $props();
</script>

<!--
	Asked at onboarding on every path a person joins by (#415). The reason
	is stated because we are asking a personal question for a reason that
	is not obvious, and the hint closes off the question it
	invites -- no, we do not want your address.
-->
<RadioGroup
	fieldId={id}
	{error}
	legend="Which state do you work from?"
	hint="For sales tax on your Practice's Credits. We don't need your address."
	findLabel="Find a state"
	options={WORK_STATE_NAMES.map((name) => ({ value: name, label: name }))}
	{value}
	onChange={(chosen) => (value = chosen)}
/>
