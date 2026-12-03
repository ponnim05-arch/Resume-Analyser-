import { z } from "zod";
import { ExportFormatSchema } from "@/lib/schemas/api";
import { requireUser } from "@/lib/server/auth/guards";
import { json, route } from "@/lib/server/http";
import { exportProjectResume } from "@/lib/server/services";

export const maxDuration = 60;

type Context = { params: Promise<{ id: string }> };

const BodySchema = z.object({ format: ExportFormatSchema });

/** Generate, validate and store a DOCX/PDF export of the latest saved version. */
export const POST = route(async (request: Request, context: Context) => {
  const user = await requireUser();
  const { id } = await context.params;
  const { format } = BodySchema.parse(await request.json());
  const result = await exportProjectResume(user.id, id, format);
  return json({ export: result }, 201);
});
