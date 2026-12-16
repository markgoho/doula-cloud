<!--
@component
The teaser's card: the waitlist form beside the letter (#358). Copy word
for word from #362.

The form is plain HTML that posts to Buttondown, and the visitor goes with
it: nothing intercepts the submit and nothing calls `fetch`, because
Buttondown sometimes answers with a CAPTCHA or a validation error that the
visitor has to see (#362). `type="email"` and `required` are the page's
only refusal; there is no server of ours behind it (ADR-0014).

With no `action` there is no form, because a form with nowhere to post
would take a person's name and lose it. The card then says the list is
not open yet. #366 records the address; `WAITLIST_FORM_ACTION` carries it.
-->
<script lang="ts">
	import Button from '$ui/atoms/Button.svelte';
	import Heading from '$ui/atoms/Heading.svelte';
	import TextInput from '$ui/atoms/TextInput.svelte';
	import LabeledField from '$ui/molecules/LabeledField.svelte';
	import { PRODUCT_NAME } from '#lib/product.js';
	import { UTM_PARAMETERS, utmScriptElement } from '#lib/waitlist.js';

	interface Properties {
		// Buttondown's embed URL, or nothing while #366 is open.
		action?: string;
	}

	let { action }: Properties = $props();

	// Several expressions below are written as one template string, and the
	// same in the attribute. Svelte compiles a bare expression with a `??
	// ''` fallback that no value here can reach, which the coverage gate
	// reads as an untested branch; a template string is already a string.

	// The page ships no script, so nothing here is read back: the atoms are
	// markup the browser posts.
	const noop = () => {};
</script>

<section class="card stack-l" aria-labelledby="waitlist-heading"> <!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
	<Heading level={2} id="waitlist-heading" text="Join the waitlist" />

	{#if action}
		<form class="stack-l" method="post" {action}>
			<LabeledField id="waitlist-first-name" label="First name">
				{#snippet children({ id })}
					<TextInput {id} name="metadata__first_name" autocomplete="given-name" value="" onInput={noop} />
				{/snippet}
			</LabeledField>
			<LabeledField id="waitlist-email" label="Email address">
				{#snippet children({ id })}
					<TextInput
						{id}
						name="email"
						type="email"
						autocomplete="email"
						inputmode="email"
						required
						value=""
						onInput={noop}
					/>
				{/snippet}
			</LabeledField>
			<!-- Off until the script below fills one: Buttondown clears a
			     tag an empty value posts over, so an unfilled input stays
			     out of the submission (#1771). -->
			{#each UTM_PARAMETERS as parameter (parameter)}
				<!-- eslint-disable-next-line svelte/no-restricted-html-elements -- a hidden input carries a campaign value when the form posts; it is not a field and no atom draws one -->
				<input type="hidden" name={`metadata__${parameter}`} value="" disabled />
			{/each}
			<Button label="Add me to the list" type="submit" />
		</form>
		<!-- ADR-0016's first-party script: it copies the address bar's
		     utm_* values into the hidden inputs above, and leaves a blank
		     first name out of the submission (#1898). Inline, after the
		     inputs it fills, because the site ships no bundle. -->
		<!-- eslint-disable-next-line svelte/no-at-html-tags -- a fixed string of our own, not visitor input -->
		{@html utmScriptElement}
		<p class="fine">
			A confirmation email now, a welcome once you confirm, and one when we open. Nothing else, and
			you can leave the list from any of them. <a href="/privacy">Privacy Policy</a>
		</p>
	{:else}
		<p class="closed">
			{`The list isn't open yet. It opens here in the next few days, and ${PRODUCT_NAME} opens in January 2027.`}
		</p>
	{/if}
</section>

<style>
	.card {
		inline-size: 100%;
		max-inline-size: var(--page-measure, var(--measure));
		margin-inline: auto;
		padding: var(--space-6);
		border-radius: var(--radius-card);
		background-color: var(--color-surface-bright);
	}

	.fine,
	.closed {
		color: var(--color-on-surface-variant);
	}

	.fine {
		font-size: var(--text-meta-size);
		line-height: var(--text-meta-leading);
		letter-spacing: var(--text-meta-tracking);
	}

	a:focus-visible {
		outline: var(--focus-ring-width) solid var(--color-primary);
		outline-offset: var(--focus-ring-offset);
	}

	a {
		color: var(--color-primary);
	}
</style>
