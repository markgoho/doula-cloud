// The site ships no JavaScript (src/routes/+layout.ts), and this page is
// the one that needs a little: the calculator. The rate table is plain
// HTML and reads with the script off; the calculator is added on top of
// it (Rule of Least Power, #3086).
// eslint-disable-next-line unicorn/consistent-boolean-name -- `csr` is SvelteKit's mandated export name for this config
export const csr = true;
