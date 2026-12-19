import { describe, expect, it } from 'vitest';
import { iconManifest } from './manifest.ts';

const generatedModules = import.meta.glob<{ regular: string; fill: string }>('./generated/*.ts', {
	eager: true
});

describe('iconManifest', () => {
	it('is a non-empty list of unique icon names', () => {
		expect(iconManifest.length).toBeGreaterThan(0);
		expect(new Set(iconManifest).size).toBe(iconManifest.length);
	});

	it.each(iconManifest)('has a generated module with regular and fill markup for "%s"', (name) => {
		const generated: Partial<typeof generatedModules> = generatedModules;
		const icon = generated[`./generated/${name}.ts`];
		expect(icon?.regular).toContain('<path');
		expect(icon?.fill).toContain('<path');
	});
});
