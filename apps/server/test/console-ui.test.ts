import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { consoleUi } from "../src/console-ui.ts";

describe("console UI files", () => {
  const ui = consoleUi();
  const server = createServer((req, res) => {
    if (!ui(req, res)) {
      res.writeHead(404);
      res.end();
    }
  });
  let base = "";
  beforeAll(async () => {
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((r) => server.close(() => r())));

  it("serves the page with a strict CSP", async () => {
    const res = await fetch(`${base}/console/`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(res.headers.get("content-security-policy")).toContain("script-src 'self'");
    expect(await res.text()).toContain("<html");
  });

  it("serves the script and stylesheet with the right types", async () => {
    expect((await fetch(`${base}/console/console.js`)).headers.get("content-type")).toContain("javascript");
    expect((await fetch(`${base}/console/console.css`)).headers.get("content-type")).toContain("text/css");
  });

  it("redirects the root to /console/ and refuses other paths", async () => {
    const res = await fetch(`${base}/`, { redirect: "manual" });
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/console/");
    expect((await fetch(`${base}/console/../package.json`)).status).toBe(404);
    expect((await fetch(`${base}/console/secret.txt`)).status).toBe(404);
  });

  it("uses no inline script or style in the page", async () => {
    const html = await (await fetch(`${base}/console/`)).text();
    expect(html).not.toMatch(/<script>(?!<\/script>)/);
    expect(html).not.toMatch(/style="/);
  });
});
