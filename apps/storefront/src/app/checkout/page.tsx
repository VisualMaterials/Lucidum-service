import type { Metadata } from "next";
import { CheckoutClient } from "@/components/checkout";

export const metadata: Metadata = { title: "Checkout", robots: { index: false } };

// The handoff target of the MCP tool `start_checkout` (spec 04): /checkout?basket=<basket_id>.
// A static page; the basket is read in the browser from GET /api/basket, which rebuilds it
// from the catalogue. Demo store: no form, no order, no payment.
export default function CheckoutPage() {
  return (
    <div className="wrap pt-10 pb-16">
      <h1 className="text-[2.375rem] md:text-[3.125rem]">Checkout</h1>
      <CheckoutClient />
    </div>
  );
}
