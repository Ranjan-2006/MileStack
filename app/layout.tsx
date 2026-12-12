import type { Metadata } from "next";

import { Navbar } from "@/components/site/navbar";
import { NavbarVisibility } from "@/components/site/navbar-visibility";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://milestack.dev"),
  title: "MileStack.dev — Code & Design Escrow",
  description:
    "Milestone-based escrow for freelancers and clients. Funds locked on deposit, released on verified delivery — GitHub PRs, Figma approvals, or manual review.",
  icons: {
    icon: "/logo-mark.png",
    apple: "/logo-mark.png",
  },
  openGraph: {
    title: "MileStack.dev — Code & Design Escrow",
    description:
      "Milestone-based escrow for freelancers and clients. Funds locked on deposit, released on verified delivery.",
    url: "https://milestack.dev",
    siteName: "MileStack.dev",
    images: [
      {
        url: "/opengraph-image.png",
        width: 1200,
        height: 630,
        alt: "MileStack.dev logo",
      },
    ],
    locale: "en_US",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "MileStack.dev — Code & Design Escrow",
    description:
      "Milestone-based escrow for freelancers and clients, with verified delivery and smooth release.",
    images: ["/opengraph-image.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-background font-sans text-foreground">
        <NavbarVisibility>
          <Navbar />
        </NavbarVisibility>
        {children}
      </body>
    </html>
  );
}
