/** One colour family from its four tokens in app/globals.css: the strong fill, the soft tint, the ink for text and the foreground on the fill. */
const family = (name) => ({
  DEFAULT: `hsl(var(--${name}))`,
  tint: `hsl(var(--${name}-tint))`,
  ink: `hsl(var(--${name}-ink))`,
  foreground: `hsl(var(--${name}-foreground))`,
});

/** A meaning accent from three tokens in app/globals.css: the strong colour for small icons, the soft tint and the ink for text on the tint. */
const accent = (name) => ({
  DEFAULT: `hsl(var(--${name}))`,
  tint: `hsl(var(--${name}-tint))`,
  ink: `hsl(var(--${name}-ink))`,
});

/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ["class"],
  content: [
    "./lib/typography.ts",
    "./lib/spacing.ts",
    "./lib/design-system.ts",
    "./pages/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./app/**/*.{ts,tsx}",
    "./src/**/*.{ts,tsx}",
    "*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-plex-sans, Arial)", "Arial", "sans-serif"],
        mono: ["var(--font-plex-mono, monospace)", "ui-monospace", "monospace"],
      },
      colors: {
        rating: "hsl(var(--rating))",
        success: family("success"),
        progress: family("progress"),
        danger: family("danger"),
        idle: family("idle"),
        rose: accent("rose"),
        amber: accent("amber"),
        violet: accent("violet"),
        teal: accent("teal"),
        hero: {
          DEFAULT: "hsl(var(--hero))",
          foreground: "hsl(var(--hero-foreground))",
        },
        sidebar: "hsl(var(--sidebar-background))",
        border: "hsl(var(--border))",
        input: "hsl(var(--input))",
        ring: "hsl(var(--ring))",
        background: "hsl(var(--background))",
        foreground: "hsl(var(--foreground))",
        primary: {
          DEFAULT: "hsl(var(--primary))",
          foreground: "hsl(var(--primary-foreground))",
        },
        secondary: {
          DEFAULT: "hsl(var(--secondary))",
          foreground: "hsl(var(--secondary-foreground))",
        },
        destructive: {
          DEFAULT: "hsl(var(--destructive))",
          foreground: "hsl(var(--destructive-foreground))",
        },
        muted: {
          DEFAULT: "hsl(var(--muted))",
          foreground: "hsl(var(--muted-foreground))",
        },
        accent: {
          DEFAULT: "hsl(var(--accent))",
          foreground: "hsl(var(--accent-foreground))",
        },
        popover: {
          DEFAULT: "hsl(var(--popover))",
          foreground: "hsl(var(--popover-foreground))",
        },
        card: {
          DEFAULT: "hsl(var(--card))",
          foreground: "hsl(var(--card-foreground))",
        },
      },
      borderRadius: {
        lg: "var(--radius)",
        md: "calc(var(--radius) - 2px)",
        sm: "calc(var(--radius) - 4px)",
      },
    },
  },
  plugins: [require("tailwindcss-animate")],
};
