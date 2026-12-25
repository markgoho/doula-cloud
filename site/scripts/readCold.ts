// `bun run --cwd site read:cold <base address> <page>` -- has the invented doulas in docs/readers read one page of the site
// knowing nothing but who they are and what is on it, and prints what they say. docs/readers/README.md says what that is worth.
//
// CHROMIUM_PATH names the browser to use, where it isn't Playwright's own.
import { chromium } from 'playwright';

interface Part {
	type: 'text' | 'image_url';
	text?: string;
	image_url?: { url: string };
}
interface Message {
	role: 'system' | 'user' | 'assistant';
	content: string | Part[];
}
interface Completion {
	choices: { message: { content: string } }[];
}
interface Reader {
	name: string;
	stage: string;
	description: string;
	moment: string;
	landsOn: string[];
}

const [base, page] = process.argv.slice(2);
const key = process.env['OPENROUTER_API_KEY'];
if (base === undefined || page === undefined || key === undefined) {
	throw new Error('usage: OPENROUTER_API_KEY=... bun run --cwd site read:cold <base address> <page>');
}

const MODEL = 'anthropic/claude-opus-5.6';
const PEOPLE = ['birth', 'postpartum', 'agency', 'medicaid'];
const NEXT = 'Last line, exactly: NEXT: waitlist | link <path> | ask | leave';
const FIRST_LOOK =
	'You tapped a link and this is on your phone. You have looked at it for five seconds. In 60 words or fewer: what do you think this is, is it for you, and do you scroll or leave?';
const WHOLE_PAGE = `Go down it as you would. Answer in your own voice, short:
1. Where did you slow down, and what did you think there?
2. Where did you skip, or stop believing it, or not follow it?
3. What did you still want to know at the end?
4. What do you do next? Pick one: join the waitlist or start, tap one link (which), ask the maker something (what), or leave (why).

${NEXT}`;
const AFTER_THE_TAP = `Did it answer what you came for? What do you do now? 100 words or fewer. ${NEXT}`;

const folder = new URL('../../docs/readers/', import.meta.url);
const rules = await Bun.file(new URL('how-to-read.txt', folder)).text();

async function stagesOf(person: string): Promise<Reader[]> {
	const file = await Bun.file(new URL(`${person}.md`, folder)).text();
	const [description = '', stages = ''] = file.split('## At each stage', 2);
	const name = /^# ([^:]+)/.exec(description)?.[1] ?? person;
	return stages.matchAll(/^- \*\*(.+?)\.\*\* (.+?) Lands on: (.+)$/gm).map(([, stage = '', moment = '', pages = '']) => ({
		name,
		stage,
		description,
		moment,
		landsOn: pages.split(' ')
	})).toArray();
}

async function answer(messages: Message[]): Promise<string> {
	const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${key}` },
		body: JSON.stringify({ model: MODEL, messages, max_tokens: 3000 })
	});
	if (!response.ok) throw new Error(`OpenRouter said ${response.status}: ${await response.text()}`);
	const { choices } = (await response.json()) as Completion;
	const said = choices[0]?.message.content;
	if (said === undefined) throw new Error('OpenRouter sent no answer.');
	return said;
}

const byPerson = await Promise.all(PEOPLE.map((person) => stagesOf(person)));
const everyone = byPerson.flat();
const landing = everyone.filter(({ landsOn }) => landsOn.includes(page));
const readers = landing.length > 0 ? landing : everyone.filter(({ stage }) => stage === 'Weighs DoulaCloud');

const browser = await chromium.launch({ executablePath: process.env['CHROMIUM_PATH'] });

async function open(path: string): Promise<{ text: string; picture: string }> {
	const tab = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
	const response = await tab.goto(new URL(path, base).href, { waitUntil: 'networkidle' });
	if (response?.ok() !== true) throw new Error(`${path} did not open.`);
	const text = await tab.evaluate(() => {
		const links = [...document.querySelectorAll('header a, main a')].map((link) => `${link.textContent.trim()} -> ${link.getAttribute('href') ?? ''}`);
		// innerText and not textContent: what a person can see, with its line breaks and without the scripts.
		// oxlint-disable-next-line unicorn/prefer-dom-node-text-content -- the reader gets what is on the screen
		return `${document.title}\n\n${document.body.innerText}\n\nWhere each link goes:\n${links.join('\n')}`;
	});
	const shot = await tab.screenshot();
	const picture = shot.toString('base64');
	await tab.close();
	return { text: `<page>\n${text}\n</page>`, picture };
}

async function read({ name, stage, description, moment }: Reader, first: { text: string; picture: string }): Promise<string> {
	const messages: Message[] = [{ role: 'system', content: `${rules}\n\nWHO YOU ARE\n${description}\nRIGHT NOW\n${moment}` }];
	const said: string[] = [];
	async function ask(content: Message['content']): Promise<string> {
		messages.push({ role: 'user', content });
		const reply = await answer(messages);
		messages.push({ role: 'assistant', content: reply });
		said.push(reply);
		return reply;
	}
	await ask([
		{ type: 'text', text: FIRST_LOOK },
		{ type: 'image_url', image_url: { url: `data:image/png;base64,${first.picture}` } }
	]);
	const whole = await ask(`Whether or not you would have stayed, here is the whole page.\n\n${first.text}\n\n${WHOLE_PAGE}`);
	const tapped = /NEXT: *link +(\/\S*)/.exec(whole)?.[1];
	if (tapped !== undefined) {
		const second = await open(tapped);
		await ask(`You tapped it. Here it is.\n\n${second.text}\n\n${AFTER_THE_TAP}`);
	}
	return `# ${name}: ${stage.toLowerCase()}\n\n${said.join('\n\n---\n\n')}\n`;
}

try {
	const first = await open(page);
	const reads = await Promise.all(readers.map((reader) => read(reader, first)));
	console.log(reads.join('\n'));
} finally {
	await browser.close();
}
