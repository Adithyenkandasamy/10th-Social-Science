import type { Metadata } from "next";
import localFont from "next/font/local";
import { Providers } from "@/components/providers";
import "./globals.css";

const plusJakartaSans = localFont({
  src: "./fonts/plus-jakarta-sans-latin.woff2",
  weight: "400 700",
  style: "normal",
  variable: "--font-jakarta",
  display: "swap",
});

const notoSansTamil = localFont({
  src: "./fonts/noto-sans-tamil.woff2",
  weight: "400 700",
  style: "normal",
  variable: "--font-tamil",
  display: "swap",
});

export const metadata: Metadata = {
  title: "10th Social Science | Study Workspace",
  description:
    "Calm, structured study space for Tamil Nadu 10th Standard Social Science: History, Geography, Civics, and Economics.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${plusJakartaSans.variable} ${notoSansTamil.variable}`}
    >
      <body className="min-h-screen bg-background font-sans text-foreground antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
