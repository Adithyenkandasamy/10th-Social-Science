import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AppShell } from "@/components/AppShell";

export const metadata: Metadata = {
  title: "Class 10 Social Science | Samacheer Kalvi",
  description: "Simple notes, flashcards, interactive games, and exam practice for Class 10 Social Science.",
  manifest: "/manifest.json",
  icons: {
    icon: "/icons/icon-192.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#1d4ed8",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#f8f7f4] font-sans text-[#111827]">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
