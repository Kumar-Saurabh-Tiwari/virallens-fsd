import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "DocuLens — Chat with your documents",
  description: "Find clear, citation-backed answers across your documents.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
