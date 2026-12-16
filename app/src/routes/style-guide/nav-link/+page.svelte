<script lang="ts">
	import NavLink from '#lib/components/atoms/NavLink.svelte';
</script>

<stack-l space="var(--space-6)">
	<h1>Nav link</h1>

	<p>
		A place in the Staff shell's own navigation. The place a person is in is a tint behind the row
		and a filled icon, and <code>aria-current="page"</code> says it to a screen reader. Without an
		<code>href</code> it is the one slot that is not a place, the bottom bar's More.
	</p>

	<section>
		<h2>Left nav, resting and current</h2>
		<stack-l space="var(--space-1)" class="column">
			<NavLink href="#overview" label="Overview" icon="house" count={4} />
			<NavLink href="#clients" label="Clients" icon="users" current />
			<NavLink href="#on-call" label="On call" icon="phone-call" />
			<NavLink href="#long" label="Contracts awaiting a signature from the Client" icon="signature" />
		</stack-l>
	</section>

	<section>
		<h2>Phone bar</h2>
		<cluster-l space="var(--space-2)" align="stretch">
			<NavLink href="#overview" label="Overview" icon="house" variant="tab" />
			<NavLink href="#clients" label="Clients" icon="users" variant="tab" current />
			<NavLink label="More" icon="dots-three" variant="tab" />
		</cluster-l>
	</section>

	<section>
		<h2>More drawer</h2>
		<stack-l space="var(--space-1)" class="column">
			<NavLink href="#invoices" label="Invoices" icon="receipt" variant="sheet" />
			<NavLink href="#settings" label="Settings" icon="gear" variant="sheet" current />
		</stack-l>
	</section>
</stack-l>

<style>
	.column {
		max-inline-size: var(--shell-nav-width);
	}
</style>
