import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Providers } from "@/components/providers";

const appBaseUrl = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000");
  } catch {
    return new URL("http://localhost:3000");
  }
})();

export const metadata: Metadata = {
  metadataBase: appBaseUrl,
  title: {
    default: "CampusOne — Campus Operations Management",
    template: "%s | CampusOne",
  },
  description:
    "CampusOne for SDNB Vaishnav College for Women — One campus. Every operation. Real time.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/logo.svg", type: "image/svg+xml" },
    ],
    apple: [{ url: "/logo-192.png", sizes: "192x192", type: "image/png" }],
  },
  openGraph: {
    title: "CampusOne — Campus Operations Management",
    description:
      "CampusOne for SDNB Vaishnav College for Women — Real-time campus operations platform.",
    images: [
      {
        url: "/logo-512.png",
        width: 512,
        height: 512,
        alt: "CampusOne Logo",
      },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: "#0F2A4A",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning className="h-full">
      <body className="min-h-full flex flex-col">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
