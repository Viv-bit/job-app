import * as React from "react";
import { ProfileSettings } from "@/components/settings/profile-settings";

export default function SettingsPage(): React.ReactElement {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">
          Configure your Master CV Markdown, target role discovery filters, and
          integrations.
        </p>
      </div>

      <ProfileSettings />
    </div>
  );
}
