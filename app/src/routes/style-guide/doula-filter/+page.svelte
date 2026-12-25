<script lang="ts">
	import DoulaFilter from '#lib/components/molecules/DoulaFilter.svelte';
	import { EVERY_DOULA } from '#lib/doulaNarrowing.js';

	const owner = { roles: ['owner', 'doula'], isContractor: false, staffId: 'staff-1', hasOtherDoulas: true, hasMultipleDoulas: true };
	const employed = { ...owner, roles: ['doula'] };
	const doulas = [
		{ value: 'staff-1', label: 'Renata Alvarez' },
		{ value: 'staff-2', label: 'Persephone Featherstonehaugh-Montgomery' }
	];
	const noop = () => {};
	const hrefOf = () => '/style-guide/doula-filter';
	const many = ['Renata Alvarez', 'Priya Raman', 'Bo Ng', 'Joss Adeyemi', 'Lena Vasquez', 'Gwen Abara'].map((label, index) => ({ value: `staff-${index + 1}`, label }));
</script>

<stack-l space="var(--space-6)">
	<h1>Doula filter</h1>

	<section>
		<h2>An Owner or an Admin</h2>
		<DoulaFilter session={owner} {doulas} isRosterLanded narrowing={EVERY_DOULA} label="Which Invoices" {hrefOf} onChoose={noop} />
	</section>

	<section>
		<h2>Narrowed to a Doula with a long name</h2>
		<DoulaFilter session={owner} {doulas} isRosterLanded narrowing={{ isMine: false, doula: 'staff-2' }} label="Which Contracts" {hrefOf} onChoose={noop} />
	</section>

	<section>
		<h2>An employed Doula, narrowed to their own</h2>
		<DoulaFilter session={employed} doulas={[]} isRosterLanded narrowing={{ isMine: true, doula: '' }} label="Which Visits" {hrefOf} onChoose={noop} />
	</section>

	<section>
		<h2>One control in a row of them, with no group of its own</h2>
		<DoulaFilter session={owner} {doulas} isRosterLanded narrowing={EVERY_DOULA} {hrefOf} onChoose={noop} />
	</section>

	<section>
		<h2>Past five, one dropdown</h2>
		<DoulaFilter session={owner} doulas={many} isRosterLanded narrowing={{ isMine: true, doula: 'staff-2' }} label="Which Clients" {hrefOf} onChoose={noop} />
	</section>

	<section>
		<h2>Before the roster lands</h2>
		<DoulaFilter session={owner} doulas={[]} isRosterLanded={false} narrowing={EVERY_DOULA} label="Which Clients" {hrefOf} onChoose={noop} />
	</section>
</stack-l>
