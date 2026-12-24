import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuthorizedUser } from "@/server/lib/auth-guard";
import {
  compileLatexToDocx,
  compileLatexToPdf,
} from "@/server/services/cv/latex-export";

export const runtime = "nodejs";

const exportRequestSchema = z.object({
  latex: z.string().trim().min(10, "LaTeX content is empty.").max(150_000),
  format: z.enum(["pdf", "docx"]),
  fileName: z.string().trim().max(120).optional(),
});

function sanitizeFileName(raw: string | undefined, ext: string): string {
  const base = (raw ?? "tailored-cv")
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);

  return `${base || "tailored-cv"}.${ext}`;
}

export async function POST(request: Request): Promise<NextResponse> {
  const authResult = await requireAuthorizedUser();
  if (!authResult.ok) {
    return authResult.response;
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON payload." },
      { status: 400 },
    );
  }

  const parsed = exportRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid export request." },
      { status: 400 },
    );
  }

  const { latex, format, fileName } = parsed.data;
  const safeName = sanitizeFileName(fileName, format);

  try {
    if (format === "pdf") {
      const pdfBytes = await compileLatexToPdf(latex);
      return new NextResponse(Buffer.from(pdfBytes), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${safeName}"`,
          "Cache-Control": "no-store",
        },
      });
    }

    const docxBuffer = await compileLatexToDocx(latex);
    return new NextResponse(new Uint8Array(docxBuffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "Content-Disposition": `attachment; filename="${safeName}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json(
      { error: `Failed to generate ${format.toUpperCase()} file.` },
      { status: 500 },
    );
  }
}
