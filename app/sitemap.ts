import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: "https://backbiter.vercel.app", lastModified: new Date(), changeFrequency: "monthly", priority: 1 },
    { url: "https://backbiter.vercel.app/privacy", lastModified: new Date(), changeFrequency: "yearly", priority: 0.3 },
    { url: "https://backbiter.vercel.app/terms", lastModified: new Date(), changeFrequency: "yearly", priority: 0.3 }
  ];
}
