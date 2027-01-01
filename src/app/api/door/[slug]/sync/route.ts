import { authorize } from "@/lib/server/access";
import { scan, type ScanResult } from "@/lib/server/door";
import { parseBody, route } from "@/lib/server/http";
import { syncSchema } from "@/lib/schemas";

/** Scans made offline, oldest first. Each carries its own id, so a retry is harmless. */
export const POST = route(async (request, { slug }) => {
  const access = await authorize(request, slug, "door");
  const { scans } = await parseBody(request, syncSchema);
  const results: (ScanResult & { clientId?: string })[] = [];
  for (const item of scans) results.push({ clientId: item.clientId, ...(await scan(access, item)) });
  return { results };
});
