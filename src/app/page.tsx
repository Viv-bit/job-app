import * as React from "react";
import Link from "next/link";
import {
  Briefcase,
  Building2,
  CheckCircle2,
  Mail,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

interface KpiItem {
  label: string;
  value: string;
  helper: string;
  icon: React.ComponentType<{ className?: string }>;
}

const KPIS: KpiItem[] = [
  {
    label: "Discovered Jobs",
    value: "0",
    helper: "Synced from ATS & web search",
    icon: Briefcase,
  },
  {
    label: "High-Fit Matches",
    value: "0",
    helper: "CV fit score >= 80",
    icon: Sparkles,
  },
  {
    label: "Applied",
    value: "0",
    helper: "Tracked with Gmail monitoring",
    icon: CheckCircle2,
  },
  {
    label: "Active Interviews",
    value: "0",
    helper: "Assessment & interview stages",
    icon: Mail,
  },
];

export default function DashboardPage(): React.ReactElement {
  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Command Center
          </h1>
          <p className="text-sm text-muted-foreground">
            Discover roles, evaluate CV fit, track applications, and monitor
            recruiter replies.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/companies">
              <Building2 className="h-4 w-4" />
              Add Companies
            </Link>
          </Button>
          <Button asChild size="sm">
            <Link href="/jobs">
              <Briefcase className="h-4 w-4" />
              Browse Jobs
            </Link>
          </Button>
        </div>
      </div>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {KPIS.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Card key={kpi.label}>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  {kpi.label}
                </CardTitle>
                <Icon className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{kpi.value}</div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {kpi.helper}
                </p>
              </CardContent>
            </Card>
          );
        })}
      </section>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Phase 1 Foundation Ready</CardTitle>
              <CardDescription>
                Next.js App Router, Drizzle PostgreSQL schema, and single-user
                Auth.js protection are in place.
              </CardDescription>
            </div>
            <Badge variant="success">Phase 1</Badge>
          </div>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Upcoming phases will wire ATS scrapers &amp; company bulk ingestion
          (Phase 2), Gemini CV gap evaluation (Phase 3), Kanban/table tracker
          (Phase 4), and read-only Gmail reply sync (Phase 5).
        </CardContent>
      </Card>
    </div>
  );
}
