import type { Metadata } from "next";
import { Page } from "@/components/shell";
import { Join } from "./view";

export const metadata: Metadata = { title: "Open an access link", robots: { index: false } };
export default function JoinPage() {
  return <Page><Join /></Page>;
}
