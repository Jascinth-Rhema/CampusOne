"use client";

import * as React from "react";
import { toast } from "sonner";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { addCampusOnePdfHeader } from "@/lib/pdf-brand";
import {
  Grid3X3,
  Plus,
  Trash2,
  Printer,
  Download,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmptyState } from "@/components/ui/empty-state";
import type { ExamBenchAssignment, ExamDepartmentRange } from "@/db/schema";

interface ExamSeatingChartRow {
  id: string;
  title: string;
  roomName: string;
  totalBenches: number;
  columns: number;
  seatsPerBench: number;
  departmentRanges: ExamDepartmentRange[];
  grid: ExamBenchAssignment[];
  createdAt: string;
}

const DEPT_COLORS = [
  "bg-[#F6E9EE] text-[#7A1F3D] border-[#7A1F3D]/30 dark:bg-[#E58AA6]/15 dark:text-[#E58AA6] dark:border-[#E58AA6]/35",
  "bg-[#FBF5DD] text-[#1F1A1D] border-[#C9A227]/60 dark:bg-[#E3C04A]/20 dark:text-[#E3C04A] dark:border-[#E3C04A]/40",
  "bg-stone-200/70 text-stone-800 border-stone-300 dark:bg-stone-800 dark:text-stone-200 dark:border-stone-700",
  "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/30",
];

