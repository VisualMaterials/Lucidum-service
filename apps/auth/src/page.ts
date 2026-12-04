import { createHash } from "node:crypto";

const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);

const STYLE = `
body{margin:0;font:16px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;background:#f4f1ea;color:#1f2a1f}
main{max-width:30rem;margin:2rem auto;padding:0 1rem}
.banner{background:#fff3c4;border:1px solid #c9a227;border-radius:.5rem;padding:.75rem 1rem;margin-bottom:1.25rem}
.card{background:#fff;border:1px solid #d8d2c4;border-radius:.75rem;padding:1.25rem 1.5rem}
h1{font-size:1.35rem;margin:0 0 .5rem}
ul{padding-left:1.25rem;margin:.5rem 0 1rem}
.app{font-weight:600}
.warn{color:#8a3b00}
button{display:block;width:100%;font:inherit;padding:.7rem 1rem;margin:.5rem 0;border-radius:.5rem;border:1px solid #2f4a2f;cursor:pointer}
.primary{background:#2f4a2f;color:#fff}
.secondary{background:#fff;color:#2f4a2f}
small{color:#5a625a}
@media (prefers-color-scheme:dark){body{background:#141a14;color:#e8ece6}.card{background:#1d251d;border-color:#334033}
.banner{background:#3a3210;border-color:#8f7a1c;color:#fff3c4}.secondary{background:#1d251d;color:#cfe3cf}.warn{color:#ffb27a}small{color:#a9b3a9}}
`;

/** Hash for the page's single inline style, so its CSP needs no 'unsafe-inline'. */
const STYLE_HASH = `'sha256-${createHash("sha256").update(STYLE).digest("base64")}'`;

/** Headers for the sign-in pages: no scripts, nothing framed, nothing cached. */
export const PAGE_HEADERS: Readonly<Record<string, string>> = {
  "content-type": "text/html; charset=utf-8",
  "cache-control": "no-store",
  "content-security-policy": `default-src 'none'; style-src ${STYLE_HASH}; base-uri 'none'; frame-ancestors 'none'`,
  "x-frame-options": "DENY",
};

export interface SignInPageInput {
  uid: string;
  /** Who is asking, as shown to the shopper. */
  app: { label: string; verified: boolean };
  /** Host the code goes back to. */
  redirectHost: string;
  loopbackOnly: boolean;
  accounts: { id: string; display_name: string }[];
}

const shell = (title: string, body: string) => `<!doctype html>
<html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(title)}</title><style>${STYLE}</style></head>
<body><main>
<p class="banner" role="note"><strong>Fictional demo.</strong> Northfield Outdoor is not a real shop. These are made-up
accounts with no passwords and no real personal data. Nothing you do here is stored or sent.</p>
${body}
</main></body></html>`;

export function signInPage(p: SignInPageInput): string {
  const action = `/oauth/interaction/${encodeURIComponent(p.uid)}`;
  const buttons = p.accounts
    .map(
      (a) =>
        `<button class="primary" type="submit" name="account" value="${esc(a.id)}">Sign in as ${esc(a.display_name)}</button>`,
    )
    .join("\n");
  const who = p.app.verified
    ? `<span class="app">${esc(p.app.label)}</span>`
    : `<span class="app">${esc(p.app.label)}</span> <small>(name given by the app, not checked)</small>`;
  return shell(
    "Sign in to the Northfield demo",
    `<div class="card">
<h1>Sign in to the Northfield demo</h1>
<p>${who} wants to use your demo account. It will be able to:</p>
<ul><li>see your demo orders and saved sizes</li><li>ask for a simulated exchange</li></ul>
<p><small>After you sign in you go back to <strong>${esc(p.redirectHost)}</strong>.</small></p>
${p.loopbackOnly ? `<p class="warn"><small>This app runs on your own computer. Only continue if you started it.</small></p>` : ""}
<form method="post" action="${action}/login">
${buttons}
</form>
<form method="post" action="${action}/abort">
<button class="secondary" type="submit">Cancel</button>
</form>
</div>`,
  );
}

export function messagePage(title: string, message: string): string {
  return shell(title, `<div class="card"><h1>${esc(title)}</h1><p>${esc(message)}</p></div>`);
}
