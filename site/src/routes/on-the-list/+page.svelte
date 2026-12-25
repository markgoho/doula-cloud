<!--
/on-the-list (#1799): Buttondown's "After confirming" redirect, the page a
person lands on after she clicks "Confirm my email". Confirming sends the
Welcome email at once (#361), so the page says it is on its way. The
Promotions line is the one the founder approved for the Welcome email
itself.

Unlisted: noindex, and left out of sitemap.xml.

The redirect set in Buttondown is https://doula.cloud/on-the-list#_
(#1897), for the reason /check-your-inbox gives: Buttondown can append
"?email_address=<address>", and behind the "#" it never reaches Firebase
Hosting.
-->
<script lang="ts">
	import SignedNote from '#lib/components/SignedNote.svelte';
	import { PRODUCT_NAME, formatPageTitle, SITE_ORIGIN } from '#lib/product.js';

	const title = "You're on the list";
</script>

<svelte:head>
	<title>{formatPageTitle(title)}</title>
	<meta name="robots" content="noindex, nofollow" />
	<link rel="canonical" href="{SITE_ORIGIN}/on-the-list" />
</svelte:head>

<SignedNote {title}>
	<p>
		Thanks for confirming. A welcome email from me is on its way.
	</p>
	<p>If it lands in your Promotions tab, drag it to Primary so you see the next one.</p>
	<p>
		One question, if you have a minute: what was going on when you went looking for something like {PRODUCT_NAME}? Tell
		me at <a href="mailto:hello@doula.cloud?subject=What%20brought%20me%20here">hello@doula.cloud</a>. I read every one.
		Please leave out your clients' names.
	</p>
</SignedNote>
