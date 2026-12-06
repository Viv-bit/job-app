import type { Metadata } from "next";
import * as React from "react";
import { auth, signOut } from "@/auth";
import { AppShell } from "@/components/layout/app-shell";
import { QueryProvider } from "@/components/layout/query-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: "Job Command — Personal Job Search & Application Tracker",
  description:
    "Automated job discovery, AI CV gap analysis, one-click application tracking, and Gmail reply monitoring.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>): Promise<React.ReactElement> {
  const session = await auth();

  async function handleSignOut(): Promise<void> {
    "use server";
    await signOut({ redirectTo: "/login" });
  }

  return (
    <html lang="en">
      <body className="antialiased">
        <QueryProvider>
          <AppShell
            userEmail={session?.user?.email}
            signOutAction={handleSignOut}
          >
            {children}
          </AppShell>
        </QueryProvider>
      </body>
    </html>
  );
}
