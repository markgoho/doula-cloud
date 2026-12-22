<!--
@component
The one ask on a reading page: a link to the app's signup.
-->
<script lang="ts">
	import { SIGNUP_URL } from '#lib/product.js';
</script>

<p><a href={SIGNUP_URL}>Start</a></p>

<style>
	/* Outranks the reading page's link color. */
	p > a:any-link {
		display: inline-flex;
		align-items: center;
		min-block-size: var(--control-height-lg);
		padding-inline: var(--space-7);
		border-radius: var(--radius-pill);
		background: var(--color-primary);
		color: var(--color-on-primary);
		font-size: var(--text-subheading-size);
		font-weight: var(--font-weight-semibold);
		text-decoration: none;
	}

	p > a:hover {
		background: var(--color-primary-hover);
		color: var(--color-on-primary);
	}

	a:focus-visible {
		outline: var(--focus-ring-width) solid var(--color-primary);
		outline-offset: var(--focus-ring-offset);
	}
</style>
