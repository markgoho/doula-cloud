<script lang="ts">
	import SetByPractice from '#lib/components/molecules/SetByPractice.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
</script>

<stack-l space="var(--space-6)">
	<Heading level={2} variant="section" text="Set by the Practice" />
	<Text text="Heads a settings page a person can read and cannot change." tone="variant" />

	<SetByPractice practiceName="Riverside Doula Collective" />
	<SetByPractice practiceName="Highland Midwifery and Family Support Group of Western New York" />
	<SetByPractice practiceName="Highlandmidwiferyandfamilysupportgroupofwesternnewyork" />
</stack-l>
