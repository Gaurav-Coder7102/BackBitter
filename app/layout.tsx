import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Backbiter — Read the room",
  description: "A fast, anonymous party game for the people you know best.",
  applicationName: "Backbiter",
  metadataBase: new URL(process.env.SITE_URL || "https://backbiter.vercel.app"),
};

export const viewport: Viewport = {
  themeColor: "#11110f",
  width: "device-width",
  initialScale: 1
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
