// The site ships no JavaScript (src/routes/+layout.ts), and a state page is
// one that needs a little: the calculator. The rate table is plain HTML and
// reads with the script off; the calculator is added on top of it (Rule of
// Least Power, #3086). What the page shows comes from +page.server.ts, so the
// client never loads every state's figures or the bills snapshot (#3273).
// eslint-disable-next-line unicorn-js/consistent-boolean-name -- `csr` is SvelteKit's mandated export name for this config
export const csr = true;
