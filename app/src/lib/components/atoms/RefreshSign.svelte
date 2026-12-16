<script lang="ts">
	interface Properties {
		/**
		Whether the page is reading again behind what it drew from what was held (#3603).
		*/
		isRefreshing: boolean;
	}

	let { isRefreshing }: Properties = $props();
</script>

<!--
	A line along the top edge of the panel, the same place on every page.
	Placed absolutely, so it moves nothing. Hidden from assistive technology:
	the page is already drawn, so a refresh has nothing to announce, and a
	refresh that fails says so in a Notice of its own.
-->
<span class="sign" class:refreshing={isRefreshing} aria-hidden="true"></span>

<style>
	@layer components {
		.sign {
			position: absolute;
			z-index: 1;
			inset-block-start: 0;
			inset-inline: var(--panel-radius, 0);
			block-size: var(--refresh-sign-thickness);
			background-color: var(--color-outline);
			border-radius: var(--radius-pill);
			opacity: 0;
			pointer-events: none;
		}

		.refreshing {
			opacity: 1;
			/* motion:ignore -- a reveal held back by `--refresh-delay`, as the
			   Skeleton's bars are by `--loading-delay`: nothing moves and the
			   duration is zero, so it stays under prefers-reduced-motion. */
			animation: refresh-sign-appears 0s var(--refresh-delay) backwards;
		}

		/* motion:ignore -- the sign's held-back reveal above. It changes
		   opacity once and moves nothing. */
		@keyframes refresh-sign-appears {
			from {
				opacity: 0;
			}
		}

		@media (forced-colors: active) {
			.sign {
				background-color: CanvasText;
			}
		}
	}
</style>
