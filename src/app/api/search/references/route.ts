import { researchReferences } from "@/lib/search/references.server";

export const dynamic = "force-static";

export function GET() {
  return Response.json(researchReferences());
}
