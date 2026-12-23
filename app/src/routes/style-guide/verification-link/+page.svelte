<script lang="ts">
	import VerificationLink from '#lib/components/molecules/VerificationLink.svelte';
	import { SERVICE_PROBLEM } from '#lib/formErrors.js';

	const succeeds = async () => '';
	const fails = async () => SERVICE_PROBLEM;
	const neverSettles = () => new Promise<string>(() => {});
</script>

<stack-l space="var(--space-6)">
	<h1>Verification link</h1>

	<section>
		<h2>Default</h2>
		<VerificationLink requestLink={succeeds} />
	</section>

	<section>
		<h2>Sending</h2>
		<VerificationLink requestLink={neverSettles} />
	</section>

	<section>
		<h2>Failed</h2>
		<VerificationLink requestLink={fails} />
	</section>
</stack-l>
