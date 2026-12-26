<script lang="ts">
	import SendInvoiceForm from '#lib/components/organisms/SendInvoiceForm.svelte';

	const facts = {
		who: 'Persephone Vandermeulen-Achterberg',
		timeZone: 'America/New_York',
		termsDays: 30,
		leftCents: 425_000,
		billingMode: 'stripe' as const,
		clientsCanPay: true,
		isOwner: true,
		isOwnerOrAdmin: true,
		paymentsSettingsHref: 'https://example.test/practices/practice-1/settings/payments',
		lastReminders: ['before' as const],
		isEmailed: true
	};
</script>

<stack-l space="var(--space-6)">
	<h1>Send Invoice form</h1>
	<SendInvoiceForm {facts} verb="Send" emailLine="Email to Persephone Vandermeulen-Achterberg now" onSend={async () => {}} onCancel={() => {}} />
</stack-l>