export function ExamSeatingPanel() {
  const [charts, setCharts] = React.useState<ExamSeatingChartRow[]>([]);
  const [activeChart, setActiveChart] = React.useState<ExamSeatingChartRow | null>(
    null
  );
  const [title, setTitle] = React.useState("");
  const [roomName, setRoomName] = React.useState("");
  const [totalBenches, setTotalBenches] = React.useState("18");
  const [columns, setColumns] = React.useState("3");
  const [seatsPerBench, setSeatsPerBench] = React.useState("3");
  const [ranges, setRanges] = React.useState<ExamDepartmentRange[]>([
    { department: "", startRoll: "", endRoll: "" },
    { department: "", startRoll: "", endRoll: "" },
  ]);
  const [generating, setGenerating] = React.useState(false);

  const loadCharts = React.useCallback(async () => {
    const res = await fetch("/api/exam-seating", { cache: "no-store" });
    if (res.ok) {
      const json = await res.json();
      const list = (json.charts ?? []) as ExamSeatingChartRow[];
      setCharts(list);
      if (!activeChart && list.length > 0) setActiveChart(list[0]);
    }
  }, [activeChart]);

  React.useEffect(() => {
    const t = setTimeout(() => void loadCharts(), 0);
    return () => clearTimeout(t);
  }, [loadCharts]);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    const validRanges = ranges.filter(
      (r) => r.department.trim() && r.startRoll.trim() && r.endRoll.trim()
    );
    if (validRanges.length === 0) {
      toast.error("Add at least one department with roll number range");
      return;
    }

    setGenerating(true);
    try {
      const res = await fetch("/api/exam-seating", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim() || `${roomName.trim()} Exam Seating`,
          roomName: roomName.trim(),
          totalBenches: Number(totalBenches),
          columns: Number(columns),
          seatsPerBench: Math.min(4, Math.max(1, Number(seatsPerBench))),
          departmentRanges: validRanges,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Failed to generate seating chart");
        return;
      }
      toast.success(
        `Generated chart: ${json.stats.assignedCount} students assigned across ${json.chart.totalBenches} benches`
      );
      setActiveChart(json.chart);
      await loadCharts();
    } finally {
      setGenerating(false);
    }
  }

  async function exportSeatingPdf(chart: ExamSeatingChartRow) {
    const doc = new jsPDF({ orientation: "landscape" });
    const startY = await addCampusOnePdfHeader(
      doc,
      `${chart.title} — Room ${chart.roomName}`,
      `Benches: ${chart.totalBenches} | Columns: ${chart.columns} | Seats/Bench: ${chart.seatsPerBench}`
    );

    const rows: string[][] = [];
    const maxRow = Math.max(...chart.grid.map((b) => b.row), 1);
    for (let r = 1; r <= maxRow; r++) {
      const rowCells: string[] = [`Row ${r}`];
      for (let c = 1; c <= chart.columns; c++) {
        const bench = chart.grid.find((b) => b.row === r && b.col === c);
        if (!bench) {
          rowCells.push("-");
        } else if (bench.seats.length === 0) {
          rowCells.push(`B${bench.benchNumber}: Empty`);
        } else {
          rowCells.push(
            `B${bench.benchNumber}\n` +
              bench.seats
                .map((s) => `${s.rollNumber} (${s.department})`)
                .join("\n")
          );
        }
      }
      rows.push(rowCells);
    }

    const head = [
      "Row",
      ...Array.from({ length: chart.columns }, (_, i) => `Column ${i + 1}`),
    ];

    autoTable(doc, {
      startY: startY + 2,
      head: [head],
      body: rows,
      styles: { fontSize: 8, cellPadding: 3 },
      headStyles: { fillColor: [122, 31, 61] },
    });
    doc.save(`exam-seating-${chart.roomName.replace(/\s+/g, "-")}.pdf`);
    toast.success("Downloaded seating chart PDF");
  }

  async function deleteChart(id: string) {
    const res = await fetch(`/api/exam-seating?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) {
      toast.success("Seating chart deleted");
      if (activeChart?.id === id) setActiveChart(null);
      await loadCharts();
    }
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Grid3X3 className="h-5 w-5 text-primary" />
              Generate Exam Seating
            </CardTitle>
            <CardDescription>
              Auto-mixes students from up to 4 departments per bench, ordered by roll number.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleGenerate} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Exam / Chart Title</Label>
                  <Input
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Mid-Sem Exam"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Room Number / Name</Label>
                  <Input
                    required
                    value={roomName}
                    onChange={(e) => setRoomName(e.target.value)}
                    placeholder="e.g. Hall A-204"
                  />
                </div>
              </div>

              <div className="grid gap-3 grid-cols-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Benches</Label>
                  <Input
                    type="number"
                    min={1}
                    max={500}
                    required
                    value={totalBenches}
                    onChange={(e) => setTotalBenches(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Columns (def 3)</Label>
                  <Input
                    type="number"
                    min={1}
                    max={8}
                    required
                    value={columns}
                    onChange={(e) => setColumns(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Seats / Bench (max 4)</Label>
                  <Input
                    type="number"
                    min={1}
                    max={4}
                    required
                    value={seatsPerBench}
                    onChange={(e) => setSeatsPerBench(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label className="text-xs">Department Roll Ranges</Label>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setRanges((prev) => [
                        ...prev,
                        { department: "", startRoll: "", endRoll: "" },
                      ])
                    }
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Dept
                  </Button>
                </div>

                {ranges.map((r, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-10 gap-1.5 items-center"
                  >
                    <Input
                      className="col-span-3"
                      placeholder="Dept (CSE)"
                      value={r.department}
                      onChange={(e) => {
                        const next = [...ranges];
                        next[idx] = { ...r, department: e.target.value };
                        setRanges(next);
                      }}
                    />
                    <Input
                      className="col-span-3 font-mono text-xs"
                      placeholder="Start (22CS001)"
                      value={r.startRoll}
                      onChange={(e) => {
                        const next = [...ranges];
                        next[idx] = { ...r, startRoll: e.target.value };
                        setRanges(next);
                      }}
                    />
                    <Input
                      className="col-span-3 font-mono text-xs"
                      placeholder="End (22CS020)"
                      value={r.endRoll}
                      onChange={(e) => {
                        const next = [...ranges];
                        next[idx] = { ...r, endRoll: e.target.value };
                        setRanges(next);
                      }}
                    />
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="col-span-1 text-red-600"
                      disabled={ranges.length <= 1}
                      onClick={() =>
                        setRanges((prev) => prev.filter((_, i) => i !== idx))
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
              </div>

              <Button type="submit" className="w-full" disabled={generating}>
                {generating ? "Generating..." : "Auto-Generate Seating Chart"}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Chart Grid Preview */}
        <Card className="lg:col-span-7">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>
                {activeChart
                  ? `${activeChart.title} — ${activeChart.roomName}`
                  : "Seating Grid Preview"}
              </CardTitle>
              {activeChart && (
                <CardDescription>
                  {activeChart.totalBenches} benches • {activeChart.columns} columns •{" "}
                  {activeChart.departmentRanges.map((d) => d.department).join(", ")}
                </CardDescription>
              )}
            </div>
            {activeChart && (
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => window.print()}
                >
                  <Printer className="h-4 w-4" />
                  Print
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => exportSeatingPdf(activeChart)}
                >
                  <Download className="h-4 w-4" />
                  Export PDF
                </Button>
              </div>
            )}
          </CardHeader>
          <CardContent>
            {!activeChart ? (
              <EmptyState
                icon={<Grid3X3 className="h-7 w-7" />}
                title="No exam seating charts generated yet"
                description="Enter room benches, columns, departments, and roll ranges on the left to auto-generate a mixed-department chart."
              />
            ) : (
              <div className="space-y-4">
                <div
                  className="grid gap-3"
                  style={{
                    gridTemplateColumns: `repeat(${activeChart.columns}, minmax(0, 1fr))`,
                  }}
                >
                  {activeChart.grid.map((bench) => (
                    <div
                      key={bench.benchNumber}
                      className="rounded-xl border border-border bg-card p-2.5 space-y-1.5"
                    >
                      <p className="text-[11px] font-bold text-muted-foreground">
                        Bench {bench.benchNumber}
                      </p>
                      {bench.seats.length === 0 ? (
                        <p className="text-[11px] text-muted-foreground italic">
                          Empty
                        </p>
                      ) : (
                        <div className="space-y-1">
                          {bench.seats.map((seat, sIdx) => (
                            <div
                              key={seat.seatIndex}
                              className={`rounded-lg border px-2 py-1 text-[11px] flex items-center justify-between ${
                                DEPT_COLORS[sIdx % DEPT_COLORS.length]
                              }`}
                            >
                              <span className="font-mono font-bold">
                                {seat.rollNumber}
                              </span>
                              <span className="font-medium">{seat.department}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {charts.length > 1 && (
                  <div className="pt-3 border-t border-border space-y-2">
                    <p className="text-xs font-semibold text-muted-foreground">
                      Saved Seating Charts
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {charts.map((c) => (
                        <div key={c.id} className="inline-flex items-center gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant={activeChart.id === c.id ? "default" : "outline"}
                            onClick={() => setActiveChart(c)}
                          >
                            {c.roomName}: {c.title}
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8 text-red-600"
                            onClick={() => deleteChart(c.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
