// What the /doula-legislation pages read at build time (#3242): the snapshot
// the site deploy copies in from the `data/legislation` branch. The pages
// never call LegiScan. Without the file, as in a pull request's build, there
// are no bills and the hub says the first check has not run.
import { jurisdictions, snapshotOf, type Snapshot } from '#lib/legislation.js';
import { LEGISLATION_NOTES } from '#lib/legislationNotes.js';

// Read in the server render only: these pages ship no JavaScript, and a
// client build that saw the file would carry all of it, 1.6MB, to every page
// that does (#3273).
export const snapshot = snapshotOf(
	import.meta.env.SSR
		? import.meta.glob<Snapshot>('../../lib/data/legislation.json', { eager: true, import: 'default' })
		: {}
);

export const legislation = jurisdictions(snapshot?.bills ?? [], LEGISLATION_NOTES);
