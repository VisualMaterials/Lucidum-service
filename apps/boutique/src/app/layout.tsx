import "@fontsource/instrument-serif/400.css";
import "@fontsource/instrument-serif/400-italic.css";
import "@fontsource/manrope/400.css";
import "@fontsource/manrope/500.css";
import "@fontsource/manrope/600.css";
import "@fontsource/manrope/700.css";
import "../styles/globals.css";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Gate } from "@/components/gate";

export const metadata: Metadata = {
  title: { default: "Sorrel & Fig (fictional): beauty, gifts and home", template: "%s · Sorrel & Fig (fictional)" },
  description:
    "A fictional boutique for the Agent-Ready demo: beauty, gifts and homeware, wrapped for free and sent in time.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-GB">
      <body>
        {children}
        <Gate />
      </body>
    </html>
  );
}
