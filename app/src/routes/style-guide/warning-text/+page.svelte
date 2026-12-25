<script lang="ts">
	import WarningText from '#lib/components/atoms/WarningText.svelte';
</script>

<stack-l space="var(--space-6)">
	<h1>Warning text</h1>

	<section>
		<h2>Default</h2>
		<WarningText message="This removes the Doula from the Practice, ending every Engagement the Doula is working on. This cannot be undone." />
	</section>

	<!-- A message long enough to wrap at any width the sweep gives it, so
	     the icon beside it is measured under the most pressure (#1739). -->
	<section>
		<h2>Long message</h2>
		<WarningText message="This erases Maria Esperanza Delacroix-Whitfield's name, email, phone, address, date of birth and answers to your Practice's questions, and deletes the notes on Maria Esperanza Delacroix-Whitfield's Client page. Contracts not yet signed are voided. Maria Esperanza Delacroix-Whitfield's work, signed Contracts, Invoices, Visits, Visit notes and handoff notes stay in your Practice's record. Messages keep their words, even where they name Maria Esperanza Delacroix-Whitfield. This cannot be undone." />
	</section>
</stack-l>
