import type { Metadata } from "next";
import { Cinzel, Geist, Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import { ChuurchProvider } from "@/components/chuurch-provider";
import { FeedQueryProvider } from "@/components/feed-query";
import { AppChrome } from "@/components/app-chrome";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const cinzel = Cinzel({
  variable: "--font-cinzel",
  subsets: ["latin"],
  weight: ["500", "600"],
});

export const metadata: Metadata = {
  title: "chuurch",
  description: "An ad-free meme board and repository.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${cinzel.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-bg text-text">
        <ChuurchProvider>
          <FeedQueryProvider>
            <Suspense fallback={<div className="min-h-full bg-bg" />}>
              <AppChrome>{children}</AppChrome>
            </Suspense>
          </FeedQueryProvider>
        </ChuurchProvider>
      </body>
    </html>
  );
}
