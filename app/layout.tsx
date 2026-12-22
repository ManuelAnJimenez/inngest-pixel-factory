import type { Metadata } from "next";
import "./styles.css";

export const metadata: Metadata = {
  title: "Pixel Factory — One pixel. Twelve machines.",
  description: "A ridiculous twelve-station industrial workflow to manufacture exactly one pixel, powered by Inngest.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
