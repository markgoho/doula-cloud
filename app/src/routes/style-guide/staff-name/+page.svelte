<script lang="ts">
	import StaffName from '#lib/components/molecules/StaffName.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
</script>

<stack-l space="var(--space-6)">
	<Heading level={2} variant="section" text="Staff name" />
	<Text text="A Staff member's circle directly before their own name, and beside no one else's." tone="variant" />
	<div><StaffName staffId="staff-1" name="Rowan Petrosyan" /></div>
	<div><StaffName staffId="staff-2" name="Persephone Featherstonehaugh-Montgomery" /></div>
</stack-l>
