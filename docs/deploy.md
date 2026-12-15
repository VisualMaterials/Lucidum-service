# Deploy to Fly.io and test in Claude

This guide deploys the public, read-only demo (no sign-in): the Northfield
storefront website and the MCP server, from one app on one origin. It then
adds the server to Claude as a custom connector, and checks each tool by hand. It doesn't submit
anything to the Claude directory: see
[`claude-directory-pack.md`](claude-directory-pack.md) for that, once it exists.

Platform facts link to their source and were checked on **2 Dec 2026**.
Fly.io and Claude change their products, so check again if something doesn't
match.

## What gets deployed

- `Dockerfile` builds the `ui://` resources and the storefront's static export
  (`apps/storefront/out`), then runs `apps/server` on Node 22 with the
  server's production dependencies only (no Next.js, React or three.js at
  runtime), as the non-root `node` user, on port 8080. `SITE_DIR` points the
  server at the export, so `/` is the shop and `/mcp` is the MCP endpoint.
- Every response carries the security headers (HSTS, nosniff, a strict
  referrer policy, a Permissions-Policy with everything off, framing denied),
  and every page a Content-Security-Policy that allows only this origin and
  the page's own build-time script hashes. CI checks all of this, and builds
  and inspects the image, on every pull request.
- `fly.toml` sets:
  - HTTPS only;
  - scale to zero when idle (`auto_stop_machines = "stop"`);
  - a `/healthz` check;
  - the proxy settings the rate limiter needs on Fly (`TRUST_PROXY`, `CLIENT_IP_HEADER`). [Fly's docs](https://docs.fly.io/networking/request-headers) say the rightmost `X-Forwarded-For` entry is the app's own IP, so the server reads the client from `Fly-Client-IP` instead;
  - larger rate-limit buckets than the local default, because Claude reaches connectors from [Anthropic's shared range `160.79.104.0/21`](https://claude.com/docs/connectors/building/authentication.md). These values are untuned.
- `AUTH_MODE` stays `none`. Anthropic lists authless servers as ["Supported by default"](https://claude.com/docs/connectors/building/authentication.md) and requires OAuth only ["if your tools act on a user's account"](https://claude.com/docs/connectors/building/submission.md).

## Cost

From [Fly.io pricing](https://docs.fly.io/about/pricing) and the [free plan page](https://docs.fly.io/about/free-plan):

| | |
| --- | --- |
| `shared-cpu-1x`, 512 MB, while running | $3.69/month, billed per second |
| Stopped machine | $0.15/GB/month of root filesystem only |
| Free plan with a card | $5 of usage every month |
| Free plan without a card | $1 of credit, which expires after 7 days |

Deploy with `--ha=false` (below). By default `fly deploy` creates 2 machines per
app. The rate limiter keeps its counts in memory, so two machines would also
mean two separate limits.

## 1. Install flyctl and log in

```sh
brew install flyctl          # or: curl -L https://fly.io/install.sh | sh
fly auth login               # new account: fly auth signup
```

Source: [install](https://docs.fly.io/flyctl/install.md),
[launch](https://docs.fly.io/getting-started/launch.md).

## 2. Create the app (no deploy yet)

App names are unique across Fly.io. Choose one, put it on the `app = ...` line
of `fly.toml`, then run from the repository root:

```sh
fly launch --no-deploy --copy-config --name <your-app-name>
```

`--copy-config` keeps this repo's `fly.toml`. Don't add `--yes`: under `--yes`
a name that's taken gets a generated suffix instead of a question
([launch](https://docs.fly.io/flyctl/launch)).

## 3. Deploy

```sh
fly deploy --ha=false
```

Watch it come up:

```sh
fly status        # machines and health checks
fly logs          # streams until Ctrl-C; one JSON line per request, no personal data
```

## 4. Check it from your machine

Replace `<app>` with your app name.

```sh
curl -s https://<app>.fly.dev/healthz
# {"status":"ok","name":"agent-ready-catalogue","version":"0.1.0","items":20}

npx @modelcontextprotocol/inspector --cli https://<app>.fly.dev/mcp --transport http --method tools/list
```

Then the website:

```sh
curl -sI https://<app>.fly.dev/ | grep -iE "content-security-policy|strict-transport"
# content-security-policy: default-src 'self'; script-src 'self' 'sha256-…'; …
# strict-transport-security: max-age=63072000; includeSubDomains
curl -s -o /dev/null -w "%{http_code}\n" https://<app>.fly.dev/products/nf-001   # 200
```

Open `https://<app>.fly.dev/` in a browser: the shop loads, the fell lifts
(on a machine with graphics acceleration; otherwise the contour map stays
flat, by design), and "Try the MCP" opens the film. Its "See a real call"
section should say **Answered live**, because the page and the server share
an origin.

The inspector command should list four tools, each with a title and
`readOnlyHint: true`. That's spec 02 done criterion 2. If the machine was
stopped, the first request starts it, so allow a few seconds.

## 5. Add it to Claude as a custom connector

**Quickest:** open Claude's documented install link, which fills in the Add
custom connector form; check the values, choose No sign-in, then Add
([source](https://claude.com/docs/connectors/building/directory-vs-custom.md), checked 3 Dec 2026):

```text
https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Northfield&connectorUrl=https%3A%2F%2Fdry-water-8759.fly.dev%2Fmcp
```

The site's Connect page and Try the MCP panel use the same link. Or by hand:

From [Add a connector by URL](https://claude.com/docs/connectors/custom/add-unlisted.md):

- **Free, Pro, Max or Ultra:**
  1. Go to [claude.ai/customize/connectors](https://claude.ai/customize/connectors) → **Add** → **Add custom connector**.
  2. Enter a name and `https://<app>.fly.dev/mcp`, then **Continue**.
  3. Choose **No sign-in**, then **Add**.

  The Free plan allows one custom connector.
- **Team or Enterprise:** an Owner adds it under Organization settings → Connectors → **Add** → **Custom**, and chooses **Web** if asked.

Open the connector's page and check **Tool permissions**: all four tools
should be listed with their names and descriptions
([testing](https://claude.com/docs/connectors/building/testing.md)).

## 5b. Add it to ChatGPT as a custom plugin

ChatGPT has no documented link that fills in the form. From OpenAI's
[plugin quickstart](https://developers.openai.com/plugins/quickstart.md) and
[Connect and test your plugin](https://developers.openai.com/plugins/deploy/connect-chatgpt.md),
checked 3 Dec 2026:

1. Go to [chatgpt.com/plugins](https://chatgpt.com/plugins) → the plus button → **Add custom MCP server**.
2. Enter a name and `https://<app>.fly.dev/mcp`; choose **No authentication**.
3. Review the risk warning → **I understand and want to continue** → **Create as a plugin**.
4. Open it under [personal plugins](https://chatgpt.com/plugins?view=personal) and select the plus button to install it.
5. On the ChatGPT home page switch from **Chat** to **Work**, start a chat, type `@` and pick it.

"Account and workspace policies apply to adding and using custom MCP
servers"; the pages don't say which plans allow it. After changing tools,
open the plugin at chatgpt.com/plugins and select **Refresh**.

**The public ChatGPT directory is not an option for this demo.** OpenAI's
[plugin guidelines](https://developers.openai.com/plugins/plugin-guidelines.md)
say "Trial or demo plugins will not be accepted", and a listing must be
accurate, so it can't hide that the shop is fictional. Submission would also
need individual verification, domain verification on a hostname we control
(not `fly.dev`, and the origin can't change after publishing), and public
website, support, privacy and terms URLs.

## 6. Run each tool by hand

In a new chat, click **+** and turn the connector on under **Connectors**.
Then try these prompts. The products are from the fictional Northfield
catalogue.

| Prompt | Should call | Expect |
| --- | --- | --- |
| "Search the Northfield store for a 2-person backpacking tent." | `search_products` | The Bothy 2 Tent first. Hosts that support MCP Apps show the product list. |
| "Show me the full details for product nf-001." | `get_product` | The Fellside Waterproof Jacket, with the product card. |
| "Is SKU NF-001-M in stock for delivery to the UK?" | `check_availability` | Out of stock, given as an answer, not an error. |
| "What are the shipping options for NF-017-STD to Germany?" | `get_shipping_options` | A clear "does not ship to DE" message. |
| (on the product card) **Check availability** | `check_availability` | The card asks Claude to run the check. |

Write down the date and what happened for each prompt in the PR. These are spec
02 done criterion 3, and spec 04 criteria 1 and 3.

Things you may see:

- **"Unverified"**: Claude can mark a connector Unverified while an MCP App
  is open ([testing](https://claude.com/docs/connectors/building/testing.md)).
  This is expected for a custom connector.
- **No product images:** the images are served by this same app from
  `/photos/`. If cards show the fallback, check the deploy included the
  storefront build (`curl -I https://<app>.fly.dev/photos/nf-001/hero-1080.webp`).
- **"Too many requests":** the shared rate limit was reached. Wait a moment,
  or raise `RATE_LIMIT_CAPACITY` in `fly.toml` and redeploy.
- **Claude can't connect:** the server must be reachable from the public
  internet on port 443, and a firewall must not block Anthropic's range
  ([add-unlisted](https://claude.com/docs/connectors/custom/add-unlisted.md),
  [testing](https://claude.com/docs/connectors/building/testing.md)). Run
  `fly logs` while connecting to see the requests arrive.

## Update or remove

```sh
fly deploy --ha=false          # after pulling new code
fly apps destroy <your-app-name>   # remove the app and stop all billing
```

## Demo console (specs/demo-console, DC2)

Deployed 13 Dec 2026 with Taylor's go-ahead. Steps 1 and 2 are done; `fly.toml` holds the settings below, and the
Dockerfile starts as root only to hand the root-owned volume at `/data` to the `node` user (`apps/server/start.sh`).

The server now also serves every site pack in `sites/` under `/s/<id>/` (MCP at `/s/<id>/mcp`, fixed
ladder presets at `/s/<id>/p/l1/mcp` to `/s/<id>/p/l5/mcp`, `/s/<id>/capabilities.json`). The root URLs
serve Northfield exactly as before. The admin API that changes the switches listens on a separate port
that must never be public.

1. **Volume for the switch state** (about 1 GB, $0.15/month on Fly's price list):
   `fly volumes create console_data --size 1 --region lhr -a dry-water-8759` (Fly no longer offers cdg for new volumes, so the app moved to London on 13 Dec 2026)
2. **fly.toml** additions:

   ```toml
   [env]
     CONSOLE_STATE_PATH = "/data/console-state.json"
     ADMIN_PORT = "8081"
     ADMIN_HOST = "fly-local-6pn"   # Fly's private network address; to verify on first deploy

   [mounts]
     source = "console_data"
     destination = "/data"
   ```

   Do **not** add a `[[services]]` or `[http_service]` entry for 8081: with none, Fly's proxy never
   routes public traffic to it.
3. **Open the console from your Mac:** `fly proxy 8081 -a dry-water-8759`, then
   http://localhost:8081/console (DC3) or http://localhost:8081/admin/api/sites.

Without `CONSOLE_STATE_PATH` the switches live in memory and reset when the machine stops (it scales
to zero), which is fine for a local demo but not for the deployed one.

### Signed-in console on the public URL (DC6, specs/demo-console/04-access-and-showcase.md)

With `CONSOLE_PUBLIC=on` (set in `fly.toml`), the console and its admin API are also served at
`https://dry-water-8759.fly.dev/console/`, behind one password. The private port and `fly proxy 8081`
keep working, with no sign-in, as the way back in if the password is lost.

1. **Make the secrets** (nothing is written to disk; the password is shown once):
   `pnpm console:password`
2. **Set them on Fly** with the `fly secrets set` line it prints. Until both secrets exist the server
   starts normally and the console stays private (a line in the log says so).
3. **Sign in** at `/console/` and let the browser save the password. A session lasts 30 days.

| Setting | Where | Meaning |
| --- | --- | --- |
| `CONSOLE_PUBLIC` | `fly.toml` | `on` serves the signed-in console on the public port |
| `CONSOLE_ORIGIN` | `fly.toml` | The public origin; sign-in and writes must come from it (falls back to `PUBLIC_URL`) |
| `CONSOLE_PASSWORD_HASH` | Fly secret | scrypt hash from `pnpm console:password` |
| `CONSOLE_SESSION_KEY` | Fly secret | Signs session cookies. Changing it signs every session out |

Limits: 5 wrong passwords from one address lock it out for 15 minutes (the right password included);
beyond 20 failures an hour from everyone, each try waits longer, up to a minute. Sign-ins are logged
with a time and the outcome, never an IP address. Each change-log line records `via`: `private` or
`signed-in`. To change the password, run step 1 again and set the new secrets.

### Public showcase (DC7)

`https://dry-water-8759.fly.dev/showcase/` is a read-only version of the console that anyone can
open. It shows the sites in `SHOWCASE_SITES` at the fixed ladder levels (the preset URLs), never the
live switches, and has no route that changes anything. Visitors can move the level picker and the
switches to preview what changes; that stays in their browser. "Try a call" runs only read-only
catalogue tools at a preset, 10 calls a minute per visitor.

| Setting | Where | Meaning |
| --- | --- | --- |
| `SHOWCASE_SITES` | `fly.toml` | Comma-separated site ids, in order. Empty turns the showcase off |
| `SHOWCASE_CONTACT` | `fly.toml` or secret | `mailto:` or `https:` link for "Get in touch". Unset hides the button |
| `SHOWCASE_INDEX` | `fly.toml` | `on` lets search engines index the page. Default: `noindex` |

It uses `CONSOLE_ORIGIN` (or `PUBLIC_URL`) for the connector URLs it shows, and needs no secrets. No
cookies, no analytics, no third-party requests.
