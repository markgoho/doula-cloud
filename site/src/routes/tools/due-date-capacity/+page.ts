// The site ships no JavaScript (src/routes/+layout.ts), and this page is
// one that needs a little: the planner. The worked example is plain HTML and
// reads with the script off; the planner is added on top of it (Rule of
// Least Power, #3092).
// eslint-disable-next-line unicorn-js/consistent-boolean-name -- `csr` is SvelteKit's mandated export name for this config
export const csr = true;
