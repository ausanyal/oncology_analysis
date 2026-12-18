import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "BabaCare — Oncology Record Hub & Care Companion",
  description:
    "Private local-first oncology record organizer, plain-language report explainer, lab trend tracker, and Q&A powered by local MedGemma 2 and Gemini 4.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#f6f7f4] text-[#17212b] antialiased selection:bg-teal-100 selection:text-teal-950">
        {children}
      </body>
    </html>
  );
}
