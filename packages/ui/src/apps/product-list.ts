/// <reference lib="dom" />
import type { SearchProductsOutput } from "@agent-ready/contracts";
import { parseToolError } from "@agent-ready/contracts/browser";
import { renderStatus, renderToolError } from "../views/common";
import { renderProductList } from "../views/product-list";
import { applyHostContext, createApp, getRoot, mount, routeLinksThroughHost } from "./shared";

const root = getRoot();
const app = createApp("catalog-product-list");

app.ontoolresult = (result) => {
  if (result.isError) {
    mount(root, renderToolError(parseToolError(result)).value);
    return;
  }
  mount(root, renderProductList(result.structuredContent as unknown as SearchProductsOutput).value);
};
app.ontoolcancelled = () => mount(root, renderStatus("Search cancelled.").value);
app.onhostcontextchanged = (ctx) => applyHostContext(ctx);

routeLinksThroughHost(app, root);
await app.connect();
applyHostContext(app.getHostContext());
