// PROTOTYPE (#4304), throwaway: shoots the parts of On call and Staff a Help
// page talks about, without the nav, from the stack prototype-help-shots.ts
// left up (HELP_SHOTS_KEEP=1).
//   bun scripts/prototype-help-crops.ts <readers.json> <output directory>
import { chromium } from '@playwright/test';
import { PREVIEW_SERVER_ORIGIN } from '../e2e/ports';
const [from, out] = process.argv.slice(2);
const readers = (await Bun.file(from!).json()) as { name: string; practiceId: string; cookie: string }[];
const preview = Bun.spawn([process.execPath, '--bun', './node_modules/.bin/vite', 'preview', '--strictPort'], { stdio: ['ignore', 'ignore', 'inherit'] });
while (!(await fetch(PREVIEW_SERVER_ORIGIN).then(() => true, () => false))) await Bun.sleep(100);
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
for (const theme of ['light', 'dark'] as const) for (const reader of readers) {
	const context = await browser.newContext({ viewport: { width: 1280, height: 1000 }, deviceScaleFactor: 2, reducedMotion: 'reduce', colorScheme: theme, timezoneId: 'America/New_York', locale: 'en-US', serviceWorkers: 'block' });
	await context.clock.setFixedTime(new Date('2027-03-02T15:30:00Z'));
	await context.addCookies([{ name: '__session', value: reader.cookie, url: PREVIEW_SERVER_ORIGIN, httpOnly: true, secure: false, sameSite: 'Lax' }]);
	const page = await context.newPage();
	const go = async (path: string) => {
		await page.goto(`${PREVIEW_SERVER_ORIGIN}/practices/${reader.practiceId}${path}`);
		await page.waitForLoadState('networkidle').catch(() => {});
		await page.waitForTimeout(600);
	};
	const save = (name: string) => `${out}/${name}--${reader.name}--${theme}.png`;
	for (const [name, path] of [['on-call', '/on-call'], ['doulas', '/on-call?show=doulas'], ['away', '/on-call/cannot-be-reached'], ['rule', '/settings/on-call'], ['staff', '/staff'], ['invite', '/staff/invitations/new']] as const) {
		if (theme === 'dark' && name !== 'on-call') continue;
		await go(path);
		await page.screenshot({ path: save(name), fullPage: name === 'on-call', animations: 'disabled' });
		if (name === 'on-call') {
			const boxes = await page.evaluate(() => {
				const box = (e: Element | null | undefined) => { const r = e?.getBoundingClientRect(); return r && [r.x, r.y + scrollY, r.width, r.height].map(Math.round); };
				return { h1: box(document.querySelector('h1')), tonight: box(document.querySelector('section.tonight')), controls: box(document.querySelector('.controls')), axis: box(document.querySelector('.axis-row')), rows: [...document.querySelectorAll('li.row')].slice(0, 6).map((e) => box(e)) };
			});
			console.log(theme, reader.name, JSON.stringify(boxes));
		}
	}
	await context.close();
}
await browser.close();
preview.kill();
process.exit(0);
