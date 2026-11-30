import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: "One Collab (OC) — Book collabs. Lock deposits. Get paid safely.",
  description:
    "One Collab protects both sides of a booking: lock a deposit in escrow, set a schedule, scan in together, and the payment releases automatically.",
  openGraph: {
    title: "One Collab (OC) — Book collabs. Lock deposits. Get paid safely.",
    description:
      "Escrow-protected bookings for photographers, studios, promoters, barbers, trainers, DJs and more. Scan in together and the payment releases automatically.",
    siteName: "One Collab",
    type: "website",
    images: [{ url: "/og.jpg", width: 1200, height: 630, alt: "One Collab — Book collabs. Lock deposits. Get paid safely." }],
  },
  twitter: {
    card: "summary_large_image",
    title: "One Collab (OC) — Book collabs. Lock deposits. Get paid safely.",
    description:
      "Escrow-protected bookings: lock the deposit, scan in together, get paid automatically.",
    images: ["/og.jpg"],
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
