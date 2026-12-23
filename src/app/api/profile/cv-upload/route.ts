import { NextResponse } from "next/server";
import { requireAuthorizedUser } from "@/server/lib/auth-guard";
import {
  CvExtractionError,
  extractCvTextFromFile,
} from "@/server/services/cv/extract";

export const runtime = "nodejs";

export async function POST(request: Request): Promise<NextResponse> {
  const authResult = await requireAuthorizedUser();
  if (!authResult.ok) {
    return authResult.response;
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Expected multipart/form-data upload." },
      { status: 400 },
    );
  }

  const fileEntry = formData.get("file");
  if (!(fileEntry instanceof File)) {
    return NextResponse.json(
      { error: "Please attach a CV file (.pdf, .docx, .md, or .txt)." },
      { status: 400 },
    );
  }

  try {
    const result = await extractCvTextFromFile(fileEntry);
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof CvExtractionError) {
      return NextResponse.json(
        { error: error.message },
        { status: error.statusCode },
      );
    }

    return NextResponse.json(
      { error: "Failed to extract text from the uploaded CV." },
      { status: 500 },
    );
  }
}
