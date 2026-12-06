import * as React from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function JobsPage(): React.ReactElement {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Jobs &amp; CV Fit
        </h1>
        <p className="text-sm text-muted-foreground">
          Filter discovered roles and run cached Gemini CV-to-JD gap analysis.
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Coming in Phase 3</CardTitle>
          <CardDescription>
            Split-pane discovery feed, JD viewer, CV rewrite recommendations,
            and sticky Mark Applied CTA.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          This view will connect to <code>GET /api/jobs</code> and{" "}
          <code>POST /api/jobs/[id]/evaluate</code>.
        </CardContent>
      </Card>
    </div>
  );
}
