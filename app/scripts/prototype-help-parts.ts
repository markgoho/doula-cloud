// PROTOTYPE (#4304), throwaway: Staff, "Add time away" and the on-call rule in an
// 820-wide window, for the parts of the page that are not the On call screen.
import { chromium } from '@playwright/test';
import { PREVIEW_SERVER_ORIGIN } from '../e2e/ports';
const [from, out] = process.argv.slice(2);
const readers = (await Bun.file(from!).json()) as { name: string; practiceId: string; cookie: string }[];
const preview = Bun.spawn([process.execPath, '--bun', './node_modules/.bin/vite', 'preview', '--strictPort'], { stdio: ['ignore', 'ignore', 'inherit'] });
while (!(await fetch(PREVIEW_SERVER_ORIGIN).then(() => true, () => false))) await Bun.sleep(100);
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' });
for (const [name, who, path] of [['staff', 'owner', '/staff'], ['staff', 'solo', '/staff'], ['invite', 'owner', '/staff/invite'], ['away', 'employee', '/on-call/cannot-be-reached'], ['rule', 'owner', '/settings/on-call']] as const) {
	const reader = readers.find((each) => each.name === who)!;
	const context = await browser.newContext({ viewport: { width: 820, height: 1000 }, deviceScaleFactor: 2, reducedMotion: 'reduce', timezoneId: 'America/New_York', locale: 'en-US', serviceWorkers: 'block' });
	await context.clock.setFixedTime(new Date('2027-03-02T15:30:00Z'));
	await context.addCookies([{ name: '__session', value: reader.cookie, url: PREVIEW_SERVER_ORIGIN, httpOnly: true, secure: false, sameSite: 'Lax' }]);
	const page = await context.newPage();
	await page.goto(`${PREVIEW_SERVER_ORIGIN}/practices/${reader.practiceId}${path}`);
	await page.waitForLoadState('networkidle').catch(() => {});
	await page.waitForTimeout(600);
	if (name === 'staff' && who === 'owner') console.log(await page.locator('main a').evaluateAll((all) => all.slice(0, 3).map((a) => a.getAttribute('href'))));
	await page.screenshot({ path: `${out}/p820-${name}--${who}.png`, animations: 'disabled' });
	await context.close();
}
await browser.close(); preview.kill(); process.exit(0);
