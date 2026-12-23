import { timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { getAllowedUserEmails } from "@/server/lib/env";

export type AuthorizedUserResult =
  | { ok: true; email: string }
  | { ok: false; response: NextResponse };

export async function requireAuthorizedUser(): Promise<AuthorizedUserResult> {
  const session = await auth();
  const email = session?.user?.email?.trim().toLowerCase();

  let allowedEmails: string[];
  try {
    allowedEmails = getAllowedUserEmails();
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Server authentication is not configured." },
        { status: 500 },
      ),
    };
  }

  if (!email || !allowedEmails.includes(email)) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  return { ok: true, email };
}

export function verifyCronSecret(request: Request): NextResponse | null {
  const expectedSecret = process.env.CRON_SECRET;
  if (!expectedSecret) {
    return NextResponse.json(
      { error: "CRON_SECRET is not configured." },
      { status: 500 },
    );
  }

  const authHeader = request.headers.get("authorization") ?? "";
  const expectedHeader = `Bearer ${expectedSecret}`;

  const actualBuf = Buffer.from(authHeader, "utf8");
  const expectedBuf = Buffer.from(expectedHeader, "utf8");

  if (
    actualBuf.length !== expectedBuf.length ||
    !timingSafeEqual(actualBuf, expectedBuf)
  ) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return null;
}
