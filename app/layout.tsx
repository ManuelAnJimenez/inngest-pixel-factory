import type { Metadata } from "next";
import "./styles.css";

export const metadata: Metadata = {
  title: "Pixel Factory — A very small order",
  description: "Twelve industrial machines, three inspectors and your signature, to deliver a single pixel. Powered by Inngest.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
