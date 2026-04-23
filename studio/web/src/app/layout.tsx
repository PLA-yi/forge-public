import type { Metadata } from "next";
import Script from "next/script";
import { Geist, Noto_Serif_SC, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/lib/auth";
import { ThemeProvider } from "@/lib/theme";
import MobileGuard from "@/components/MobileGuard";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const notoSerifSC = Noto_Serif_SC({ variable: "--font-serif-sc", weight: ["400", "700", "900"], subsets: ["latin"], display: "swap" });
const jetbrains = JetBrains_Mono({ variable: "--font-mono", weight: ["400", "500"], subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: "FORGE - 全球AI信息聚合平台",
  description: "全球AI信息聚合平台",
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN" className={`${geistSans.variable} ${notoSerifSC.variable} ${jetbrains.variable}`} suppressHydrationWarning>
      <head>
        {/* Prevent flash of wrong theme on load */}
        <script dangerouslySetInnerHTML={{ __html: `
          (function() {
            var t = localStorage.getItem('forge_theme') || 'light';
            if (t === 'dark') document.documentElement.classList.add('dark');
          })();
        ` }} />
      </head>
      <body>
        <ThemeProvider>
          <AuthProvider><MobileGuard>{children}</MobileGuard></AuthProvider>
        </ThemeProvider>
        <Script id="bfcache-reload" strategy="afterInteractive">{`
          window.addEventListener('pageshow', function(e) {
            if (e.persisted) { window.location.reload(); }
          });
        `}</Script>
      </body>
    </html>
  );
}
