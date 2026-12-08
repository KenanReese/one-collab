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
  title: "One Collab (OC) — The social app where booking is safe.",
  description:
    "Post your work, build a following, chat with clients, and lock payments in escrow until both of you scan in at the meetup. Discover and get paid — safely.",
  openGraph: {
    title: "One Collab (OC) — The social app where booking is safe.",
    description:
      "Portfolios, DMs, and a calendar — with escrow-protected bookings, QR check-in, and dispute protection built in. For photographers, studios, promoters, barbers, trainers, DJs and more.",
    siteName: "One Collab",
    type: "website",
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
    icon: "/oc-favicon.svg",
    shortcut: "/oc-favicon.svg",
    apple: "/oc-favicon.svg",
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
