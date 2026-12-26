<!--
@component
The one ask on a page that explains or sells DoulaCloud: a link to signup.
-->
<script lang="ts">
	import { SIGNUP_URL } from '#lib/product.js';
</script>

<a class="start" href={SIGNUP_URL}>Take my first three births free</a>

<style>
	/* Said twice to outrank the link color of the page around it. */
	.start.start {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		align-self: flex-start;
		inline-size: fit-content;
		min-block-size: var(--control-height-lg);
		padding: var(--space-2) clamp(var(--space-4), 8%, var(--space-7));
		border-radius: var(--radius-pill);
		background: var(--color-primary);
		color: var(--color-on-primary);
		font-size: var(--text-subheading-size);
		font-weight: var(--font-weight-semibold);
		line-height: 1.25;
		text-align: center;
		text-decoration: none;
	}

	.start.start:hover {
		background: var(--color-primary-hover);
		color: var(--color-on-primary);
	}
</style>
