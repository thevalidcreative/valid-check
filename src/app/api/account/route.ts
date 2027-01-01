import { z } from "zod";
import { requireOrganizer } from "@/lib/server/auth";
import { prisma } from "@/lib/server/db";
import { parseBody, route } from "@/lib/server/http";
import { nameField } from "@/lib/schemas";

export const PATCH = route(async (request) => {
  const organizer = await requireOrganizer(request);
  const { name } = await parseBody(request, z.object({ name: nameField }));
  await prisma.organizer.update({ where: { id: organizer.id }, data: { name } });
  return { name };
});
