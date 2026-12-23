<script lang="ts">
	import RuleSources from '#lib/components/molecules/RuleSources.svelte';
	import { chargeRule, otherZipsRule, regionRule } from '#testing/claimRules.js';
</script>

<stack-l space="var(--space-6)">
	<h1>Rule sources</h1>

	<p>What stands behind an amount: the rule, the page or written answer it came from, and the day it was last checked.</p>

	<RuleSources summary="Rules and sources for line 1" rules={[regionRule, otherZipsRule, chargeRule]} />
</stack-l>
