import { authorize } from "@/lib/server/access";
import { scan } from "@/lib/server/door";
import { parseBody, route } from "@/lib/server/http";
import { scanSchema } from "@/lib/schemas";

export const POST = route(async (request, { slug }) => {
  const access = await authorize(request, slug, "door");
  return scan(access, await parseBody(request, scanSchema));
});
