// `bun run sync-payer-rates` -- writes the payer rates file (ADR-0074, #3462)
// from the one place it is edited into the two places that read a copy:
//
// - app/src/lib/payerRates.json, which the app bundles so a doula with no
//   signal still sees "visit 8 of 8" (ADR-0059);
// - site/src/lib/payerRates.json, which the Medicaid fees tool joins to its
//   own sentences at build time.
//
// The canonical file is api/internal/payerrates/rates.json, which the BFF
// embeds with go:embed. Edit that file, add a dated row rather than changing
// a rate, and run this. Do not edit either copy by hand:
// app/src/lib/payerRates.spec.ts and site/src/lib/payerRates.spec.ts fail
// the build when a copy differs from the canonical file.

const source = new URL('../../api/internal/payerrates/rates.json', import.meta.url);
const targets = [
	new URL('../src/lib/payerRates.json', import.meta.url),
	new URL('../../site/src/lib/payerRates.json', import.meta.url)
];

const body = await Bun.file(source).text();
JSON.parse(body);
for (const target of targets) await Bun.write(target, body);

console.log(`${body.length} bytes written to ${targets.length} copies`);
