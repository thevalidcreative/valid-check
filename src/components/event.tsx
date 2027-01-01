"use client";

import { useQuery } from "@tanstack/react-query";
import { useParams } from "next/navigation";
import { useState } from "react";
import { Check as Tick, Copy } from "lucide-react";
import { Button } from "@/components/ui";
import { api } from "@/lib/client";
import type { EventAccess } from "@/lib/types";

/** The event named in the address bar. Every tab shares one cached copy. */
export function useEvent() {
  const { slug } = useParams<{ slug: string }>();
  const query = useQuery({ queryKey: ["event", slug], queryFn: () => api<EventAccess>(`/events/${slug}`) });
  return { slug, query, access: query.data };
}

export function CopyButton({ text, label = "Copy link", look }: { text: string; label?: string; look?: "main" | "line" | "bare" }) {
  const [state, setState] = useState<"" | "done" | "failed">("");
  return (
    <Button
      look={look}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setState("done");
        } catch {
          setState("failed");
        }
        setTimeout(() => setState(""), 2500);
      }}
    >
      {state === "done" ? <Tick className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      <span aria-live="polite">{state === "done" ? "Copied" : state === "failed" ? "Select and copy it instead" : label}</span>
    </Button>
  );
}
