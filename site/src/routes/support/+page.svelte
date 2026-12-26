<!--
/support (#390, #358): what DoulaCloud sells, who to contact, and the
refund position. Copy, verbatim, and why each sentence is there:
docs/copy/support-page.md.

Stripe reads this page to activate the platform account and re-checks it
for as long as the account is live (#419), so it carries a description of
the service, a support contact and a refund position for good. Indexable,
and with no canonical tag, as the copy document sets it. Reachable with no
password, no cookie and no JavaScript.
-->
<script lang="ts">
	import PageSection from '#lib/components/PageSection.svelte';
	import ReadingPage from '#lib/components/ReadingPage.svelte';
	import { formatPageTitle, PRODUCT_NAME } from '#lib/product.js';

	const title = 'Support and billing';
</script>

<svelte:head>
	<title>{formatPageTitle(title)}</title>
	<meta
		name="description"
		content="What {PRODUCT_NAME} is, what it sells, how refunds work, and how to reach a person."
	/>
</svelte:head>

<ReadingPage {title} updated="2027-01-01">
	<PageSection heading="What {PRODUCT_NAME} is">
		<p>
			{PRODUCT_NAME} is practice-management software for doulas and doula agencies. A practice uses it to
			keep its client records, plan and schedule visits, message its clients, send and sign its
			contracts, and invoice its own clients for its own services.
		</p>
		<p>
			{PRODUCT_NAME} is not a payment service. When a practice invoices a client, the practice is the
			merchant: it holds its own agreement with Stripe, the money is paid into its own account, and it
			is responsible for the care it provides and for what it charges. {PRODUCT_NAME} never receives or
			holds a practice's money.
		</p>
		<p>
			{PRODUCT_NAME} opened in January 2027 and is a beta. Things will change as I hear from doulas, so if
			something doesn't work the way you'd expect, <a href="mailto:hello@doula.cloud">email me</a>.
		</p>
	</PageSection>

	<PageSection heading="Using {PRODUCT_NAME} on your phone">
		<p>
			You won't find {PRODUCT_NAME} in the App Store or Play Store. You add it to your phone's Home
			Screen. <a href="/help/your-account#phone">See the steps</a>.
		</p>
	</PageSection>

	<PageSection heading="What we sell">
		<p>
			Practices buy <strong>Credits</strong>. One Credit covers one birth, with the visits before
			and after it. Care added for the same birth, up to one year
			afterward, doesn't use another Credit. Postpartum care sold on its own uses one.
		</p>
		<p>
			Credits do not expire. There is no subscription and no recurring charge: a practice buys Credits
			when it wants them, and is charged nothing in between.
		</p>
	</PageSection>

	<PageSection heading="Refunds and cancellation">
		<p>
			There is nothing to cancel. {PRODUCT_NAME} bills no recurring fee, so a practice that stops buying
			Credits is charged nothing further, and may close its account at any time.
		</p>
		<p>
			Unspent Credits that a practice has purchased can be refunded within three years of the date they
			were bought, at the price paid for them and together with any sales tax charged on them, to the
			original payment method. Credits given free of charge are not refundable. A Credit already used to
			start an engagement has been spent, and is not refundable.
		</p>
		<p>
			Credits themselves do not expire, and a practice can spend them whenever it likes. It is only the
			right to a cash refund that runs out.
		</p>
		<p>To ask for a refund, email us. We do not need a reason.</p>
	</PageSection>

	<PageSection heading="If you think a charge is wrong">
		<p>
			Email us before disputing the charge with your bank. If we have charged you in error we will
			refund it. We would rather fix it than argue about it.
		</p>
		<p>
			If you dispute a purchase of Credits with your bank or card company, we remove that purchase's
			unspent Credits, and you cannot start a new engagement until the dispute closes. Engagements you
			have already started carry on. If your money is returned to you, those Credits stay removed. If it
			is not, we put them back, at the same price and with the same refund date.
		</p>
	</PageSection>

	<PageSection heading="Contact us">
		<p>
			Email <strong>hello@doula.cloud</strong>, or call <a href="tel:+15856011330">(585) 601-1330</a>. If you
			email, you're emailing me, Mark. Send privacy and data requests there too.
		</p>
	</PageSection>
</ReadingPage>
