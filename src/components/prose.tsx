import type { ReactNode } from "react";
import { Page } from "@/components/shell";

export function Prose({ title, children }: { title: string; children: ReactNode }) {
  return <Page><article className="grid max-w-[42rem] gap-4 [&_h2]:mt-5 [&_li]:ml-5 [&_li]:list-disc [&_ul]:grid [&_ul]:gap-2"><h1 className="mb-2">{title}</h1>{children}</article></Page>;
}
