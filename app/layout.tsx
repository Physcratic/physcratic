import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "katex/dist/katex.min.css";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { MaintenanceNotice } from "@/components/maintenance-notice";
import { SeasonalEffects } from "@/components/seasonal-effects";
import { Analytics } from "@vercel/analytics/next";
import { SITE, baseOpenGraph, siteUrl } from "@/lib/site";

// Pinned OFL-1.1 IBM Plex assets from @fontsource (latin, weights 400, 500, 600 and 700); build never contacts Google Fonts.
const plexSans = localFont({
  src: [
    {
      path: "../node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-400-normal.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-500-normal.woff2",
      weight: "500",
      style: "normal",
    },
    {
      path: "../node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-600-normal.woff2",
      weight: "600",
      style: "normal",
    },
    {
      path: "../node_modules/@fontsource/ibm-plex-sans/files/ibm-plex-sans-latin-700-normal.woff2",
      weight: "700",
      style: "normal",
    },
  ],
  display: "swap",
  variable: "--font-plex-sans",
});

const plexMono = localFont({
  src: [
    {
      path: "../node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2",
      weight: "500",
      style: "normal",
    },
    {
      path: "../node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-600-normal.woff2",
      weight: "600",
      style: "normal",
    },
    {
      path: "../node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-700-normal.woff2",
      weight: "700",
      style: "normal",
    },
  ],
  display: "swap",
  // Mono is only for code and kbd, which most pages never show, so its four files are not preloaded on every page.
  // The browser still fetches a weight the moment a page uses it, as with any font face.
  preload: false,
  variable: "--font-plex-mono",
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: SITE.defaultTitle, template: "%s | Physcratic" },
  description: SITE.description,
  applicationName: SITE.name,
  // No alternates.canonical or openGraph.url here: pages would inherit them.
  openGraph: baseOpenGraph,
  twitter: { card: "summary_large_image" },
  icons: {
    icon: [
      { url: "/icon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: "/apple-icon.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#141416" },
    { media: "(prefers-color-scheme: light)", color: "#f7f7f8" },
  ],
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="bg-background" suppressHydrationWarning>
      <head>
        {/* Sets the colour theme before the first paint, the way next-themes does for Light and Dark. It is a file, not inline, so a
            nonce based policy needs nothing more for it. public/colour-theme.js is colourScript then effectsScript (lib/colour-theme.ts, lib/effects-setting.ts), and a test keeps them equal. */}
        {/* It must block, so it runs before the first paint. That is the point of this script. */}
        {/* eslint-disable-next-line @next/next/no-sync-scripts */}
        <script src="/colour-theme.js" />
      </head>
      <body className={`${plexSans.variable} ${plexMono.variable} font-sans antialiased`}>
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
          enableSystem
          disableTransitionOnChange
        >
          {children}
          <MaintenanceNotice />
          <SeasonalEffects />
        </ThemeProvider>
        <Analytics />
      </body>
    </html>
  );
}
