import { NextResponse } from "next/server";
import { listCompaniesWithCounts } from "@/server/db/queries/companies";
import { requireAuthorizedUser } from "@/server/lib/auth-guard";

export async function GET(): Promise<NextResponse> {
  const authResult = await requireAuthorizedUser();
  if (!authResult.ok) {
    return authResult.response;
  }

  try {
    const companies = await listCompaniesWithCounts();
    return NextResponse.json({ companies });
  } catch {
    return NextResponse.json(
      { error: "Failed to load companies." },
      { status: 500 },
    );
  }
}
