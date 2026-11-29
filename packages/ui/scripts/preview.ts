import { buildUi, DIST_DIR } from "../src/build.ts";
import { startPreviewServer } from "../src/preview-server.ts";

await buildUi();
const { url } = await startPreviewServer(DIST_DIR, Number(process.env.PORT ?? 4173));
console.log(`Preview: ${url}/preview/  (add ?theme=dark, ?product=nf-017, ?currency=USD)`);
