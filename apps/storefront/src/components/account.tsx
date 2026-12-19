"use client";
// The account page in the browser. "Signing in" picks one of the two fictional demo shoppers and keeps the
// choice in sessionStorage for this tab: there is no password because there is nothing private here. The
// orders and saved sizes are what the account tools return for that shopper; an exchange is handed to the
// shopper's assistant, which signs in to the same demo account and calls request_exchange.
import type { Money } from "@agent-ready/contracts/browser";
import { useEffect, useId, useState } from "react";
import type { AccountView } from "@/lib/account";
import { formatMoney } from "@/lib/format";
import { chatUrl, EXCHANGE_REASONS, type ExchangeReason, exchangePrompt, type Provider } from "@/lib/prompts";
import { MarketLink } from "./market";

const KEY = "nf:account";

const day = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
/** Today in the shop's calendar (Europe/London), as YYYY-MM-DD: exchange windows are counted in shop days. */
const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(Date.now());

/** Price × quantity in whole pence, so no float rounding reaches the page. */
const lineTotal = (m: Money, q: number): Money => {
  const [whole = "0", frac = ""] = m.amount.split(".");
  const pence = (Number(whole) * 100 + Number(frac.padEnd(2, "0").slice(0, 2))) * q;
  return { ...m, amount: `${Math.floor(pence / 100)}.${String(pence % 100).padStart(2, "0")}` };
};

const STATUS: Record<string, string> = { placed: "Placed", dispatched: "On its way", delivered: "Delivered" };

export function AccountClient({ accounts }: { accounts: AccountView[] }) {
  const [id, setId] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    try {
      setId(sessionStorage.getItem(KEY));
    } catch {
      setId(null);
    }
  }, []);
  const choose = (next: string | null) => {
    try {
      if (next) sessionStorage.setItem(KEY, next);
      else sessionStorage.removeItem(KEY);
    } catch {
      // Storage refused: the choice lasts for this page view.
    }
    setId(next);
    window.scrollTo({ top: 0 });
    // The button pressed is gone: move focus to the new view's heading so a keyboard user isn't dropped at the top.
    requestAnimationFrame(() => document.querySelector<HTMLElement>(".acc-title")?.focus());
  };

  const account = accounts.find((a) => a.id === id);
  if (id === undefined)
    return (
      <h1 className="acc-title" tabIndex={-1}>
        Your account
      </h1>
    );
  if (!account) return <SignIn accounts={accounts} onPick={choose} />;
  return <Account account={account} onSignOut={() => choose(null)} />;
}

