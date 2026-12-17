<script lang="ts">
	import ClientCard from '#lib/components/molecules/ClientCard.svelte';

	const doulas = [
		{ id: 'staff-1', name: 'Yolanda Okonkwo-Fitzgerald', firstName: 'Yolanda', lastName: 'Okonkwo-Fitzgerald' },
		{ id: 'staff-2', name: 'Priya Raman', firstName: 'Priya', lastName: 'Raman' }
	];
</script>

<stack-l space="var(--space-6)">
	<h1>Client card</h1>
	<p>
		One Client on the Clients page: one circle and the name, then a line for each fact, each led by an icon: where care stands, the next Visit, what is owed, what needs doing (orange, or red for late money), and each Doula's full name, after a heart in a hand in the Doula's hue, where the
		Practice has several. The name is the one link and covers the whole card, so the
		card opens the record and nothing inside it is a second control.
	</p>

	<section>
		<h2>A Practice of one Doula: the Client's circle takes the hue</h2>
		<ul class="grid">
			<li>
				<ClientCard
					href="/style-guide/client-card"
					name="Anne-Marie Ochieng-Whitfield"
					line="39 weeks, due Dec 16"
					visit="Tomorrow, 9:00am"
					status={{ label: 'Nobody on call', variant: 'warning', icon: 'phone-x' }}
					clientId="client-1"
				/>
			</li>
			<li>
				<ClientCard href="/style-guide/client-card" name="Wilhelmina Featherstonehaugh-Abernathy-Villiers" line="Birth request" clientId="client-2" />
			</li>
		</ul>
	</section>

	<section>
		<h2>Several Doulas: the hearts in hand carry the hues, the Client's circle is neutral</h2>
		<ul class="grid">
			<li>
				<ClientCard
					href="/style-guide/client-card"
					name="Persephone Adebayo-Lindqvist"
					line="12 days postpartum"
					visit="Dec 22, 10:00am"
					{doulas}
					status={{ label: '$1,000, 62 days overdue', variant: 'error', icon: 'receipt' }}
				/>
			</li>
			<li>
				<ClientCard
					href="/style-guide/client-card"
					name="Millie Boyd"
					line="Birth and Postpartum request"
					owed="$750 owed"
					{doulas}
					status={{ label: 'Request waiting', variant: 'accent', icon: 'tray' }}
				/>
			</li>
		</ul>
	</section>

	<section>
		<h2>Little to say, and a search result</h2>
		<ul class="grid">
			<li>
				<ClientCard href="/style-guide/client-card" name="Wilhelmina Featherstonehaugh-Abernathy-Villiers" status={{ label: 'No Doula yet', variant: 'warning', icon: 'user-plus' }} clientId="client-3" />
			</li>
			<li>
				<ClientCard
					href="/style-guide/client-card"
					name="Nadia Haddad"
					facts={[
						{ label: 'Matched', value: 'name' },
						{ label: 'Client since', value: 'Dec 2026' },
						{ label: 'Care', value: 'Birth, active' },
						{ label: 'Doula', value: 'Maya Okonkwo' }
					]}
					clientId="client-4"
				/>
			</li>
		</ul>
	</section>
</stack-l>

<style>
	/* jscpd:ignore-start -- the Clients page's own grid, shown as it is drawn there */
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, calc(32 * var(--digit-width))), 1fr));
		gap: var(--space-related);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	/* jscpd:ignore-end */
</style>
