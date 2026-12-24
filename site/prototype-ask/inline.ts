// PROTOTYPE (#4427): folds dist/ into one HTML file, with the home page's
// pictures as data URIs.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

const dist = new URL('./dist/', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, dist), 'utf8');
const assets = readdirSync(new URL('assets/', dist));
let js = read(`assets/${assets.find((name) => name.endsWith('.js'))}`);
const css = read(`assets/${assets.find((name) => name.endsWith('.css'))}`);
for (const file of readdirSync(new URL('record/', dist))) {
	const data = readFileSync(new URL(`record/${file}`, dist)).toString('base64');
	js = js.replaceAll(`/record/${file}`, `data:image/${file.split('.').at(-1)};base64,${data}`);
}
const html = read('index.html')
	.replace(/<script type="module"[^>]*><\/script>/, '')
	.replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${css}</style>`)
	.replace('</body>', () => `<script type="module">${js.replaceAll('</script', String.raw`<\/script`)}</script></body>`);
writeFileSync(new URL('ask-prototype.html', dist), html);
console.log(`${(html.length / 1e6).toFixed(2)} MB`);
