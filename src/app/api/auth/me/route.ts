import { currentOrganizer } from "@/lib/server/auth";
import { schemaReady } from "@/lib/server/db";
import { emailConfig, googleConfig } from "@/lib/server/env";
import { route } from "@/lib/server/http";

export const GET = route(async (request) => {
  const o = await currentOrganizer(request);
  return {
    user: o && { id: o.id, email: o.email, name: o.name, picture: o.picture, hasPassword: !!o.passwordHash },
    google: !!googleConfig(),
    email: !!emailConfig(),
    upgraded: o ? await schemaReady() : undefined,
  };
});
