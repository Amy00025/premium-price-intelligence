import type { Metadata } from "next";
import { IBM_Plex_Mono, Inter, Manrope } from "next/font/google";
import { MotionConfig } from "@/components/motion";
import { WorkspaceProvider } from "@/lib/workspace";
import { Providers } from "./providers";
import "./globals.css";

// Typography system — three families only:
//   Manrope       → headings, page/hero/section titles   (400 · 500 · 600 · 700)
//   Inter         → body, navigation, buttons, forms, tables, labels   (400 · 500 · 600)
//   IBM Plex Mono → metrics, predictions, percentages, scores, identifiers   (400 · 500)
const display = Manrope({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-manrope", display: "swap" });
const sans = Inter({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--font-inter", display: "swap" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-plex-mono", display: "swap" });

export const metadata: Metadata = {
  title: "Premium Price Intelligence",
  description: "Explore your data, train and compare Decision Tree, Gradient Boosting and Neural Network models, and predict premium prices.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${display.variable} ${mono.variable}`}>
      <body>
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:shadow-lift">
          Skip to content
        </a>
        <Providers>
          <MotionConfig>
            <WorkspaceProvider>{children}</WorkspaceProvider>
          </MotionConfig>
        </Providers>
      </body>
    </html>
  );
}
