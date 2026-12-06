import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb } from "@/server/db";

export async function GET(): Promise<NextResponse> {
  const timestamp = new Date().toISOString();

  if (!process.env.DATABASE_URL) {
    return NextResponse.json(
      {
        status: "degraded",
        database: "unconfigured",
        timestamp,
      },
      { status: 200 },
    );
  }

  try {
    const db = getDb();
    await db.execute(sql`select 1`);
    return NextResponse.json(
      {
        status: "ok",
        database: "connected",
        timestamp,
      },
      { status: 200 },
    );
  } catch {
    return NextResponse.json(
      {
        status: "error",
        database: "unreachable",
        timestamp,
      },
      { status: 503 },
    );
  }
}
