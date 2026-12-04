// Builds each ui:// resource into one self-contained HTML file (script and
// styles inlined), so the resource needs nothing from the network at runtime.
// Also builds the local preview host. Node-only; uses esbuild.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const PKG_DIR = join(dirname(fileURLToPath(import.meta.url)), "..");
export const DIST_DIR = join(PKG_DIR, "dist");

export const RESOURCE_ENTRIES = [
  { file: "product-list.html", entry: "src/apps/product-list.ts", title: "Product results" },
  { file: "product-card.html", entry: "src/apps/product-card.ts", title: "Product details" },
  { file: "basket.html", entry: "src/apps/basket.ts", title: "Basket" },
] as const;

const COMMON = {
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  minify: true,
  legalComments: "none",
  write: false,
  absWorkingDir: PKG_DIR,
} as const;

async function bundle(entry: string): Promise<string> {
  const result = await build({ ...COMMON, entryPoints: [entry] });
  const js = result.outputFiles[0]?.text;
  if (js === undefined) throw new Error(`esbuild produced no output for ${entry}`);
  return js;
}

/** Inline script text must not close its own <script> element. */
function inlineScript(js: string): string {
  return js.replace(/<\/(script)/gi, "<\\/$1");
}

export function resourceHtml(title: string, css: string, js: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>${css}</style>
</head>
<body>
<main id="app" aria-busy="true"><p class="status" role="status">Loading…</p></main>
<script type="module">${inlineScript(js)}</script>
</body>
</html>
`;
}

export async function buildUi(outDir: string = DIST_DIR): Promise<void> {
  await mkdir(join(outDir, "preview"), { recursive: true });
  const css = await readFile(join(PKG_DIR, "src/styles.css"), "utf8");
  for (const r of RESOURCE_ENTRIES) {
    await writeFile(join(outDir, r.file), resourceHtml(r.title, css, await bundle(r.entry)));
  }
  await writeFile(join(outDir, "preview/host.js"), await bundle("src/preview/host.ts"));
  await writeFile(join(outDir, "preview/index.html"), await readFile(join(PKG_DIR, "src/preview/index.html"), "utf8"));
}
