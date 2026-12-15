import "@fontsource/archivo/400.css";
import "@fontsource/archivo/500.css";
import "@fontsource/archivo-narrow/500.css";
import "./globals.css";
import "@/styles/chrome.css";
import "@/styles/shop.css";
import "@/styles/fell.css";
import "@/styles/try-mcp.css";
import "@/styles/product.css";
import "@/styles/home.css";
import "@/styles/assistant.css";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { AnnouncementStrip } from "@/components/announcement";
import { BagDrawer } from "@/components/bag-drawer";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { TryMcp } from "@/components/try-mcp";
import { deliveryFacts } from "@/lib/chrome";
import { getDemoData } from "@/lib/mcp-demos";

export const metadata: Metadata = {
  title: { default: "Northfield Outdoor", template: "%s | Northfield Outdoor" },
  description:
    "Northfield Outdoor is a fictional demo store for gear made for British hills. Browse it here, or ask your AI assistant to shop it.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: "#fafaf8", colorScheme: "light" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const demos = await getDemoData();
  return (
    <html lang="en-GB">
      <body className="min-h-screen flex flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 bg-canvas px-3 py-2"
        >
          Skip to content
        </a>
        <AnnouncementStrip facts={deliveryFacts()} />
        <Header />
        <main id="main" className="flex-1">
          {children}
        </main>
        <Footer />
        <TryMcp data={demos} />
        <BagDrawer />
      </body>
    </html>
  );
}
