<script lang="ts">
	import NotificationsOffer from '#lib/components/organisms/NotificationsOffer.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
</script>

<stack-l space="var(--space-6)">
	<Heading level={2} variant="section" text="Notifications offer" />
	<Text
		text="Shown on an Overview with work on it, under what needs the reader and tonight's on call, where this browser has never been asked. It draws nothing in a browser that has already answered."
		tone="variant"
	/>

	<NotificationsOffer staffId="style-guide" practiceId="style-guide" about="New messages from your Clients and Clients with no Doula" />
</stack-l>
