import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "ReelCraft — AI Creative Agent",
  description:
    "A conversational AI studio for generating and editing images and videos.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} dark`}>
      <body className="h-full overflow-hidden bg-[#09090b] text-zinc-100 antialiased">
        {children}
      </body>
    </html>
  );
}
