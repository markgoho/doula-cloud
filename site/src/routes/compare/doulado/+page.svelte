<!--
/compare/doulado (#3085): a doula who searches for how DoulaCloud and
Doulado differ. Copy, and why each line says what it says:
docs/copy/compare-doulado.md.
-->
<script lang="ts">
	import Comparison from '../Comparison.svelte';
	import { comparison } from './comparison.js';
	import page from './search.js';
</script>

<Comparison {page} {comparison} />
