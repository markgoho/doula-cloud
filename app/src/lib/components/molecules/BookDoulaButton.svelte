<script lang="ts">
	import Button from '#lib/components/atoms/Button.svelte';

	/*
	 * Books a Doula who said yes, in one press (#4289): the same act in the
	 * Offers section and on the Overview's panel (#4367). The caller draws
	 * `error`, since each has its own row of acts to put it under.
	 */
	interface Properties {
		name: string;
		isPrimary: boolean;
		onBook: () => Promise<void>;
		error?: string;
	}

	let { name, isPrimary, onBook, error = $bindable('') }: Properties = $props();

	let isBooking = $state(false);

	async function book() {
		error = '';
		isBooking = true;
		try {
			await onBook();
		} catch (error_) {
			error = error_ instanceof Error ? error_.message : "We couldn't book this Doula. Try again.";
		} finally {
			isBooking = false;
		}
	}
</script>

<Button
	label="Book {name.split(' ', 1)[0]}"
	ariaLabel="Book {name}"
	variant={isPrimary ? 'primary' : 'secondary'}
	loading={isBooking}
	onClick={book}
/>
