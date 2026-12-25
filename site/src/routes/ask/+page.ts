// The site ships no JavaScript (src/routes/+layout.ts), and this page is one
// that needs it: a question is sent and answered in place. Without it, the
// page says so and gives the address that reaches a person.
// eslint-disable-next-line unicorn-js/consistent-boolean-name -- `csr` is SvelteKit's mandated export name for this config
export const csr = true;
