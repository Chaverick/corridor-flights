import type { Metadata, Viewport } from "next";
import { Inter, Newsreader } from "next/font/google";
import Script from "next/script";
import "./globals.css";

const newsreader = Newsreader({
  subsets: ["latin"],
  weight: ["400", "500"],
  style: ["normal", "italic"],
  variable: "--font-newsreader",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Corridor — Calm Country-to-City Flight Search for US ↔ India",
  description:
    "Search all major Indian departure hubs to New York (or back) in one calm, unified view with saved travel presets, midnight wrap-around filtering, and zero-quota client-side sorting.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#FAF9F5" },
    { media: "(prefers-color-scheme: dark)", color: "#1A1917" },
  ],
};

const themeInitScript = `
(function () {
  try {
    var saved = localStorage.getItem('corridor:theme');
    var prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    var theme = saved === 'light' || saved === 'dark' ? saved : (prefersDark ? 'dark' : 'light');
    document.documentElement.setAttribute('data-theme', theme);
  } catch (_) {}
})();
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${newsreader.variable} ${inter.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>
        {children}
        <Script
          src="https://chaverick.github.io/Select2Feedback/select2feedback.iife.js"
          data-project="corridor-flights"
          data-api="https://select2feedback-api.armaan-shahanshah.workers.dev"
          data-theme="auto"
          data-categories="idea:Idea,bug:Bug,route:Route / Hub,ux:Design / UX"
          strategy="afterInteractive"
        />
      </body>
    </html>
  );
}
