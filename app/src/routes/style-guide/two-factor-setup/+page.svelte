<script lang="ts">
	/*
	 * `TwoFactorSetup` talks to Identity Platform on the first press, so this
	 * page shows the step it opens on: as a page draws it, with Cancel a link,
	 * and as a drawer draws it, with Cancel a Button.
	 */
	import TwoFactorSetup from '#lib/components/organisms/TwoFactorSetup.svelte';
	import { FormSubmission } from '#lib/formSubmission.svelte.js';

	const onPage = new FormSubmission();
	const inDrawer = new FormSubmission();

	const readSession = () => new Promise<never>(() => {});
	function noop() {}
</script>

<stack-l space="var(--space-6)">
	<h1>Two-factor setup</h1>

	<section>
		<h2>On a page</h2>
		<TwoFactorSetup {readSession} submission={onPage} cancelHref="#cancel" onEnrolled={noop} />
	</section>

	<section>
		<h2>In a drawer</h2>
		<TwoFactorSetup {readSession} submission={inDrawer} headingLevel={3} onCancel={noop} onEnrolled={noop} />
	</section>
</stack-l>
