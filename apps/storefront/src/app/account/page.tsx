import type { Metadata } from "next";
import { AccountClient } from "@/components/account";
import { accountViews } from "@/lib/account";

export const metadata: Metadata = { title: "Your account", robots: { index: false } };

// The account page (spec storefront-finish §5.4, §6.9): sign in as one of the fictional demo shoppers,
// then their orders, saved sizes and the exchange flow. The data is what get_my_orders and get_my_sizes
// return for that shopper, computed at build by the server's AccountTools. The exchange itself is made
// by the shopper's assistant with request_exchange, signed in to the same demo account.
export default function AccountPage() {
  return (
    <div className="wrap acc-page">
      <AccountClient accounts={accountViews()} />
    </div>
  );
}
