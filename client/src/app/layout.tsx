import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { PwaBar } from "@/components/PwaBar";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Class 10 Social Science | Samacheer Kalvi",
  description: "Simple notes, flashcards, interactive games, and exam practice for Class 10 Social Science.",
  manifest: "/manifest.json",
};

export const viewport: Viewport = {
  themeColor: "#1d4ed8",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${plusJakarta.className} min-h-screen bg-[#f8f7f4] text-[#111827]`}>
        <div className="mx-auto min-h-screen max-w-3xl px-4 py-5 sm:px-6 sm:py-8">
          <PwaBar />
          {children}
        </div>
      </body>
    </html>
  );
}
