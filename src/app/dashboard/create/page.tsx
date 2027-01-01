"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { EventForm, blankEvent } from "@/components/event-form";
import { useMe } from "@/components/shell";
import { api } from "@/lib/client";
import type { EventDetail } from "@/lib/types";

export default function CreatePage() {
  const router = useRouter();
  const client = useQueryClient();
  const me = useMe();
  const [initial] = useState(blankEvent);
  return (
    <div className="grid gap-8">
      <h1>New event</h1>
      <EventForm
        create
        initial={initial}
        upgraded={me.data?.upgraded !== false}
        emailReady={!!me.data?.email}
        submitLabel="Create event"
        onSubmit={async (values) => {
          const event = await api<EventDetail>("/events", { body: values });
          client.invalidateQueries({ queryKey: ["events"] });
          router.push(`/dashboard/events/${event.slug}`);
        }}
      />
    </div>
  );
}
