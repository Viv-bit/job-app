import * as React from "react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export default function CompaniesPage(): React.ReactElement {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Companies</h1>
        <p className="text-sm text-muted-foreground">
          Bulk-ingest target companies and automatically probe Greenhouse,
          Lever, and Ashby endpoints.
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Coming in Phase 2</CardTitle>
          <CardDescription>
            CSV / multi-line company uploader and ATS status table.
          </CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          This view will connect to <code>POST /api/companies/bulk</code> and{" "}
          <code>GET /api/companies</code>.
        </CardContent>
      </Card>
    </div>
  );
}
