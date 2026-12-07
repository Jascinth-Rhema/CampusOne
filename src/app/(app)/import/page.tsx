"use client";

import * as React from "react";
import { FileSpreadsheet } from "lucide-react";
import type { DatasetKey, UserRole } from "@/db/schema";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BulkImportWizard } from "@/components/import/bulk-import-wizard";
import { MasterDataBrowser } from "@/components/import/master-data-browser";
import { ImportHistoryPanel } from "@/components/import/import-history-panel";

export default function ImportPage() {
  const [role, setRole] = React.useState<UserRole | null>(null);
  const [tab, setTab] = React.useState<"data" | "wizard" | "history">("data");
  const [wizardDataset, setWizardDataset] = React.useState<DatasetKey | undefined>();
  const [refreshSignal, setRefreshSignal] = React.useState(0);

  React.useEffect(() => {
    fetch("/api/me")
      .then((r) => r.json())
      .then((d) => {
        if (d?.user?.role) setRole(d.user.role);
      });
  }, []);

  if (!role) {
    return (
      <div className="p-8 text-center text-sm text-muted-foreground">
        Loading bulk import &amp; master data...
      </div>
    );
  }

  const canImport = ["SUPER_ADMIN", "CAMPUS_ADMIN", "SECURITY"].includes(role);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <FileSpreadsheet className="h-6 w-6 text-primary" />
          Master Data &amp; Bulk Import
        </h1>
        <p className="text-sm text-muted-foreground">
          {role === "HOD"
            ? "Department-scoped master data records with search, filters, and CSV export"
            : "Manage Departments, Students, Staff, Latecomers, Classrooms, Halls & Timetables manually or via 10,000+ row CSV/Excel import"}
        </p>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
        <TabsList>
          <TabsTrigger value="data">Master Data</TabsTrigger>
          {canImport && <TabsTrigger value="wizard">Bulk Import Wizard</TabsTrigger>}
          {canImport && <TabsTrigger value="history">Import History</TabsTrigger>}
        </TabsList>

        <TabsContent value="data">
          <MasterDataBrowser
            userRole={role}
            refreshSignal={refreshSignal}
            onGoToImport={(ds) => {
              setWizardDataset(ds);
              setTab("wizard");
            }}
          />
        </TabsContent>

        {canImport && (
          <TabsContent value="wizard">
            <BulkImportWizard
              userRole={role}
              initialDataset={wizardDataset}
              onCompleted={() => setRefreshSignal((s) => s + 1)}
            />
          </TabsContent>
        )}

        {canImport && (
          <TabsContent value="history">
            <ImportHistoryPanel
              onUndone={() => setRefreshSignal((s) => s + 1)}
            />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
