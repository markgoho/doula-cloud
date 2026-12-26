<script lang="ts">
	import InvoiceTimeline from '#lib/components/molecules/InvoiceTimeline.svelte';
	import type { InvoiceStep } from '#lib/invoiceSteps.js';

	const toCome: InvoiceStep[] = [
		{ key: 'sent', day: '2027-11-30', dayWords: 'Nov 30, 2027', label: 'Sent by Anne-Marie Ochieng-Whitfield', icon: 'paper-plane-tilt', state: 'done' },
		{ key: 'now', day: '2027-12-26', dayWords: 'Today', label: 'Remind now', icon: 'plus', state: 'off', isRemindNow: true },
		{ key: 'before', day: '2027-12-27', dayWords: 'Dec 27, 2027', label: 'Reminder', icon: 'envelope-simple', state: 'next', timing: 'before' },
		{ key: 'due', day: '2027-12-30', dayWords: 'Dec 30, 2027', label: 'Due', icon: 'calendar-blank', state: 'next' },
		{ key: 'after', day: '2028-01-02', dayWords: 'Jan 2, 2028', label: 'Email a reminder, if unpaid', icon: 'envelope-simple', state: 'off', timing: 'after' }
	];
	const late: InvoiceStep[] = [
		{ key: 'sent', day: '2027-11-30', dayWords: 'Nov 30, 2027', label: 'Sent', icon: 'paper-plane-tilt', state: 'done' },
		{ key: 'before', day: '2027-12-10', dayWords: 'Dec 10, 2027', label: 'Reminder not delivered', icon: 'envelope-simple', state: 'off' },
		{ key: 'due', day: '2027-12-13', dayWords: 'Dec 13, 2027', label: 'Was due', icon: 'calendar-blank', state: 'late' }
	];
	const paid: InvoiceStep[] = [
		{ key: 'sent', day: '2027-11-30', dayWords: 'Nov 30, 2027', label: 'Sent', icon: 'paper-plane-tilt', state: 'done' },
		{ key: 'paid', day: '2027-12-05', dayWords: 'Dec 5, 2027', label: 'Paid by bank transfer', icon: 'check', state: 'paid' }
	];
	const today = '2027-12-26';
	const saved = async () => true;
</script>

<stack-l space="var(--space-6)">
	<h1>Invoice timeline</h1>
	<section>
		<h2>Reminders to come</h2>
		<InvoiceTimeline label="INV-0011, day by day" steps={toCome} {today} onTurn={saved} onRemindNow={() => {}} />
	</section>
	<section>
		<h2>Late</h2>
		<InvoiceTimeline label="INV-0012, day by day" steps={late} {today} onTurn={saved} onRemindNow={() => {}} />
	</section>
	<section>
		<h2>Paid</h2>
		<InvoiceTimeline label="INV-0013, day by day" steps={paid} {today} onTurn={saved} onRemindNow={() => {}} />
	</section>
</stack-l>
