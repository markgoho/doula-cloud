<script lang="ts">
	import { PORTAL_DOOR_LINE } from '#lib/portalDoor.js';
	import BlockLink from '#lib/components/atoms/BlockLink.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
</script>

<stack-l space="var(--space-6)">
	<Heading level={2} variant="section" text="Block link" />
	<Text
		text="One link whose whole area is the target, with the door's name and one short line under it. The name alone is the link's accessible name; the line is its description. The signed-out landing has two tinted doors, the one this device used last first. A list of doors can mark the one most likely to be right."
		tone="variant"
	/>

	<!--
		The landing's own two doors, as the landing shows them: the one this
		device used last comes first. Their words are fixed product copy and take no
		Practice content, so there is no hostile value to sweep (ADR-0025);
		they sit in the same wrapping grid the landing uses, so the sweep sees
		them side by side and stacked. The primary door below has no consumer
		on the landing now; it stays as the atom's other look.
	-->
	<stack-l space="var(--space-4)">
		<grid-l min="var(--door-min)" space="var(--space-4)">
			<BlockLink
				href="/style-guide/block-link"
				label="Staff sign in"
				description="For doulas, practice owners, and office staff."
			/>
			<BlockLink
				href="/style-guide/block-link"
				label="Client sign in"
				description={PORTAL_DOOR_LINE}
			/>
		</grid-l>
		<BlockLink
			href="/style-guide/block-link"
			label="https://portal.highland-midwifery-group.example.org/referrals/2027/persephone?source=intake"
			description="Owner, Admin and Doula"
			variant="row"
		/>
		<BlockLink
			href="/style-guide/block-link"
			label="Hilltop Doulas"
			description="Birth care, due Mar 4, 2027, Ongoing"
			variant="row"
			badge="Last opened"
		/>
		<BlockLink
			href="/style-guide/block-link"
			label="Set up a Practice"
			description="New here? Your first three births are free."
			variant="primary"
		/>
	</stack-l>
</stack-l>
