import { hubPage, type Snapshot, type SnapshotMeta } from '#lib/legislation.js';

// Registered only once a snapshot exists, so a build without one lists the
// hub in neither the sitemap nor /resources (#3242). It reads the
// snapshot's date and source as named imports, never the whole file: every
// page that ships JavaScript imports this module through the page index,
// and the bills would be 1.6MB of it (#3273).
const checkedOn = Object.values(
	import.meta.glob<Snapshot['checkedOn']>('../../lib/data/legislation.json', { eager: true, import: 'checkedOn' })
).at(0);
const source = Object.values(
	import.meta.glob<Snapshot['source']>('../../lib/data/legislation.json', { eager: true, import: 'source' })
).at(0);
const meta: SnapshotMeta | undefined =
	checkedOn === undefined || source === undefined ? undefined : { checkedOn, source };

export default meta === undefined ? undefined : hubPage(meta);
