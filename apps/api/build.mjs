// Bundle workspace TS packages while keeping direct npm deps external (avoids duplicate zod instances).
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';

const here = new URL('.', import.meta.url);
const pkg = JSON.parse(readFileSync(new URL('package.json', here), 'utf8'));

await build({
  entryPoints: [new URL('src/index.ts', here).pathname],
  outfile: new URL('dist/index.js', here).pathname,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  external: Object.entries(pkg.dependencies ?? {})
    .filter(([, range]) => !String(range).startsWith('workspace:'))
    .map(([name]) => name),
  sourcemap: true,
  // Provide CommonJS require for bundled workspace dependencies in ESM output.
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
  logLevel: 'info',
});
