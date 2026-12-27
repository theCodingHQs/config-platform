/**
 * Bundles the API into one file for Vercel (dist/vercel-function.mjs). Vercel's Node runtime can't
 * load some of the packages it uses: CommonJS ones that require ES modules, and ES modules not
 * marked as such. In a bundle those are already joined.
 */
import { execFileSync } from 'node:child_process';
import { build } from 'esbuild';

await build({
  entryPoints: ['dist/vercel.js'],
  outfile: 'dist/vercel-function.mjs',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  // Keeps error names and stack traces readable
  keepNames: true,
  external: [
    // Come with compiled binaries, so they're loaded from node_modules
    'argon2',
    '@resvg/resvg-js',
    // Only loaded by live connections, which never start on Vercel
    'node-opcua-client',
    'serialport',
    // Optional extras of pg and ws that aren't installed
    'pg-native',
    'bufferutil',
    'utf-8-validate',
  ],
  // Bundled CommonJS packages still call require() for Node's own modules
  banner: { js: "import { createRequire as bundleRequire } from 'node:module';\nconst require = bundleRequire(import.meta.url);" },
  logLevel: 'error',
});

// Loads the bundle with the same restrictions as Vercel's runtime, so a package that can't be
// loaded there stops the build instead of every request
execFileSync(
  process.execPath,
  ['--no-experimental-detect-module', '--no-experimental-require-module', '--input-type=module', '-e', "await import('./dist/vercel-function.mjs'); process.exit(0);"],
  { stdio: 'inherit', timeout: 60_000 },
);
console.log('dist/vercel-function.mjs is ready and loads.');
