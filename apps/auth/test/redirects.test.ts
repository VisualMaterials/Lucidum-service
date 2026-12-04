import { describe, expect, it } from "vitest";
import { isAllowedRedirect, isLoopbackRedirect, loopbackMatches } from "../src/index.ts";

describe("redirect allow-list", () => {
  it.each([
    "https://claude.ai/api/mcp/auth_callback",
    "https://chatgpt.com/connector_platform_oauth_redirect",
    "https://chatgpt.com/connector/oauth/abc_123-XYZ",
    "http://localhost:6274/oauth/callback",
    "http://127.0.0.1:43117/callback",
    "http://[::1]:8080/callback",
  ])("allows %s", (uri) => expect(isAllowedRedirect(uri)).toBe(true));

  it.each([
    "https://claude.ai/api/mcp/auth_callback/extra",
    "https://evil.example/api/mcp/auth_callback",
    "https://chatgpt.com.evil.example/connector_platform_oauth_redirect",
    "https://chatgpt.com/connector/oauth/../../steal",
    "http://claude.ai/api/mcp/auth_callback",
    "http://user@localhost:1/callback",
    "http://localhost.evil.example/callback",
    "javascript:alert(1)",
    "not a url",
  ])("refuses %s", (uri) => expect(isAllowedRedirect(uri)).toBe(false));

  it("allows configured extras exactly", () => {
    expect(isAllowedRedirect("https://tunnel.example/cb", ["https://tunnel.example/cb"])).toBe(true);
    expect(isAllowedRedirect("https://tunnel.example/cb2", ["https://tunnel.example/cb"])).toBe(false);
  });
});

describe("loopback matching (RFC 8252 section 7.3)", () => {
  it("ignores the port only", () => {
    expect(loopbackMatches("http://localhost:3118/callback", "http://localhost/callback")).toBe(true);
    expect(loopbackMatches("http://127.0.0.1:9/callback", "http://127.0.0.1/callback")).toBe(true);
    expect(loopbackMatches("http://localhost:3118/other", "http://localhost/callback")).toBe(false);
    expect(loopbackMatches("http://127.0.0.1:3118/callback", "http://localhost/callback")).toBe(false);
    expect(loopbackMatches("https://localhost:3118/callback", "http://localhost/callback")).toBe(false);
    expect(loopbackMatches("https://claude.ai/callback", "https://claude.ai/callback")).toBe(false);
    expect(isLoopbackRedirect("http://localhost/callback")).toBe(true);
  });
});
