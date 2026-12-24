<script lang="ts">
	import SettingHelp from '#lib/components/molecules/SettingHelp.svelte';
	import Heading from '#lib/components/atoms/Heading.svelte';
	import Text from '#lib/components/atoms/Text.svelte';
</script>

<stack-l space="var(--space-6)">
	<Heading level={2} variant="section" text="Setting help" />
	<Text text="The one help block a settings panel may end with." tone="variant" />

	<SettingHelp
		name="the request link"
		text="This is a page where someone who isn't a Client yet can ask you to get in touch. Put the link on your website or in your Instagram bio. Requests show up on your Overview, and Owners and Admins get an email."
	/>
	<SettingHelp
		name="the request link, with a Help page"
		text="A link to Help follows the words once that page exists."
		href="https://doula.cloud/help/settings#request-link"
	/>
</stack-l>
