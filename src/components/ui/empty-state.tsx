import * as React from "react";
import Link from "next/link";
import { Plus, Upload, Inbox } from "lucide-react";
import { Button } from "./button";

export function EmptyState({
  icon,
  title,
  description,
  onAdd,
  addHref,
  addLabel = "Add",
  importHref,
  onImport,
  importLabel = "Import CSV",
}: {
  icon?: React.ReactNode;
  title: string;
  description: string;
  onAdd?: () => void;
  addHref?: string;
  addLabel?: string;
  importHref?: string;
  onImport?: () => void;
  importLabel?: string;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card/50 px-6 py-12 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl campus-gradient-soft text-primary">
        {icon ?? <Inbox className="h-7 w-7" />}
      </div>
      <h3 className="text-base font-semibold text-foreground">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-muted-foreground">{description}</p>
      {(onAdd || addHref || importHref || onImport) && (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          {onAdd && (
            <Button onClick={onAdd}>
              <Plus className="h-4 w-4" />
              {addLabel}
            </Button>
          )}
          {addHref && (
            <Button asChild>
              <Link href={addHref}>
                <Plus className="h-4 w-4" />
                {addLabel}
              </Link>
            </Button>
          )}
          {onImport && (
            <Button variant="outline" onClick={onImport}>
              <Upload className="h-4 w-4" />
              {importLabel}
            </Button>
          )}
          {importHref && (
            <Button variant="outline" asChild>
              <Link href={importHref}>
                <Upload className="h-4 w-4" />
                {importLabel}
              </Link>
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
