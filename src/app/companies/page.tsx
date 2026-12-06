import * as React from "react";
import { CompaniesTable } from "@/components/companies/companies-table";
import { CompanyIngestion } from "@/components/companies/company-ingestion";

export default function CompaniesPage(): React.ReactElement {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Companies</h1>
        <p className="text-sm text-muted-foreground">
          Bulk-ingest target companies, auto-detect Greenhouse/Lever/Ashby job
          boards, and trigger role discovery.
        </p>
      </div>

      <CompanyIngestion />
      <CompaniesTable />
    </div>
  );
}
