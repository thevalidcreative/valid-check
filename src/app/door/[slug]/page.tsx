import type { Metadata } from "next";
import { Door } from "./view";

export const metadata: Metadata = { title: "Door", robots: { index: false } };
export default async function DoorPage({ params }: PageProps<"/door/[slug]">) {
  return <Door slug={(await params).slug} />;
}
