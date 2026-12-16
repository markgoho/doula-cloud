import { describe, expect, it } from 'vitest';
import { layoutNeedingScript } from './layoutScript.js';

describe('layoutNeedingScript', () => {
	it('names a layout element whose attribute only the script applies', () => {
		const html = '<div><stack-l class="svelte-1" space="var(--space-label)"><p>a</p></stack-l><cluster-l align="center"></cluster-l></div>';
		expect(layoutNeedingScript(html)).toEqual(['<stack-l class="svelte-1" space="var(--space-label)">', '<cluster-l align="center">']);
	});

	it('names an icon element that carries a label', () => {
		expect(layoutNeedingScript('<icon-l label="Close"></icon-l>')).toEqual(['<icon-l label="Close">']);
	});

	it('lets a bare element, a boolean toggle and a class through', () => {
		const html = '<stack-l></stack-l><box-l invert class="space"></box-l><section class="stack-l space align"></section><cluster-l data-x="1">';
		expect(layoutNeedingScript(html)).toEqual([]);
	});

	it('ignores an element that is not a layout primitive', () => {
		expect(layoutNeedingScript('<my-l space="1"></my-l><stack-lx space="1">')).toEqual([]);
	});
});
