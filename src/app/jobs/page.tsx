import * as React from "react";
import { JobsWorkspace } from "@/components/jobs/jobs-workspace";

export default function JobsPage(): React.ReactElement {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Jobs &amp; CV Fit
        </h1>
        <p className="text-sm text-muted-foreground">
          Browse discovered roles, run cached Gemini CV gap analysis, and mark
          applications in one click.
        </p>
      </div>

      <JobsWorkspace />
    </div>
  );
}
