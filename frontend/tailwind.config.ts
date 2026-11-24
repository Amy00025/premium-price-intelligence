import type { Config } from "tailwindcss";

/**
 * Design tokens. ASU-inspired palette (colors only — no logos or endorsement implied).
 * Gold is used for fills/accents on dark surfaces; on white, use maroon or ink for text
 * (gold-on-white fails WCAG contrast).
 */
const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./features/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        maroon: { DEFAULT: "#8C1D40", 50: "#FBF0F4", 100: "#F4D9E3", 300: "#C9647F", 400: "#B03A5E", 600: "#741634", 700: "#5C1129", 900: "#2E0815" },
        gold: { DEFAULT: "#FFC627", 50: "#FFF9E6", 100: "#FFEFC0", 300: "#FFD766", 600: "#E0A800", 700: "#8A6500" },
        ink: { DEFAULT: "#191919", 800: "#232326", 700: "#2E2F33", 600: "#45474D" },
        surface: { DEFAULT: "#FFFFFF", 50: "#F7F8FA", 100: "#EEF0F4", 200: "#E1E4EA", 300: "#C9CED8" },
        muted: { DEFAULT: "#5B6170", light: "#A9AEBA" },
      },
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        display: ["var(--font-display)", "var(--font-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "monospace"],
      },
      // Only the weights that are actually loaded (Inter stops at 600, Plex Mono at 500).
      fontWeight: { normal: "400", medium: "500", semibold: "600", bold: "700" },
      borderRadius: { xl: "14px", "2xl": "20px", "3xl": "28px" },
      boxShadow: {
        card: "0 1px 2px rgba(25,25,25,.04), 0 8px 24px -12px rgba(25,25,25,.12)",
        lift: "0 2px 4px rgba(25,25,25,.05), 0 24px 48px -20px rgba(140,29,64,.28)",
        glow: "0 0 0 1px rgba(255,198,39,.25), 0 0 40px -8px rgba(255,198,39,.35)",
      },
      transitionTimingFunction: { out: "cubic-bezier(.22,1,.36,1)" },
      keyframes: {
        shimmer: { "0%": { backgroundPosition: "-200% 0" }, "100%": { backgroundPosition: "200% 0" } },
      },
      animation: { shimmer: "shimmer 1.6s linear infinite" },
    },
  },
  plugins: [],
};
export default config;
