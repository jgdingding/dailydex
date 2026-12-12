import type { Metadata, Viewport } from "next";
import "./globals.css";
import { DailydexProvider } from "@/lib/store/DailydexProvider";
import { PwaRegistrar } from "@/components/PwaRegistrar";

export const metadata: Metadata = {
  title: "Dailydex — Your Daily Game Hub & Score Tracker",
  description:
    "Paste or share any daily game result, track your rotation & streaks, compare with friends, and copy one unified daily recap.",
  appleWebApp: {
    capable: true,
    title: "Dailydex",
    statusBarStyle: "black-translucent",
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "16x16 32x32" },
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/icons/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/favicon-16x16.png", sizes: "16x16", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
    apple: "/icons/apple-touch-icon.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#090b10",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-[#090b10] font-sans text-slate-100 selection:bg-emerald-500/30 selection:text-emerald-200">
        <PwaRegistrar />
        <DailydexProvider>{children}</DailydexProvider>
      </body>
    </html>
  );
}
