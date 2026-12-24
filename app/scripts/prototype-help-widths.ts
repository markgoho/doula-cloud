// PROTOTYPE (#4304), throwaway: one timeline row and Tonight, for each reader,
// at several window widths, to find a crop that can be read at 320px.
import { chromium } from '@playwright/test';
import { PREVIEW_SERVER_ORIGIN } from '../e2e/ports';
const [from, out] = process.argv.slice(2);
const readers = (await Bun.file(from!).json()) as { name: string; practiceId: string; cookie: string }[];
const preview = Bun.spawn([process.execPath, '--bun', './node_modules/.bin/vite', 'preview', '--strictPort'], { stdio: ['ignore', 'ignore', 'inherit'] });
while (!(await fetch(PREVIEW_SERVER_ORIGIN).then(() => true, () => false))) await Bun.sleep(100);
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
await Promise.all(readers.filter((r) => ['owner', 'employee', 'contractor', 'solo'].includes(r.name)).map(async (reader) => {
	for (const width of [1280, 820, 640, 480]) {
		const context = await browser.newContext({ viewport: { width, height: 1000 }, deviceScaleFactor: 2, reducedMotion: 'reduce', timezoneId: 'America/New_York', locale: 'en-US', serviceWorkers: 'block' });
		await context.clock.setFixedTime(new Date('2027-03-02T15:30:00Z'));
		await context.addCookies([{ name: '__session', value: reader.cookie, url: PREVIEW_SERVER_ORIGIN, httpOnly: true, secure: false, sameSite: 'Lax' }]);
		const page = await context.newPage();
		await page.goto(`${PREVIEW_SERVER_ORIGIN}/practices/${reader.practiceId}/on-call`);
		await page.waitForLoadState('networkidle').catch(() => {});
		await page.waitForTimeout(600);
		await page.screenshot({ path: `${out}/w${width}--${reader.name}.png`, fullPage: true, animations: 'disabled' });
		console.log(reader.name, width, JSON.stringify(await page.evaluate(() => { const b = (e?: Element | null) => { const r = e?.getBoundingClientRect(); return r && [r.x, r.y + scrollY, r.width, r.height].map(Math.round); }; return { h1: b(document.querySelector('h1')), tonight: b(document.querySelector('section.tonight')), card: b(document.querySelector('section.tonight li')), controls: b(document.querySelector('.controls')), axis: b(document.querySelector('.axis-row')), rows: [...document.querySelectorAll('li.row')].slice(0, 3).map(b) }; })));
		await context.close();
	}
}));
await browser.close(); preview.kill(); process.exit(0);
