"use client";

import Link from "next/link";
import { defineTheme, Theme } from "@astryxdesign/core/theme";
import { LinkProvider } from "@astryxdesign/core/Link";
import { neutralTheme } from "@astryxdesign/theme-neutral";

/**
 * Astryx theme for this app: the neutral theme with our brand applied.
 * Fonts point at the next/font variables set in app/layout.tsx; maroon is the accent.
 * The app is light-only (globals.css sets color-scheme: light), so the theme is pinned to light.
 */
const premiumTheme = defineTheme({
  name: "premium-price",
  extends: neutralTheme,
  tokens: {
    "--color-accent": "#8C1D40",
    "--color-accent-muted": "#F4D9E3",
    "--color-on-accent": "#FFFFFF",
    "--font-family-body": "var(--font-inter), system-ui, sans-serif",
    "--font-family-heading": "var(--font-manrope), var(--font-inter), system-ui, sans-serif",
    "--font-family-code": "var(--font-plex-mono), ui-monospace, monospace",
  },
});

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <Theme theme={premiumTheme} mode="light">
      <LinkProvider component={Link}>{children}</LinkProvider>
    </Theme>
  );
}
