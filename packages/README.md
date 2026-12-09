# packages/

Workspace packages that know nothing of the product: plain types, schemas and pure functions with explicit inputs,
no `process.env` and no route names. The apps in `apps/*` assemble them.

- `protocol`: the types and schemas the API and the web app share (questions, games, scoring, player identity,
  quiz themes). Imported by name (`@hgmk/protocol`), never by its `src` path.