function SignIn({ accounts, onPick }: { accounts: AccountView[]; onPick: (id: string) => void }) {
  return (
    <>
      <h1 className="acc-title" tabIndex={-1}>
        Your account
      </h1>
      <p className="acc-lede">
        Northfield's demo has two fictional shoppers. Sign in as one to see their orders and saved sizes: the same
        things your assistant sees when you sign in to Northfield there.
      </p>
      <ul className="acc-pick" aria-label="Demo shoppers">
        {accounts.map((a) => (
          <li key={a.id}>
            <button type="button" className="acc-who" onClick={() => onPick(a.id)}>
              <span className="serif acc-name">{a.name}</span>
              <span className="acc-meta">
                {a.orders.length} {a.orders.length === 1 ? "order" : "orders"}, {a.sizes.length} saved{" "}
                {a.sizes.length === 1 ? "size" : "sizes"}
              </span>
              <span className="acc-go">Sign in as {a.name.split(" ")[0]}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="acc-fine">
        No password: these are demo accounts with no real person behind them. Signing in here only remembers your choice
        in this browser tab.
      </p>
    </>
  );
}

function Account({ account, onSignOut }: { account: AccountView; onSignOut: () => void }) {
  return (
    <>
      <div className="acc-top">
        <h1 className="acc-title" tabIndex={-1}>
          Hello, {account.name.split(" ")[0]}
        </h1>
        <p className="acc-signed">
          Signed in as {account.name} (demo).{" "}
          <button type="button" className="link" onClick={onSignOut}>
            Sign out
          </button>
        </p>
      </div>

      <div className="acc-grid">
        <section aria-labelledby="orders-h" className="acc-orders">
          <h2 id="orders-h" className="acc-h">
            Orders
          </h2>
          <Sees tool="get_my_orders" />
          {account.orders.length === 0 && <p className="acc-msg">No orders yet.</p>}
          {account.orders.map((o) => (
            <article key={o.order_id} className="acc-order" aria-label={`Order ${o.order_id}`}>
              <header className="acc-oh">
                <span className="acc-oid">{o.order_id}</span>
                <span>Placed {day(o.placed_on)}</span>
                <span>
                  {STATUS[o.status] ?? o.status}
                  {o.delivered_on ? ` ${day(o.delivered_on)}` : ""}
                </span>
                <span className="acc-ototal">{formatMoney(o.total)}</span>
              </header>
              <ul className="bag-lines">
                {o.lines.map((l) => (
                  <Line key={l.sku} account={account} orderId={o.order_id} line={l} />
                ))}
              </ul>
            </article>
          ))}
        </section>

        <section aria-labelledby="sizes-h" className="acc-sizes">
          <h2 id="sizes-h" className="acc-h">
            Saved sizes
          </h2>
          <Sees tool="get_my_sizes" />
          <dl className="acc-sz">
            {account.sizes.map((s) => (
              <div key={s.size_chart}>
                <dt>{s.chart}</dt>
                <dd>{s.size}</dd>
              </div>
            ))}
          </dl>
          <p className="acc-fine">
            Your assistant uses these to suggest a size, with each product's size chart and fit note.
          </p>
        </section>
      </div>
    </>
  );
}

function Sees({ tool }: { tool: string }) {
  return (
    <p className="acc-sees">
      Your assistant sees this too, with <code>{tool}</code>.
    </p>
  );
}

function Line({
  account,
  orderId,
  line,
}: {
  account: AccountView;
  orderId: string;
  line: AccountView["orders"][number]["lines"][number];
}) {
  const ex = account.exchange[`${orderId} ${line.sku}`];
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState<string | null>(null);
  useEffect(() => setNow(today()), []);
  const panel = useId();
  const closedFor =
    !ex || ex.options.length === 0
      ? "This item comes in one size only."
      : ex.lastDay === null
        ? "Exchanges open when it's delivered."
        : now !== null && now > ex.lastDay
          ? `Exchanges closed on ${day(ex.lastDay)}.`
          : undefined;

  return (
    <li className="bag-line acc-line">
      <span className="bag-img">
        <img src={`/photos/${encodeURIComponent(line.product_id)}/hero-640.webp`} alt="" width={96} height={120} />
      </span>
      <div className="bag-info">
        <MarketLink href={`/products/${encodeURIComponent(line.product_id)}`} className="bag-name">
          {line.title}
        </MarketLink>
        <span className="bag-var">
          {line.variant_title}, {line.quantity} × {formatMoney(line.unit_price)}
        </span>
        {closedFor ? (
          <span className="acc-closed">{closedFor}</span>
        ) : (
          <button
            type="button"
            className="link acc-ex"
            aria-expanded={open}
            aria-controls={panel}
            onClick={() => setOpen(!open)}
          >
            Exchange for another size
          </button>
        )}
      </div>
      <span className="bag-price">{formatMoney(lineTotal(line.unit_price, line.quantity))}</span>
      {open && ex && !closedFor && (
        <Exchange id={panel} orderId={orderId} line={line} options={ex.options} lastDay={ex.lastDay ?? ""} />
      )}
    </li>
  );
}

/** The nearest in-stock size the reason points to: up for too small, down for too big, else the nearest. */
function suggest(options: AccountView["exchange"][string]["options"], reason: ExchangeReason): string {
  const stocked = options.filter((o) => o.inStock);
  const way =
    reason === "too_small"
      ? stocked.filter((o) => o.step > 0)
      : reason === "too_big"
        ? stocked.filter((o) => o.step < 0)
        : stocked;
  const best = [...(way.length ? way : stocked)].sort((a, b) => Math.abs(a.step) - Math.abs(b.step))[0];
  return best?.sku ?? "";
}

function Exchange({
  id,
  orderId,
  line,
  options,
  lastDay,
}: {
  id: string;
  orderId: string;
  line: AccountView["orders"][number]["lines"][number];
  options: AccountView["exchange"][string]["options"];
  lastDay: string;
}) {
  const [reason, setReason] = useState<ExchangeReason>("too_small");
  const [to, setTo] = useState(() => suggest(options, "too_small"));
  const [picked, setPicked] = useState(false);
  const why = (r: ExchangeReason) => {
    setReason(r);
    // Follow the reason until the shopper picks a size themselves.
    if (!picked) setTo(suggest(options, r));
  };
  const pick = options.find((o) => o.sku === to);
  const name = useId();
  const href = (p: Provider) =>
    pick
      ? chatUrl(
          p,
          exchangePrompt(
            {
              orderId,
              title: line.title,
              from: line.variant_title,
              to: pick.label,
              sku: line.sku,
              newSku: pick.sku,
              reason,
            },
            p,
          ),
        )
      : undefined;

  return (
    <div id={id} className="acc-xp">
      <fieldset className="acc-fs">
        <legend>Why</legend>
        <div className="acc-reasons">
          {(Object.keys(EXCHANGE_REASONS) as ExchangeReason[]).map((r) => (
            <label key={r} className="check">
              <input type="radio" name={name} checked={reason === r} onChange={() => why(r)} />
              {EXCHANGE_REASONS[r]}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="acc-fs">
        <legend>Swap for</legend>
        <div className="chips">
          {options.map((o) => (
            <button
              key={o.sku}
              type="button"
              className="chip"
              aria-pressed={to === o.sku}
              disabled={!o.inStock}
              onClick={() => {
                setTo(o.sku);
                setPicked(true);
              }}
            >
              {o.label}
              {!o.inStock && <span className="sr-only"> (out of stock)</span>}
            </button>
          ))}
        </div>
      </fieldset>
      {pick ? (
        <>
          <p className="acc-call">
            <span className="sr-only">Your assistant would call request_exchange.</span>
            <span aria-hidden="true">
              request_exchange({"{"} order_id: "{orderId}", sku: "{line.sku}", new_sku: "{pick.sku}", reason: "{reason}"{" "}
              {"}"})
            </span>
          </p>
          <p className="acc-fine">
            Your assistant makes the exchange: it signs in to this demo account and checks stock and the returns window
            (open until {day(lastDay)}). Demo store: nothing is sent or stored.
          </p>
          <p className="ai-links">
            <a href={href("claude")} target="_blank" rel="noopener noreferrer" className="link">
              Ask Claude to exchange it
            </a>
            <a href={href("chatgpt")} target="_blank" rel="noopener noreferrer" className="link">
              Ask ChatGPT
            </a>
            <span className="ai-note">ChatGPT not yet tested with this store</span>
          </p>
        </>
      ) : (
        <p className="acc-closed">No other size is in stock.</p>
      )}
    </div>
  );
}
