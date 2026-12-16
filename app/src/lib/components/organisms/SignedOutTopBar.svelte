<script lang="ts">
	import BrandLockup from '#lib/components/molecules/BrandLockup.svelte';

	/*
	 * The reduced bar every signed-out screen carries (#431): the lockup
	 * alone, on the soft ground with no bar behind it, as the marketing
	 * site's own header is (ADR-0077).
	 *
	 * It takes no props. The Client portal's signed-out screens use it too,
	 * and say `DoulaCloud` rather than the Practice's name: /portal/login
	 * has no session, so the app does not yet know which Practice the person
	 * belongs to. That is accepted, not a defect to design around.
	 */
</script>

<header>
	<BrandLockup />
</header>

<style>
	@layer components {
		header {
			display: flex;
			align-items: center;
			block-size: var(--top-bar-height);
			padding-inline: var(--page-gutter);
			margin-block-start: var(--space-2);
		}
	}
</style>
