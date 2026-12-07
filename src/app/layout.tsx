import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "HR ASM License Cleaner",
  description: "Apple School Manager VPP-Token Inspector & Cleaner – © Hans Richter 2026",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.ico" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    apple: [{ url: "/apple-touch-icon.png" }],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="de" className="dark">
      <body className="min-h-screen bg-slate-950 text-slate-100 antialiased flex flex-col">
        <div className="flex-1">{children}</div>
        <footer className="border-t border-slate-800/80 bg-slate-950/90 py-4 px-6 print-card">
          <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500 print-muted">
            <div className="flex items-center gap-2">
              <img src="/icon.svg" alt="" className="w-4 h-4 rounded" />
              <span className="font-medium text-slate-400 print-strong">HR ASM License Cleaner v1.0</span>
              <span>•</span>
              <span>Lokales Apple VPP API v2 Tool</span>
            </div>
            <div className="text-slate-400 font-medium print-strong">
              © Hans Richter 2026 • hgr3dsm@googlemail.com
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
