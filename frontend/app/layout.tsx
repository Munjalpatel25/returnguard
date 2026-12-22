import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Header } from "@/components/Header";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: {
    default: "ReturnGuard AI — Return & Warranty Claim Verification",
    template: "%s · ReturnGuard AI",
  },
  description:
    "Autonomous multimodal return and warranty claim verification: perceptual fraud detection, hybrid policy retrieval, a deterministic rule engine, and human-in-the-loop review.",
};

export const viewport: Viewport = {
  themeColor: "#070b14",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full`}>
      <body className="flex min-h-full flex-col">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-brand focus:px-4 focus:py-2 focus:text-bg"
        >
          Skip to content
        </a>
        <Header />
        <main id="main" className="mx-auto w-full max-w-[1500px] flex-1 px-4 pb-16 pt-6 sm:px-6 lg:px-8">
          {children}
        </main>
        <footer className="border-t border-line py-6 text-center text-xs text-ink-faint">
          ReturnGuard AI · deterministic decisions, auditable by design
        </footer>
      </body>
    </html>
  );
}
