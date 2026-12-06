import * as React from "react";
import { Lock } from "lucide-react";
import { signIn } from "@/auth";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; callbackUrl?: string }>;
}): Promise<React.ReactElement> {
  const params = await searchParams;
  const callbackUrl = params.callbackUrl ?? "/";
  const hasAccessDenied = params.error === "AccessDenied";

  async function handleGoogleSignIn(): Promise<void> {
    "use server";
    await signIn("google", { redirectTo: callbackUrl });
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <Lock className="h-5 w-5" />
          </div>
          <CardTitle className="text-xl">Job Command</CardTitle>
          <CardDescription>
            Single-user personal workspace. Sign in with your authorized Google
            account to continue.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {hasAccessDenied ? (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              Access denied. Only the configured owner email address is allowed
              to sign in.
            </div>
          ) : null}

          <form action={handleGoogleSignIn}>
            <Button type="submit" className="w-full" size="lg">
              Continue with Google
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
