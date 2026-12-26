<!--
@component
What DoulaCloud does for a doula who bills New York Medicaid, for a page a
deciding doula reads. It says that billing covers New York alone and is turned
on for one practice at a time, because the `medicaid-billing` Flag is off
until the founder turns it on (docs/flags.md). Change both lines when that
changes. Copy and where each fact was read: docs/copy/medicaid-billing.md.
-->
<script lang="ts">
	import EntrySection from './EntrySection.svelte';
	import { PRODUCT_NAME } from '#lib/product.js';

	interface Properties {
		// What the other tool says about claims, on a comparison page.
		theirs?: string;
	}

	let { theirs }: Properties = $props();
</script>

<EntrySection heading="Medicaid billing for New York doulas, included in the price">
	<p>
		{`New York Medicaid pays a doula up to $1,500 for one pregnancy in New York City, and up to $1,350 in the rest of the state. You have to send claims to get it, and ${PRODUCT_NAME} is built to send them.`}
	</p>
	<p>
		{`Medicaid billing isn't on yet. After ${PRODUCT_NAME} opens, I'll turn it on for one practice at a time. If you want it early, write to me at`}
		<a href="mailto:hello@doula.cloud">hello@doula.cloud</a>. If you bill Medicaid in another state, tell me which
		one, because that's how I'll pick the next.
	</p>
	<p>Once it's on, you can:</p>
	<ul class="prose-list">
		<li>
			<strong>Check that Medicaid covers your client</strong> before you bill, and see which plan it is.
		</li>
		<li>
			<strong>Start the claim from your visits.</strong> The dates and the billing codes are already filled in. If
			the claim goes to the state and not to a health plan, you also see what it should pay.
		</li>
		<li>
			<strong>See what happened to it:</strong> paid, or denied and why. For a claim to the state, you also
			see the last day you can fix it.
		</li>
	</ul>
	<p>
		You don't pay extra for a claim, a coverage check, or sending a denied claim again. Each doula has to be enrolled
		in New York Medicaid and sign a form for the state every year. A practice can bill as a group.
	</p>
	<p><a href="/doula-medicaid-billing">{`How to bill New York Medicaid from ${PRODUCT_NAME}`}</a></p>
	{#if theirs}<p>{theirs}</p>{/if}
</EntrySection>
