import type { Metadata } from "next";
import "./styles.css";

export const metadata: Metadata = {
  title: "Bureau of the Boop | Permit No. 001",
  description: "A wildly over-engineered government department that authorizes one tiny rubber duck squeak.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
