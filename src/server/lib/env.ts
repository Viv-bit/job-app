import { z } from "zod";

const serverEnvSchema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  AUTH_SECRET: z.string().min(1, "AUTH_SECRET is required"),
  AUTH_GOOGLE_ID: z.string().min(1, "AUTH_GOOGLE_ID is required"),
  AUTH_GOOGLE_SECRET: z.string().min(1, "AUTH_GOOGLE_SECRET is required"),
  ALLOWED_USER_EMAIL: z
    .string()
    .min(1, "ALLOWED_USER_EMAIL must contain at least one valid email")
    .refine(
      (value) => {
        const emails = value
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean);
        return (
          emails.length > 0 &&
          emails.every((item) => z.string().email().safeParse(item).success)
        );
      },
      "ALLOWED_USER_EMAIL must be one or more comma-separated valid emails",
    ),
  NEXT_PUBLIC_APP_URL: z.string().url().optional().default("http://localhost:3000"),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().optional().default("gemini-3.5-flash-lite"),
  TAVILY_API_KEY: z.string().optional(),
  GMAIL_CLIENT_ID: z.string().optional(),
  GMAIL_CLIENT_SECRET: z.string().optional(),
  GMAIL_REDIRECT_URI: z.string().url().optional(),
  ENCRYPTION_KEY: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/, "ENCRYPTION_KEY must be a 64-character hex string (32 bytes)")
    .optional(),
  CRON_SECRET: z.string().optional(),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cachedEnv: ServerEnv | null = null;

export function getServerEnv(): ServerEnv {
  if (cachedEnv) {
    return cachedEnv;
  }

  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid server environment configuration: ${formatted}`);
  }

  cachedEnv = parsed.data;
  return cachedEnv;
}

export function getAllowedUserEmails(): string[] {
  const raw = process.env.ALLOWED_USER_EMAIL ?? "";
  const emails = raw
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

  if (emails.length === 0) {
    throw new Error("ALLOWED_USER_EMAIL environment variable is not configured.");
  }

  return Array.from(new Set(emails));
}

export function getAllowedUserEmail(): string {
  const [primary] = getAllowedUserEmails();
  if (!primary) {
    throw new Error("ALLOWED_USER_EMAIL environment variable is not configured.");
  }
  return primary;
}

export function isEmailAllowed(email: string | null | undefined): boolean {
  if (!email) {
    return false;
  }

  try {
    const normalized = email.trim().toLowerCase();
    return getAllowedUserEmails().includes(normalized);
  } catch {
    return false;
  }
}
