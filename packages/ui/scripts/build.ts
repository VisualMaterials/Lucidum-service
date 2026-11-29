import { buildUi, DIST_DIR } from "../src/build.ts";

await buildUi();
console.log(`Built UI resources into ${DIST_DIR}`);
