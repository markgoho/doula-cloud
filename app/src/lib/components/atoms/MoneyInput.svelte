<!--
	A dollar amount to the cent (#1411). GOV.UK's Text input for money: a text
	box, not `type="number"`, whose arrows and scroll wheel change a figure by
	accident, with the decimal keyboard and the "$" before it.

	The value stays the string that was typed. `dollarsToCents` (`#lib/money.js`)
	reads it, and takes the "$" and the commas a person pastes, which a number
	box refuses. The "$" here is hidden from a screen reader, so the label, or
	`ariaLabel`, says the amount is in dollars.
-->
<script lang="ts">
	import TextInput from './TextInput.svelte';
	import type { Properties as TextInputProperties } from './TextInput.types.js';

	type Properties = Omit<TextInputProperties, 'type' | 'inputmode' | 'step' | 'prefix' | 'suffix' | 'pill'>;

	let { width = 10, ...field }: Properties = $props();
</script>

<TextInput {...field} {width} prefix="$" inputmode="decimal" autocomplete="off" />
