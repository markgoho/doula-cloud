// PROTOTYPE (#4303), throwaway: says which images differ between two passes, by
// how many pixels and where, and which lines of the page's text differ.
//   bun scripts/prototype-help-compare.ts <pass directory> <pass directory>
const [left, right] = process.argv.slice(2) as [string, string];
interface Shot { file: string; hash: string; text: string; size: string }
const read = async (directory: string) => ((await Bun.file(`${directory}/manifest.json`).json()) as { shots: Shot[] }).shots;
const decode = async (path: string) => new Uint8Array(await new Response(Bun.spawn(['ffmpeg', '-v', 'error', '-i', path, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { stdout: 'pipe' }).stdout).arrayBuffer());
const before = await read(left);
const after = new Map((await read(right)).map((shot) => [shot.file, shot]));
const changed = before.filter((shot) => after.get(shot.file)?.hash !== shot.hash);
console.log(`${before.length} images, ${before.length - changed.length} identical, ${changed.length} differ`);
const reports: string[] = [];
await Promise.all(Array.from({ length: 6 }, async () => {
	for (let shot = changed.pop(); shot; shot = changed.pop()) {
		const other = after.get(shot.file);
		if (!other) { reports.push(`${shot.file}: missing on the right`); continue; }
		const [a, b] = await Promise.all([decode(`${left}/${shot.file}`), decode(`${right}/${shot.file}`)]);
		const width = shot.size === 'phone' ? 750 : 2560;
		let count = 0; let top = Infinity; let bottom = 0; let first = Infinity; let last = 0;
		for (let index = 0; index < a.length; index += 3) {
			if (a[index] === b[index] && a[index + 1] === b[index + 1] && a[index + 2] === b[index + 2]) continue;
			const x = (index / 3) % width; const y = Math.floor(index / 3 / width);
			count++; top = Math.min(top, y); bottom = Math.max(bottom, y); first = Math.min(first, x); last = Math.max(last, x);
		}
		const lines = new Set(other.text.split('\n')); const mine = new Set(shot.text.split('\n'));
		const gone = [...mine].filter((line) => !lines.has(line)).slice(0, 4); const came = [...lines].filter((line) => !mine.has(line)).slice(0, 4);
		reports.push(`${shot.file}: ${count} px, x ${first / 2}-${last / 2}, y ${top / 2}-${bottom / 2}${shot.text === other.text ? ' (same text)' : ` | - ${gone.join(' / ')} | + ${came.join(' / ')}`}`);
	}
}));
console.log(reports.toSorted((a, b) => a.localeCompare(b)).join('\n'));
