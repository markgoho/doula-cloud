# DoulaCloud app

The SvelteKit app Staff and Clients sign in to, built static with `@sveltejs/adapter-static` and served by Firebase Hosting in front of the Go BFF in `api/`.

## Developing

```sh
bun install
bun run dev        # the app alone, against a BFF you run yourself
bun run dev:full   # the app with the BFF and its dependencies
```

## Checking

```sh
bun run check
bun run lint
bun run test:unit:coverage
bun run test:e2e
```

The coverage gate, the Podman test infrastructure and the seed scripts are described in `docs/testing.md`. The variables the app and the BFF read are in `docs/environment.md`.
