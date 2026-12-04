/* Fast production build: transpile every src .ts file -> dist/ with esbuild.
 * No type-checking here (that took ~35s on every build). Types are checked by
 * `npm run typecheck` locally and by the Backend Typecheck GitHub workflow.
 * Output layout matches the old `tsc` build (dist/core/server.js etc.). */
const fs = require("fs");
const path = require("path");
const esbuild = require("esbuild");

const root = path.resolve(__dirname, "..");
const srcDir = path.join(root, "src");
const outDir = path.join(root, "dist");
const isTestFile = (p) =>
  /[\/]__tests__[\/]/.test(p) || /\.(test|spec)\.ts$/.test(p);

function collect(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collect(full, out);
    else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".d.ts") && !isTestFile(full)) out.push(full);
  }
  return out;
}

const started = Date.now();
fs.rmSync(outDir, { recursive: true, force: true });
const entryPoints = collect(srcDir);

esbuild
  .build({
    entryPoints,
    outdir: outDir,
    outbase: srcDir,
    platform: "node",
    format: "cjs",
    target: "node20",
    bundle: false,
    sourcemap: false,
    logLevel: "warning",
  })
  .then(() => {
    console.log(`Built ${entryPoints.length} files -> dist/ in ${((Date.now() - started) / 1000).toFixed(1)}s`);
  })
  .catch(() => process.exit(1));
