import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { defined } from '#testing/defined.js';
import { EXPORTED_GROUPS, exportedGroups } from './practiceExportContents.js';

/*
 * #3752's gate: "Download your data" names every kind of record the archive
 * carries. It reads the file each entity in `api/internal/export/entities.go`
 * writes, and fails on one no kind on the page accounts for, and on one the
 * page still names after the export stopped writing it.
 */
const source = readFileSync(
	fileURLToPath(new URL('../../../api/internal/export/entities.go', import.meta.url)),
	'utf8'
);
const written = source
	.matchAll(/^\s*file:\s*"([^"]+)"/gm)
	.map((match) => defined(match[1]))
	.toArray();
const entityCount = source.matchAll(/^\s*(?:query|read):/gm).toArray().length;

const kinds = EXPORTED_GROUPS.flatMap((group) => group.kinds);
const described = kinds.flatMap((kind) => kind.files);

describe('Download your data names every kind of record the export writes (#3752)', () => {
	it('reads the file of every entity', () => {
		expect(entityCount).toBeGreaterThan(0);
		expect(written).toHaveLength(entityCount);
	});

	it('leaves no file of the export out', () => {
		expect(
			written
				.filter((file) => !described.includes(file))
				.map(
					(file) =>
						`${file} is in the export and not in its description -- put it under the kind of record it holds in app/src/lib/practiceExportContents.ts, or name a new kind there`
				)
		).toEqual([]);
	});

	it('names no file the export does not write', () => {
		expect(described.filter((file) => !written.includes(file))).toEqual([]);
	});

	it('names no kind that holds no file', () => {
		expect(kinds.filter((kind) => kind.files.length === 0)).toEqual([]);
	});
});

const names = (isBillingOn: boolean) => exportedGroups(isBillingOn).flatMap((group) => group.kinds.map((kind) => kind.name));

describe('what Medicaid billing adds to the list', () => {
	it('names every kind with it on', () => {
		expect(exportedGroups(true)).toEqual(EXPORTED_GROUPS);
	});

	it('names no Claim, payer, enrollment or certification statement with it off, and keeps the rest', () => {
		expect(names(false).filter((name) => /claim|payer (?:answer|enroll)|enrollment|eligibility|NPI check|Certification Statement/i.test(name))).toEqual([]);
		expect(names(false)).toEqual(expect.arrayContaining(['Superbills', 'NPI numbers and certifications', 'Credits']));
	});
});
