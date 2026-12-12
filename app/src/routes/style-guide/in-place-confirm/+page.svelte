<script lang="ts">
	import InPlaceConfirm from '#lib/components/molecules/InPlaceConfirm.svelte';

	const succeeds = async () => {};
</script>

<stack-l space="var(--space-6)">
	<h1>In-place confirm</h1>

	<section>
		<h2>An act that is not undone</h2>
		<p>
			The press swaps the control for this block: what the act does, the Button that names it, and
			Cancel. Nothing is sent until that Button. The caller hands focus back to its opener on Cancel.
		</p>
		<InPlaceConfirm
			heading="Write off INV-0036?"
			consequence="Camille Boyd no longer owes this, and you stop asking for it. The $1,200.00 stays billed: use this when you will not collect it."
			confirmLabel="Write off $1,200.00"
			onConfirm={succeeds}
			onCancel={() => {}}
		/>
	</section>

	<section>
		<h2>A request that asks why</h2>
		<p>A Doula who may ask but not decide: the Button sends a request, so it is not red.</p>
		<InPlaceConfirm
			heading="Ask to void this Contract"
			consequence="Voiding ends this Contract for good. Nothing more can be invoiced under it."
			confirmLabel="Send request"
			reason={{ label: 'Reason', maxLength: 500 }}
			isRequest
			onConfirm={succeeds}
			onCancel={() => {}}
		/>
	</section>

	<section>
		<h2>A refusal</h2>
		<InPlaceConfirm
			heading="Withdraw this Offer?"
			consequence="Anne-Marie Ochieng-Whitfield can no longer accept this work. You can offer it again."
			confirmLabel="Withdraw the Offer"
			error="We could not reach the service. Check your connection and try again."
			onConfirm={succeeds}
			onCancel={() => {}}
		/>
	</section>
</stack-l>
