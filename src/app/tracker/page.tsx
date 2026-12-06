import * as React from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function TrackerPage(): React.ReactElement {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          Application Tracker
        </h1>
        <p className="text-sm text-muted-foreground">
          Track applications across Applied, Assessment, Interviewing, Offer,
          and Rejected stages.
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Coming in Phase 4</CardTitle>
          <CardDescription>
            Toggleable Kanban board and data table with application detail
            drawer and email timeline.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          This view will connect to <code>PATCH /api/jobs/[id]/status</code>.
        </CardContent>
      </Card>
    </div>
  );
}
