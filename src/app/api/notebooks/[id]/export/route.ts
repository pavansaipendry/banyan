import { NextRequest } from "next/server";
import { exportNotebook, exportMarkdown } from "@/lib/export";

export const runtime = "nodejs";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  const { id } = await params;
  const data = exportNotebook(id);
  if (!data) return Response.json({ error: "not found" }, { status: 404 });

  const format = req.nextUrl.searchParams.get("format") ?? "markdown";
  const slug = data.notebook.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40) || "notebook";
  if (format === "json") {
    return new Response(JSON.stringify(data, null, 2), {
      headers: {
        "Content-Type": "application/json",
        "Content-Disposition": `attachment; filename="${slug}.json"`,
      },
    });
  }
  return new Response(exportMarkdown(data), {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Content-Disposition": `attachment; filename="${slug}.md"`,
    },
  });
}
