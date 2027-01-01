import type { Metadata } from "next";
import { Suspense } from "react";
import { Page } from "@/components/shell";
import { AuthForm } from "./form";

export const metadata: Metadata = { title: "Sign in" };
export default function AuthPage() {
  return <Page><Suspense><AuthForm /></Suspense></Page>;
}
