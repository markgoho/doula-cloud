<!--
/pay-per-client (#3088): the job page for a doula or an agency owner who
searches for how to pay for practice software without a monthly fee. Copy,
and why each line says what it says: docs/copy/pay-per-client-page.md.

The price is printed from the Terms in force (#1841), never typed, so a
rise changes this page with no edit to it. The waitlist card is the home
page's own: DoulaCloud opens in January 2027, and the one ask until then is
to put a name down.
-->
<script lang="ts">
	import PageSection from '#lib/components/PageSection.svelte';
	import SearchPageFrame from '#lib/components/SearchPageFrame.svelte';
	import WaitlistCard from '#lib/components/WaitlistCard.svelte';
	import { TERMS, creditPriceForCopy, versionInForce } from '#lib/legal.js';
	import { PRODUCT_NAME } from '#lib/product.js';
	import { WAITLIST_FORM_ACTION } from '#lib/waitlist.js';
	import page from './search.js';

	const version = versionInForce(TERMS, new Date());
	const price = creditPriceForCopy(version);
	const twoCredits = creditPriceForCopy(version, 2);
</script>

<SearchPageFrame {page}>
	<stack-l>
		<p>
			{PRODUCT_NAME} is software for running a doula practice. You pay {price} for each client you take
			on, and nothing in a month when you take on none.
		</p>
		<p>It opens in January 2027.</p>
	</stack-l>

	<PageSection heading={`What ${price} buys`}>
		<p>A Credit is {price}. One Credit covers your work with one client for one baby.</p>
		<p>You use a Credit when you start work with a client. Adding a client costs nothing.</p>
		<p>
			That covers the visits before the birth, the birth, and the visits after it. A client who comes
			back for another baby is a new Credit.
		</p>
		<p>Sales tax is added where it applies.</p>
	</PageSection>

	<PageSection heading="There's no subscription">
		<p>
			You buy Credits when you want them, one or more at a time, and you're charged nothing in between.
		</p>
		<p>
			Say you take on two clients in a month once your first three are used. That's two Credits, {twoCredits}.
		</p>
	</PageSection>

	<PageSection heading="Adding a doula adds no charge">
		<p>
			There's one price and no plans. Adding another doula to your practice doesn't add a charge, and
			every feature is included.
		</p>
	</PageSection>

	<PageSection heading="Your first three clients are free">
		<p>
			You don't need a card to set up your practice, and I don't ask for one until you buy a Credit.
		</p>
	</PageSection>

	<PageSection heading="If you change your mind">
		<p>
			I'll refund any Credit you've bought and not used, for three years from the day you bought it. To
			ask, email me. I don't need a reason.
		</p>
		<p>
			I'm Mark. If you email <a href="mailto:hello@doula.cloud">hello@doula.cloud</a>, you're emailing me.
		</p>
		<p>
			Credits don't expire. Only the refund has a three-year limit. Free Credits can't be refunded, and
			neither can a Credit you've used. The whole rule is on <a href="/support">the support page</a>.
		</p>
	</PageSection>

	<section>
		<stack-l>
			<p>Put your name down and I'll write to you when it opens.</p>
			<WaitlistCard action={WAITLIST_FORM_ACTION} />
		</stack-l>
	</section>
</SearchPageFrame>
