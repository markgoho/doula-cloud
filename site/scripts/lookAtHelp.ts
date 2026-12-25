// `bun run --cwd site help:look <output directory> <page>` -- photographs one page of Help as each reader gets it, at 320,
// 1280 and 1920 wide, from what `build:help` built: <page>-<reader>-<width>.png, for a writer or a reviewer to look at.
//
// CHROMIUM_PATH names the browser to use, where it isn't Playwright's own.
import { chromium } from 'playwright';
import { HELP_TEST_BUILD_FOLDER } from '../buildFolder.ts';
import { READERS, SHARED_PAGES } from '../src/lib/help/content/pages.js';

const WIDTHS = [320, 1280, 1920];
const BUILT = Bun.fileURLToPath(new URL(`../${HELP_TEST_BUILD_FOLDER}`, import.meta.url));

const [outputArgument, page] = process.argv.slice(2);
if (outputArgument === undefined || page === undefined) throw new Error('usage: bun run --cwd site help:look <output directory> <page>');
const here = Bun.pathToFileURL(`${process.cwd()}/`);
const output = Bun.fileURLToPath(new URL(outputArgument, here)).replace(/\/$/, '');

const isShared = SHARED_PAGES.some(({ key }) => key === page);
const addresses = isShared ? [{ name: page, path: `/help/${page}` }] : READERS.map(({ key }) => ({ name: `${page.replace('/', '-')}-${key}`, path: `/help/${key}/${page}` }));

const server = Bun.serve({
	port: 0,
	async fetch(request) {
		const { pathname } = new URL(request.url);
		const [asked, built] = [Bun.file(`${BUILT}${pathname}`), Bun.file(`${BUILT}${pathname}.html`)];
		if (await built.exists()) return new Response(built);
		return (await asked.exists()) ? new Response(asked) : new Response('Not built', { status: 404 });
	}
});
const browser = await chromium.launch({ executablePath: process.env['CHROMIUM_PATH'] });
try {
	for (const { name, path } of addresses) {
		for (const width of WIDTHS) {
			const tab = await browser.newPage({ viewport: { width, height: 900 }, deviceScaleFactor: width === 320 ? 2 : 1 });
			// The counter of visits is not on this machine.
			await tab.route((url) => url.host !== server.url.host, (route) => route.abort());
			const response = await tab.goto(new URL(path, server.url).href);
			if (response?.ok() !== true) throw new Error(`${path} isn't built. Run \`bun run --cwd site build:help\` first.`);
			const overflow = await tab.evaluate(async () => {
				for (const image of document.images) image.loading = 'eager';
				await Promise.all([document.fonts.ready, ...[...document.images].map((image) => image.decode())]);
				return document.documentElement.scrollWidth - innerWidth;
			});
			await tab.screenshot({ path: `${output}/${name}-${width}.png`, fullPage: true });
			console.log(`${output}/${name}-${width}.png${overflow > 0 ? `, and the page is ${overflow}px too wide` : ''}`);
			await tab.close();
		}
	}
} finally {
	await browser.close();
	await server.stop(true);
}
