import type { Metadata, Viewport } from "next";
import "@fontsource-variable/anuphan";
import "@fontsource/great-vibes/latin-400.css";
import "@fontsource/instrument-serif/latin-400.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Merry Christmas | Lucky Draw",
  description: "จับฉลากแลกของขวัญในงาน Merry Christmas พร้อมไฟรอบต้นคริสต์มาสและพลุฉลอง",
};

export const viewport: Viewport = { themeColor: "#081931" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="th" className="h-full antialiased">
      <body className="h-full overflow-hidden">{children}</body>
    </html>
  );
}
