import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata } from "next";
import { Anton, Nunito, Outfit } from "next/font/google";
import "./globals.css";

const anton = Anton({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-anton",
  display: "swap",
});

const nunito = Nunito({
  subsets: ["latin"],
  variable: "--font-nunito",
  display: "swap",
});

const outfit = Outfit({
  subsets: ["latin"],
  weight: "700",
  variable: "--font-outfit",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Pizza Café POS",
  description: "Pizza Café Restaurant Management System",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${anton.variable} ${nunito.variable} ${outfit.variable}`}
    >
      <body
        className={`${nunito.className} bg-[#FFF8EE] text-[#242424] antialiased`}
      >
        <ClerkProvider>
          {children}
        </ClerkProvider>
      </body>
    </html>
  );
}