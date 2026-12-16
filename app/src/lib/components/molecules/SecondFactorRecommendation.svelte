<script lang="ts">
	/*
	 * The notice that recommends a second factor to an Owner who has none
	 * (#1533, ADR-0026's amendment for #1492). The Practice overview shows
	 * it after First Value, her first Staff Invitation, and Stripe
	 * connected; the BFF decides when.
	 *
	 * It is one quiet row: a name, one link to enrollment and a close
	 * (ADR-0077: no paragraph in the app). The five acts that need a second
	 * factor each say so on their own screens (`SecondFactorNeeded`). It is no
	 * checklist and reads no use of hers (ADR-0046 P5). She can close it (ADR-0043: a notice she cannot close
	 * is the product chasing her); the close is the caller's, because the
	 * BFF keeps it.
	 *
	 * A region with a heading, GOV.UK's notification banner for important
	 * information: it is on the page when she arrives, so it is no live
	 * region and takes no focus. `SecondFactorNeeded` (#1532) is the same
	 * product name and the same link, on the five acts' own screens.
	 */
	import { resolve } from '$app/paths';
	import Button from '#lib/components/atoms/Button.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Link from '#lib/components/atoms/Link.svelte';
	import Notice from '#lib/components/atoms/Notice.svelte';

	interface Properties {
		/**
		 * The screen she is on. Enrollment sends her back to it.
		 */
		returnTo: string;
		/** Records the close. A rejection keeps the notice on screen and
		 * says the close did not work. */
		onClose: () => Promise<void>;
	}

	let { returnTo, onClose }: Properties = $props();

	const headingId = 'second-factor-recommendation-heading';
	const href = $derived(`${resolve('/(signed-out)/mfa/enroll')}?returnTo=${encodeURIComponent(returnTo)}`);

	let isClosing = $state(false);
	let error = $state('');

	async function handleClose() {
		isClosing = true;
		error = '';
		try {
			await onClose();
		} catch {
			error = 'Could not close this message. Try again.';
		} finally {
			isClosing = false;
		}
	}
</script>

<section aria-labelledby={headingId}><!-- spelling:ignore: aria-labelledby is an ARIA attribute name -->
	<stack-l space="var(--space-2)">
		<Heading level={2} variant="card" id={headingId} text="Add a second step when you sign in" />
		{#if error}
			<Notice variant="error" message={error} />
		{/if}
		<div class="acts">
			<Link {href} label="Set up two-factor authentication" />
			<Button variant="text" label="Close" loading={isClosing} onClick={handleClose} />
		</div>
	</stack-l>
</section>

<style>
	@layer components {
		/* A quiet card (ADR-0077): a tint of the ground and no border, since
		   the recommendation asks nothing of her today. */
		section {
			padding: var(--space-4);
			border-radius: var(--radius-card);
			background-color: var(--color-surface-container);
		}

		.acts {
			display: flex;
			flex-wrap: wrap;
			align-items: center;
			justify-content: space-between;
			gap: var(--space-1) var(--space-3);
		}

		.acts :global(button) {
			inline-size: auto;
			margin-inline-start: auto;
		}
	}
</style>
