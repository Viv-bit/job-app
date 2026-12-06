import * as React from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function SettingsPage(): React.ReactElement {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">
          Manage your Master CV Markdown, target role filters, and read-only
          Gmail connection.
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Coming in Phases 3 &amp; 5</CardTitle>
          <CardDescription>
            Master CV editor, search profile preferences, and Gmail OAuth 2.0
            status.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          This view will connect to <code>GET/PUT /api/profile</code> and{" "}
          <code>GET /api/auth/gmail/connect</code>.
        </CardContent>
      </Card>
    </div>
  );
}
