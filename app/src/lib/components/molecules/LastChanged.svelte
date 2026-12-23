<script lang="ts">
	/*
	 * Who changed a Practice's setting last, and when, with the way to every
	 * change. For the On-call rule and Urgent calls (#3933).
	 */
	import Link from '#lib/components/atoms/Link.svelte';
	import { formatActivityTimestamp } from '#lib/dates.js';

	interface Properties {
		by: string;
		/**
		An RFC 3339 instant.
		*/
		at: string;
		/**
		The Practice's own zone.
		*/
		timeZone: string;
		/**
		Where every change is listed.
		*/
		href: string;
	}

	let { by, at, timeZone, href }: Properties = $props();
</script>

<p class="last-changed">
	Last changed by {by},
	<time datetime={at}>{formatActivityTimestamp(at, timeZone)}</time>
	<Link {href} label="See every change" />
</p>

<style>
	@layer components {
		.last-changed {
			margin: 0;
			font-family: var(--font-family-base);
			font-size: var(--text-meta-size);
			font-weight: var(--text-meta-weight);
			line-height: var(--text-meta-leading);
			letter-spacing: var(--text-meta-tracking);
			color: var(--color-on-surface-variant);
		}
	}
</style>
