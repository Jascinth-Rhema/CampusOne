"use client";

import * as React from "react";
import Papa from "papaparse";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import {
  Upload,
  Download,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  AlertCircle,
  FileSpreadsheet,
  RefreshCw,
} from "lucide-react";
import type { DatasetKey, UserRole } from "@/db/schema";
import {
  DATASET_CONFIGS,
  DATASET_KEYS,
  autoMapHeaders,
  canImportDataset,
  getDuplicateKey,
  validateMappedRow,
} from "@/lib/import-datasets";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const MAX_FILE_SIZE = 15 * 1024 * 1024; // 15 MB
const BATCH_SIZE = 500;

interface ImportErrorRow {
  rowNumber: number;
  identifier: string;
  reason: string;
}

export function BulkImportWizard({
  userRole,
  initialDataset,
  onCompleted,
}: {
  userRole: UserRole;
  initialDataset?: DatasetKey;
  onCompleted?: () => void;
}) {
  const allowedDatasets = React.useMemo(
    () => DATASET_KEYS.filter((k) => canImportDataset(userRole, k)),
    [userRole]
  );

  const [dataset, setDataset] = React.useState<DatasetKey>(
    initialDataset && allowedDatasets.includes(initialDataset)
      ? initialDataset
      : allowedDatasets[0] ?? "students"
  );
  const [step, setStep] = React.useState<1 | 2 | 3 | 4>(1);
  const [fileName, setFileName] = React.useState("");
  const [parseProgress, setParseProgress] = React.useState(0);
  const [parsing, setParsing] = React.useState(false);

  const [fileHeaders, setFileHeaders] = React.useState<string[]>([]);
  const [rawRows, setRawRows] = React.useState<Array<Record<string, string>>>([]);
  const [mapping, setMapping] = React.useState<Record<string, string>>({});

  // Mapped rows (all rows) & inline overrides on preview rows
  const [mappedRows, setMappedRows] = React.useState<Array<Record<string, string>>>([]);
  const [duplicateSet, setDuplicateSet] = React.useState<Set<number>>(new Set());
  const [duplicateMode, setDuplicateMode] = React.useState<"skip" | "update">("skip");

  // Batch import execution state
  const [importing, setImporting] = React.useState(false);
  const [importProgress, setImportProgress] = React.useState(0);
  const [summary, setSummary] = React.useState<{
    inserted: number;
    updated: number;
    skipped: number;
    failed: number;
    errors: ImportErrorRow[];
  } | null>(null);

  const cfg = DATASET_CONFIGS[dataset];

  function resetWizard() {
    setStep(1);
    setFileName("");
    setParseProgress(0);
    setFileHeaders([]);
    setRawRows([]);
    setMapping({});
    setMappedRows([]);
    setDuplicateSet(new Set());
    setImportProgress(0);
    setSummary(null);
  }

  function downloadTemplate() {
    const headers = cfg.columns.map((c) => c.label).join(",") + "\n";
    const blob = new Blob([headers], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${dataset}-template.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleFileSelect(file: File) {
    if (file.size > MAX_FILE_SIZE) {
      toast.error("File exceeds 15 MB limit");
      return;
    }
    const ext = file.name.split(".").pop()?.toLowerCase();
    if (!ext || !["csv", "xlsx", "xls"].includes(ext)) {
      toast.error("Please upload a .csv or .xlsx file");
      return;
    }

    setParsing(true);
    setParseProgress(15);
    setFileName(file.name);

    try {
      let headers: string[] = [];
      let rows: Array<Record<string, string>> = [];

      if (ext === "csv") {
        await new Promise<void>((resolve, reject) => {
          const parsedRows: Array<Record<string, string>> = [];
          const totalBytes = file.size || 1;
          Papa.parse<Record<string, unknown>>(file, {
            header: true,
            skipEmptyLines: true,
            chunkSize: 1024 * 256,
            chunk: (results, parser) => {
              if (headers.length === 0 && results.meta.fields) {
                headers = results.meta.fields.filter(Boolean);
              }
              for (const r of results.data) {
                const clean: Record<string, string> = {};
                for (const h of headers) {
                  clean[h] = r[h] === null || r[h] === undefined ? "" : String(r[h]).trim();
                }
                parsedRows.push(clean);
              }
              const pct = Math.min(95, Math.round((results.meta.cursor / totalBytes) * 100));
              setParseProgress(pct);
              if (parsedRows.length > 50000) {
                parser.abort();
                reject(new Error("Maximum 50,000 rows supported per upload"));
              }
            },
            complete: () => {
              rows = parsedRows;
              resolve();
            },
            error: (err) => reject(err),
          });
        });
      } else {
        setParseProgress(35);
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: "array" });
        const sheetName = wb.SheetNames[0];
        if (!sheetName) throw new Error("Workbook has no sheets");
        const sheet = wb.Sheets[sheetName];
        setParseProgress(65);
        const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
          defval: "",
          raw: false,
        });
        headers = json[0] ? Object.keys(json[0]) : [];
        rows = json.map((r) => {
          const clean: Record<string, string> = {};
          for (const h of headers) {
            clean[h] = r[h] === null || r[h] === undefined ? "" : String(r[h]).trim();
          }
          return clean;
        });
      }

      if (rows.length === 0 || headers.length === 0) {
        toast.error("File has no data rows or headers");
        return;
      }

      setParseProgress(100);
      setFileHeaders(headers);
      setRawRows(rows);
      setMapping(autoMapHeaders(headers, dataset));
      setStep(2);
      toast.success(`Loaded ${rows.length.toLocaleString()} rows from ${file.name}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to parse file");
    } finally {
      setParsing(false);
    }
  }

  async function buildMappedAndPreview() {
    // Check required columns are mapped
    const missing = cfg.columns
      .filter((c) => c.required && !mapping[c.key])
      .map((c) => c.label);
    if (missing.length > 0) {
      toast.error(`Please map required columns: ${missing.join(", ")}`);
      return;
    }

    const mapped = rawRows.map((raw) => {
      const out: Record<string, string> = {};
      for (const col of cfg.columns) {
        const src = mapping[col.key];
        out[col.key] = src ? (raw[src] ?? "").trim() : "";
      }
      return out;
    });

    setMappedRows(mapped);

    // Check duplicates on first 50 preview rows + in-file duplicates
    const previewSlice = mapped.slice(0, 50);
    const seen = new Set<string>();
    const localDups = new Set<number>();
    previewSlice.forEach((row, idx) => {
      const k = getDuplicateKey(dataset, row);
      if (k && seen.has(k)) localDups.add(idx);
      if (k) seen.add(k);
    });

    try {
      const res = await fetch("/api/import/preview-duplicates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dataset, rows: previewSlice }),
      });
      if (res.ok) {
        const data = await res.json();
        for (const i of data.duplicateIndices ?? []) localDups.add(i);
      }
    } catch {
      // ignore preview duplicate check error
    }

    setDuplicateSet(localDups);
    setStep(3);
  }

  const previewRows = mappedRows.slice(0, 50);
  const previewValidation = React.useMemo(() => {
    let valid = 0;
    let invalid = 0;
    let duplicates = 0;
    const rowErrors: Array<Record<string, string>> = [];

    previewRows.forEach((row, idx) => {
      const errs = validateMappedRow(dataset, row);
      rowErrors.push(errs);
      if (Object.keys(errs).length > 0) invalid++;
      else if (duplicateSet.has(idx)) duplicates++;
      else valid++;
    });

    return { valid, invalid, duplicates, rowErrors };
  }, [previewRows, dataset, duplicateSet]);

  function updatePreviewCell(rowIndex: number, colKey: string, val: string) {
    setMappedRows((prev) => {
      const next = [...prev];
      next[rowIndex] = { ...next[rowIndex], [colKey]: val };
      return next;
    });
  }

  async function runBatchedImport() {
    setImporting(true);
    setImportProgress(0);
    setStep(4);

    let batchId: string | null = null;
    let totalInserted = 0;
    let totalUpdated = 0;
    let totalSkipped = 0;
    let totalFailed = 0;
    const allErrors: ImportErrorRow[] = [];

    const totalChunks = Math.ceil(mappedRows.length / BATCH_SIZE);

    for (let c = 0; c < totalChunks; c++) {
      const start = c * BATCH_SIZE;
      const chunk = mappedRows.slice(start, start + BATCH_SIZE);
      const payload: {
        batchId: string | null;
        dataset: DatasetKey;
        fileName: string;
        duplicateMode: "skip" | "update";
        totalRows: number;
        rowOffset: number;
        isFirstBatch: boolean;
        isLastBatch: boolean;
        rows: Array<Record<string, string>>;
      } = {
        batchId,
        dataset,
        fileName,
        duplicateMode,
        totalRows: mappedRows.length,
        rowOffset: start,
        isFirstBatch: c === 0,
        isLastBatch: c === totalChunks - 1,
        rows: chunk,
      };

      type BatchResponse = {
        batchId: string;
        inserted: number;
        updated: number;
        skipped: number;
        failed: number;
        errors: ImportErrorRow[];
        error?: string;
      };
      let result: BatchResponse | null = null;

      // Retry failed batch once as required by SPEC.md
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const res: Response = await fetch("/api/import/batch", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
          const data: BatchResponse = await res.json();
          if (!res.ok) throw new Error(data.error || "Batch failed");
          result = data;
          break;
        } catch (err) {
          if (attempt === 1) {
            totalFailed += chunk.length;
            allErrors.push({
              rowNumber: start + 2,
              identifier: `Batch ${c + 1} (rows ${start + 1}-${start + chunk.length})`,
              reason: err instanceof Error ? err.message : "Batch failed after retry",
            });
          }
        }
      }

      if (result) {
        batchId = result.batchId;
        totalInserted += result.inserted;
        totalUpdated += result.updated;
        totalSkipped += result.skipped;
        totalFailed += result.failed;
        allErrors.push(...result.errors);
      }

      setImportProgress(Math.round(((c + 1) / totalChunks) * 100));
    }

    setSummary({
      inserted: totalInserted,
      updated: totalUpdated,
      skipped: totalSkipped,
      failed: totalFailed,
      errors: allErrors,
    });
    setImporting(false);
    toast.success(`Import finished: ${totalInserted} inserted, ${totalUpdated} updated`);
    onCompleted?.();
  }

  function downloadErrorReport() {
    if (!summary?.errors.length) return;
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [
      "row_number,identifier,reason",
      ...summary.errors.map((e) =>
        [e.rowNumber, e.identifier, e.reason].map(esc).join(",")
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${dataset}-import-errors.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      {/* Dataset selector & Template download */}
      <Card>
        <CardContent className="p-5 flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1.5 flex-1 max-w-md">
            <Label>Select Dataset to Import</Label>
            <Select
              value={dataset}
              onValueChange={(v) => {
                setDataset(v as DatasetKey);
                resetWizard();
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {allowedDatasets.map((k) => (
                  <SelectItem key={k} value={k}>
                    {DATASET_CONFIGS[k].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{cfg.description}</p>
          </div>
          <Button type="button" variant="outline" onClick={downloadTemplate}>
            <Download className="h-4 w-4" />
            Download Template ({cfg.label} CSV)
          </Button>
        </CardContent>
      </Card>

      {/* Stepper indicator */}
      <div className="grid grid-cols-4 gap-2 text-xs">
        {[
          { num: 1, label: "1. Upload CSV/XLSX" },
          { num: 2, label: "2. Map Columns" },
          { num: 3, label: "3. Validate Preview" },
          { num: 4, label: "4. Batch Import" },
        ].map((s) => (
          <div
            key={s.num}
            className={`rounded-xl border px-3 py-2 font-medium text-center ${
              step === s.num
                ? "border-primary bg-primary/10 text-primary"
                : step > s.num
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                : "border-border text-muted-foreground"
            }`}
          >
            {s.label}
          </div>
        ))}
      </div>

      {/* Step 1: Upload */}
      {step === 1 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5 text-primary" />
              Upload {cfg.label} File
            </CardTitle>
            <CardDescription>
              Supports .csv and .xlsx up to 15 MB (10,000+ rows). {cfg.uniqueDescription}.
              Dates accept DD-MM-YYYY and YYYY-MM-DD; times accept 12h and 24h.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-border bg-secondary/20 p-10 text-center cursor-pointer hover:border-primary/60 transition-colors">
              <Upload className="h-8 w-8 text-primary mb-2" />
              <p className="text-sm font-semibold">
                Click to choose a .csv or .xlsx file
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                Required columns:{" "}
                {cfg.columns
                  .filter((c) => c.required)
                  .map((c) => c.label)
                  .join(", ")}
              </p>
              <input
                type="file"
                accept=".csv,.xlsx,.xls"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleFileSelect(f);
                }}
              />
            </label>

            {parsing && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span>Parsing {fileName}...</span>
                  <span>{parseProgress}%</span>
                </div>
                <div className="h-2 w-full rounded-full bg-secondary overflow-hidden">
                  <div
                    className="h-full campus-gradient transition-all"
                    style={{ width: `${parseProgress}%` }}
                  />
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Step 2: Column Mapping */}
      {step === 2 && (
        <Card>
          <CardHeader>
            <CardTitle>Map Columns</CardTitle>
            <CardDescription>
              Loaded {rawRows.length.toLocaleString()} rows from {fileName}. Auto-detected headers can be adjusted below.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid sm:grid-cols-2 gap-3">
              {cfg.columns.map((col) => (
                <div
                  key={col.key}
                  className="rounded-xl border border-border p-3 space-y-1.5"
                >
                  <Label className="text-xs font-semibold flex items-center gap-1.5">
                    <span>{col.label}</span>
                    {col.required && <span className="text-red-500">*</span>}
                  </Label>
                  <Select
                    value={mapping[col.key] || "__NONE__"}
                    onValueChange={(v) =>
                      setMapping((prev) => ({
                        ...prev,
                        [col.key]: v === "__NONE__" ? "" : v,
                      }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Ignore column" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__NONE__">— Ignore / Empty —</SelectItem>
                      {fileHeaders.map((h) => (
                        <SelectItem key={h} value={h}>
                          {h}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ))}
            </div>
            <div className="flex justify-between pt-2">
              <Button type="button" variant="outline" onClick={resetWizard}>
                <ArrowLeft className="h-4 w-4" />
                Back
              </Button>
              <Button type="button" onClick={buildMappedAndPreview}>
                Validate &amp; Preview First 50 Rows
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 3: Preview & Inline Fix */}
      {step === 3 && (
        <Card>
          <CardHeader>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle>Preview &amp; Fix Rows (First 50 of {mappedRows.length.toLocaleString()})</CardTitle>
                <CardDescription>
                  Click any red cell to fix it inline before importing in batches of 500.
                </CardDescription>
              </div>
              <div className="flex flex-wrap gap-2">
                <Badge variant="green">Valid: {previewValidation.valid}</Badge>
                <Badge variant="red">Invalid: {previewValidation.invalid}</Badge>
                <Badge variant="amber">Duplicates: {previewValidation.duplicates}</Badge>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="overflow-x-auto max-h-[420px] rounded-xl border border-border">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-muted text-muted-foreground border-b border-border z-10">
                  <tr>
                    <th className="px-2.5 py-2 text-left">#</th>
                    {cfg.columns.map((c) => (
                      <th key={c.key} className="px-2.5 py-2 text-left whitespace-nowrap">
                        {c.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {previewRows.map((row, rIdx) => {
                    const errs = previewValidation.rowErrors[rIdx] ?? {};
                    const isDup = duplicateSet.has(rIdx);
                    return (
                      <tr
                        key={rIdx}
                        className={isDup ? "bg-amber-50/40 dark:bg-amber-950/20" : ""}
                      >
                        <td className="px-2.5 py-1.5 text-muted-foreground whitespace-nowrap">
                          {rIdx + 1}
                          {isDup && (
                            <span className="ml-1 text-[10px] text-amber-600 font-semibold">
                              DUP
                            </span>
                          )}
                        </td>
                        {cfg.columns.map((c) => {
                          const cellErr = errs[c.key];
                          return (
                            <td
                              key={c.key}
                              className={`p-1 min-w-[130px] ${
                                cellErr ? "bg-red-50 dark:bg-red-950/40" : ""
                              }`}
                            >
                              <Input
                                value={row[c.key] ?? ""}
                                onChange={(e) =>
                                  updatePreviewCell(rIdx, c.key, e.target.value)
                                }
                                className={`h-7 text-xs px-2 ${
                                  cellErr
                                    ? "border-red-500 text-red-700 dark:text-red-300"
                                    : "border-transparent bg-transparent focus:border-input focus:bg-background"
                                }`}
                              />
                              {cellErr && (
                                <p className="mt-0.5 px-1 text-[10px] font-medium text-red-600">
                                  {cellErr}
                                </p>
                              )}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-border bg-secondary/30 p-4">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Duplicate Handling</Label>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant={duplicateMode === "skip" ? "default" : "outline"}
                    onClick={() => setDuplicateMode("skip")}
                  >
                    Skip duplicates
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={duplicateMode === "update" ? "default" : "outline"}
                    onClick={() => setDuplicateMode("update")}
                  >
                    Update existing
                  </Button>
                </div>
              </div>
              <div className="flex gap-2">
                <Button type="button" variant="outline" onClick={() => setStep(2)}>
                  <ArrowLeft className="h-4 w-4" />
                  Mapping
                </Button>
                <Button type="button" onClick={runBatchedImport}>
                  Start Import ({mappedRows.length.toLocaleString()} rows)
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 4: Progress & Summary */}
      {step === 4 && (
        <Card>
          <CardHeader>
            <CardTitle>
              {importing ? "Importing in Batches of 500..." : "Import Summary"}
            </CardTitle>
            <CardDescription>
              {fileName} → {cfg.label}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-1.5">
              <div className="flex justify-between text-xs font-medium">
                <span>Batch Progress</span>
                <span>{importProgress}%</span>
              </div>
              <div className="h-3 w-full rounded-full bg-secondary overflow-hidden">
                <div
                  className="h-full campus-gradient transition-all"
                  style={{ width: `${importProgress}%` }}
                />
              </div>
            </div>

            {summary && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 dark:bg-emerald-950/20 p-3.5">
                    <p className="text-xs text-muted-foreground">Inserted</p>
                    <p className="text-2xl font-bold text-emerald-700 dark:text-emerald-300">
                      {summary.inserted}
                    </p>
                  </div>
                  <div className="rounded-xl border border-blue-200 bg-blue-50/50 dark:bg-blue-950/20 p-3.5">
                    <p className="text-xs text-muted-foreground">Updated</p>
                    <p className="text-2xl font-bold text-blue-700 dark:text-blue-300">
                      {summary.updated}
                    </p>
                  </div>
                  <div className="rounded-xl border border-amber-200 bg-amber-50/50 dark:bg-amber-950/20 p-3.5">
                    <p className="text-xs text-muted-foreground">Skipped</p>
                    <p className="text-2xl font-bold text-amber-700 dark:text-amber-300">
                      {summary.skipped}
                    </p>
                  </div>
                  <div className="rounded-xl border border-red-200 bg-red-50/50 dark:bg-red-950/20 p-3.5">
                    <p className="text-xs text-muted-foreground">Failed</p>
                    <p className="text-2xl font-bold text-red-700 dark:text-red-300">
                      {summary.failed}
                    </p>
                  </div>
                </div>

                {summary.errors.length > 0 ? (
                  <div className="rounded-xl border border-red-200 bg-red-50/40 dark:bg-red-950/20 p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-red-700 dark:text-red-300 flex items-center gap-1.5">
                        <AlertCircle className="h-4 w-4" />
                        {summary.errors.length} row error(s)
                      </p>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={downloadErrorReport}
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download Error Report CSV
                      </Button>
                    </div>
                    <div className="max-h-36 overflow-y-auto text-xs space-y-1 text-muted-foreground">
                      {summary.errors.slice(0, 20).map((e, i) => (
                        <p key={i}>
                          Row {e.rowNumber} ({e.identifier}): {e.reason}
                        </p>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-300 font-medium">
                    <CheckCircle2 className="h-4 w-4" />
                    All rows processed with zero errors!
                  </p>
                )}

                <Button type="button" variant="outline" onClick={resetWizard}>
                  <RefreshCw className="h-4 w-4" />
                  Import Another File
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
