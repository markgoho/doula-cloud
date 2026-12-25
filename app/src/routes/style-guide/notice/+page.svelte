<script lang="ts">
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';
</script>

<stack-l space="var(--space-6)">
	<h1>Notice</h1>

	<section>
		<h2>Variants</h2>
		<stack-l space="var(--space-4)">
			<!--
				The longest realistic value, not a representative one (ADR-0025):
				these are the longest messages the app actually passes -- the
				Stripe screens explain a whole recovery in one Notice.
			-->
			<Notice
				variant="error"
				message="The page published for this Practice is not loading, so Stripe would find nothing at its web address. Publish the website again."
			/>
			<Notice variant="status" message="Stripe onboarding finished. Status updates once Stripe confirms the account is active." />
			<Notice
				variant="info"
				message="Stripe will not process Client payments until it can see this Practice online. The website question needs an answer before Stripe can be connected."
			/>
			<Notice variant="warning" message="Billing details needed" />
		</stack-l>
	</section>

	<section>
		<h2>With what it needs under it</h2>
		<!-- The Claims panel's notice when billing details are missing: every name the BFF can list. -->
		<Notice variant="warning" message="Billing details needed">
			<ul>
				<li>Billing name</li>
				<li>NPI</li>
				<li>EIN</li>
				<li>Billing address</li>
				<li>Nine-digit ZIP code</li>
				<li>Phone number</li>
			</ul>
			<Link href="#billing-details" label="Open Billing details" />
		</Notice>
	</section>

	<section>
		<h2>With the one thing to do about it</h2>
		<Notice
			variant="info"
			message="You need two-factor authentication yourself before you can require it for every Staff member."
			link={{ href: '#two-factor', label: 'Set up two-factor authentication' }}
		/>
	</section>

	<section>
		<h2>Focused when it appears</h2>
		<!--
			For the result of a control that is gone once it has been
			pressed: the Notice takes focus, so it shows its focus ring here
			on load. It is not in the tab order.
		-->
		<Notice variant="status" message="You're one of Casey's Doulas." isFocusedOnAppear />
	</section>
</stack-l>
