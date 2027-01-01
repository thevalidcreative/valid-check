import type { Metadata } from "next";
import { Kiosk } from "./view";

export const metadata: Metadata = { title: "Check in", robots: { index: false } };
export default async function KioskPage({ params }: PageProps<"/kiosk/[slug]">) {
  return <Kiosk slug={(await params).slug} />;
}
