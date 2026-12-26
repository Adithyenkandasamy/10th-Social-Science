import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Class 10 Social Science | Clear Study Guide",
  description: "Simple notes, flashcards, and practice for Tamil Nadu Class 10 Social Science.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${plusJakarta.className} min-h-screen bg-[#f8f7f4] text-[#111827]`}>
        <div className="mx-auto min-h-screen max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
          {children}
        </div>
      </body>
    </html>
  );
}
