import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "https://one-collab.app";

  const pages = [
    "",
    "/collaboration",
    "/collabs",
    "/escrow",
    "/login",
    "/signup",
    "/dashboard",
  ];
  const now = new Date();

  return pages.map((path) => ({
    url: `${siteUrl}${path}`,
    lastModified: now,
    changeFrequency: path === "" ? "weekly" : "monthly",
    priority: path === "" ? 1 : 0.7,
  }));
}

