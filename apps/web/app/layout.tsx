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
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://one-collab.app"),
  title: "One Collab (OC) — The social app where booking is safe.",
  description:
    "Post your work, build a following, chat with clients, and lock payments in escrow until both of you scan in at the meetup. Discover and get paid — safely.",
  keywords: [
    "one collab",
    "onecollab",
    "collaboration app",
    "collabs",
    "escrow",
    "escrow for creators",
    "brand influencer collaboration",
    "safe booking app",
  ],
  alternates: {
    canonical: "/",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
      "max-video-preview": -1,
    },
  },
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION,
  },
  openGraph: {
    title: "One Collab (OC) — The social app where booking is safe.",
    description:
      "Portfolios, DMs, and a calendar — with escrow-protected bookings, QR check-in, and dispute protection built in. For photographers, studios, promoters, barbers, trainers, DJs and more.",
    siteName: "One Collab",
    type: "website",
    url: "/",
    images: [{ url: "/og.jpg", width: 1200, height: 630, alt: "One Collab — Book collabs. Lock deposits. Get paid safely." }],
  },
  twitter: {
    card: "summary_large_image",
    title: "One Collab (OC) — The social app where booking is safe.",
    description:
      "Discover creators, chat, book, and lock payment in escrow until you both scan in. Get discovered and get paid.",
    images: ["/og.jpg"],
  },
  icons: {
    icon: "/one-collab-logo.png",
    shortcut: "/one-collab-logo.png",
    apple: "/one-collab-logo.png",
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
