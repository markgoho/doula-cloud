// The site ships no JavaScript (src/routes/+layout.ts), and this page is
// one that needs a little: the form posts JSON and shows the error summary
// and the message on each field (#3178). Without it the form is a plain
// post the browser validates and the BFF answers with a 303, and every
// part of the page works.
// eslint-disable-next-line unicorn-js/consistent-boolean-name -- `csr` is SvelteKit's mandated export name for this config
export const csr = true;
