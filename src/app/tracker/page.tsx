import * as React from "react";
import { TrackerWorkspace } from "@/components/tracker/tracker-workspace";

export default function TrackerPage(): React.ReactElement {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Application Tracker
        </h1>
        <p className="text-sm text-muted-foreground">
          Manage your active pipeline in Kanban or table view, inspect CV fit
          snapshots, and review synced recruiter emails.
        </p>
      </div>

      <TrackerWorkspace />
    </div>
  );
}
