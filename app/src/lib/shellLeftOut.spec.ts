import { describe, expect, it } from 'vitest';
import { filesLeftOut } from '../../shellLeftOut.js';

const sources: Record<string, string> = {
	'out/nodes/0.js': 'import("../src/routes/+layout.svelte")',
	'out/nodes/1.js': 'import("../src/routes/practices/style-guide-notes/+page.svelte")',
	'out/nodes/2.js': 'import("../src/routes/style-guide/button/+page.svelte")',
	'out/nodes/3.js': 'import("../src/routes/demo/playwright/+page.svelte")'
};

describe('filesLeftOut', () => {
	it('names the files only a team screen loads, and none that a screen of the app can reach', () => {
		const manifest = {
			'app.js': { file: 'app.js', isEntry: true, dynamicImports: Object.keys(sources) },
			'out/nodes/0.js': { file: '0.js', isEntry: true, css: ['0.css'], imports: ['button'] },
			'out/nodes/1.js': { file: '1.js', isEntry: true, dynamicImports: ['late'] },
			'out/nodes/2.js': { file: '2.js', isEntry: true, css: ['2.css'], imports: ['button', 'sample', 'gone'] },
			'out/nodes/3.js': { file: '3.js', isEntry: true, imports: ['late'] },
			button: { file: 'button.js', imports: ['app.js'] },
			sample: { file: 'sample.js', assets: ['sample.png'], imports: ['out/nodes/2.js'] },
			late: { file: 'late.js' }
		};

		const files = filesLeftOut(manifest, (route) => sources[route]!);

		expect(new Set(files)).toEqual(new Set(['2.css', '2.js', '3.js', 'sample.js', 'sample.png']));
	});
});
