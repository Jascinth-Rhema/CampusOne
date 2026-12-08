"use client";

import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import JSZip from "jszip";
import {
  ArrowLeft,
  Calendar,
  MapPin,
  Copy,
  Share2,
  RefreshCw,
  QrCode,
  FileSpreadsheet,
  FileText,
  Award,
  MessageSquare,
  Download,
  FolderArchive,
  CheckCircle2,
  XCircle,
  ExternalLink,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/ui/status-badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { QrCodeDisplay } from "@/components/ui/qr-code-display";
import { QrScannerDialog } from "@/components/qr-scanner-dialog";
import {
  DEFAULT_FEEDBACK_TOPICS,
  DEFAULT_OPEN_QUESTIONS,
  DEFAULT_RATING_QUESTIONS,
} from "@/lib/events";
import { renderCertificatePdfBlob } from "@/lib/certificate-pdf";
import { addCampusOnePdfHeader } from "@/lib/pdf-brand";
import type { CertificateTemplateConfig, TeamMemberInfo } from "@/db/schema";

interface HallAvailItem {
  id: string;
  hallName: string;
  block: string;
  capacity: number;
  isAvailableForRange: boolean;
}

interface EventDetailPayload {
  event: {
    id: string;
    title: string;
    description: string;
    type: string;
    department: string;
    date: string;
    startTime: string;
    endTime: string;
    expectedParticipants: number;
    participationMode: "individual" | "team";
    teamSizeMin: number;
    teamSizeMax: number;
    organiserName: string;
    organiserContact: string;
    status: "PENDING" | "APPROVED" | "REJECTED" | "CLOSED";
    decisionReason: string | null;
    hallId: string | null;
    hallName: string | null;
    registrationFormSlug: string | null;
    registrationFormUrl: string | null;
    googleRegFormId: string | null;
    googleRegResponderUri: string | null;
    googleRegEditUrl: string | null;
    googleRegError: string | null;
    googleFbFormId: string | null;
    googleFbResponderUri: string | null;
    googleFbEditUrl: string | null;
    googleFbError: string | null;
    lastSyncedAt?: string | null;
    certificateTemplate: CertificateTemplateConfig;
  };
  eventHasEnded: boolean;
  isOrganiserOrManager: boolean;
  googleStatus: { googleConnected: boolean; setupNote: string };
  registrations: Array<{
    id: string;
    name: string;
    rollNumber: string;
    department: string;
    year: string;
    email: string;
    phone: string;
    teamName: string | null;
    teamSize: number;
    teamMembers: TeamMemberInfo[];
    qrToken: string;
    attendanceStatus: "REGISTERED" | "PRESENT" | "ABSENT";
  }>;
  stats: {
    totalRegistered: number;
    presentCount: number;
    absentCount: number;
    departmentBreakdown: Array<{
      department: string;
      registered: number;
      present: number;
      absent: number;
    }>;
  };
  feedbackForm: {
    id: string;
    slug: string;
    formUrl: string;
    topics: string[];
    sentToCount: number;
  } | null;
  feedbackAnalytics: {
    responseCount: number;
    averageRating: number;
    responses: Array<{
      id: string;
      respondentName: string | null;
      overallRating: number;
      comments: string | null;
      createdAt: string;
    }>;
  } | null;
  certificates: Array<{
    id: string;
    certificateCode: string;
    participantName: string;
    rollNumber: string;
    department: string;
    eventTitle: string;
    eventDate: string;
    templateSnapshot: CertificateTemplateConfig;
  }>;
}

export function EventDetailPanel({
  eventId,
  onBack,
}: {
  eventId: string;
  onBack: () => void;
}) {
  const [detail, setDetail] = React.useState<EventDetailPayload | null>(null);
  const [halls, setHalls] = React.useState<HallAvailItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [scannerOpen, setScannerOpen] = React.useState(false);
  const [attToken, setAttToken] = React.useState("");

  // Feedback customization state
  const [fbTopicsText, setFbTopicsText] = React.useState(
    DEFAULT_FEEDBACK_TOPICS.join("\n")
  );
  const [fbRatingText, setFbRatingText] = React.useState(
    DEFAULT_RATING_QUESTIONS.join("\n")
  );
  const [fbOpenText, setFbOpenText] = React.useState(
    DEFAULT_OPEN_QUESTIONS.join("\n")
  );
  const [sendingFeedback, setSendingFeedback] = React.useState(false);

  // Certificate template state
  const [template, setTemplate] = React.useState<CertificateTemplateConfig>({
    title: "Certificate of Participation",
    signatory1Name: "Event Coordinator",
    signatory1Title: "Coordinator",
    signatory2Name: "Head of Department",
    signatory2Title: "HOD",
    logoText: "CampusOne",
    sealText: "VERIFIED",
    themeColor: "#7A1F3D",
  });
  const [generatingCerts, setGeneratingCerts] = React.useState(false);
  const [zipLoading, setZipLoading] = React.useState(false);

  const loadDetail = React.useCallback(async () => {
    try {
      const res = await fetch(`/api/events/${eventId}`, { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as EventDetailPayload;
        setDetail(json);
        if (json.event.certificateTemplate) {
          setTemplate(json.event.certificateTemplate);
        }
        const hRes = await fetch(
          `/api/halls?date=${encodeURIComponent(
            json.event.date
          )}&startTime=${encodeURIComponent(
            json.event.startTime
          )}&endTime=${encodeURIComponent(json.event.endTime)}`,
          { cache: "no-store" }
        );
        if (hRes.ok) {
          setHalls((await hRes.json()).halls ?? []);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  React.useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  async function patchEvent(payload: Record<string, unknown>, successMsg: string) {
    const res = await fetch(`/api/events/${eventId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error || "Action failed");
      return;
    }
    if (json.syncResult) {
      const sr = json.syncResult as {
        skippedReason?: string;
        errors?: string[];
        newRegistrations?: number;
        newFeedback?: number;
      };
      if (sr.errors?.length) {
        toast.warning(`Sync completed with note: ${sr.errors[0]}`);
      } else if (sr.skippedReason) {
        toast.info(sr.skippedReason);
      } else {
        toast.success(
          `Synced ${sr.newRegistrations ?? 0} new registrations, ${sr.newFeedback ?? 0} feedback`
        );
      }
    } else {
      toast.success(successMsg);
    }
    await loadDetail();
  }

  async function markAttendance(tokenOrRoll: string) {
    if (!tokenOrRoll.trim()) return;
    const res = await fetch(`/api/events/${eventId}/attendance`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ qrToken: tokenOrRoll.trim() }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error || "Attendance scan failed");
      return;
    }
    toast.success(json.message);
    setAttToken("");
    await loadDetail();
  }

  async function generateAndSendFeedback(e: React.FormEvent) {
    e.preventDefault();
    setSendingFeedback(true);
    try {
      const res = await fetch(`/api/events/${eventId}/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          topics: fbTopicsText.split("\n").map((s) => s.trim()).filter(Boolean),
          ratingQuestions: fbRatingText
            .split("\n")
            .map((s) => s.trim())
            .filter(Boolean),
          openQuestions: fbOpenText
            .split("\n")
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Failed to generate feedback form");
        return;
      }
      toast.success(
        `Feedback form generated and sent to ${json.sentToPresentCount} present participant(s)`
      );
      await loadDetail();
    } finally {
      setSendingFeedback(false);
    }
  }

  async function handleGenerateCertificates() {
    setGeneratingCerts(true);
    try {
      const res = await fetch(`/api/events/${eventId}/certificates`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ template }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Failed to generate certificates");
        return;
      }
      toast.success(`Generated ${json.generatedCount} certificate(s)`);
      await loadDetail();
    } finally {
      setGeneratingCerts(false);
    }
  }

  async function downloadSingleCert(
    cert: EventDetailPayload["certificates"][number]
  ) {
    const blob = await renderCertificatePdfBlob({
      certificateCode: cert.certificateCode,
      participantName: cert.participantName,
      rollNumber: cert.rollNumber,
      department: cert.department,
      eventTitle: cert.eventTitle,
      eventDate: cert.eventDate,
      template: cert.templateSnapshot,
      verifyBaseUrl: window.location.origin,
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${cert.rollNumber}-${cert.certificateCode}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function downloadBulkZip() {
    if (!detail?.certificates.length) return;
    setZipLoading(true);
    try {
      const zip = new JSZip();
      for (const cert of detail.certificates) {
        const blob = await renderCertificatePdfBlob({
          certificateCode: cert.certificateCode,
          participantName: cert.participantName,
          rollNumber: cert.rollNumber,
          department: cert.department,
          eventTitle: cert.eventTitle,
          eventDate: cert.eventDate,
          template: cert.templateSnapshot,
          verifyBaseUrl: window.location.origin,
        });
        zip.file(`${cert.rollNumber}-${cert.certificateCode}.pdf`, blob);
      }
      const zipBlob = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `certificates-${detail.event.title.replace(/\s+/g, "-")}.zip`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Downloaded bulk ZIP of certificates");
    } finally {
      setZipLoading(false);
    }
  }

  function exportParticipantsExcel() {
    if (!detail?.registrations.length) {
      toast.error("No registrations to export");
      return;
    }
    const rows = detail.registrations.map((r) => ({
      Name: r.name,
      "Roll Number": r.rollNumber,
      Department: r.department,
      Year: r.year,
      Email: r.email,
      Phone: r.phone,
      "Team Name": r.teamName ?? "",
      "Team Size": r.teamSize,
      "Team Members": r.teamMembers
        .map((m) => `${m.name} (${m.rollNumber}, ${m.department})`)
        .join("; "),
      Attendance: r.attendanceStatus,
      "QR Token": r.qrToken,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Participants");
    XLSX.writeFile(wb, `${detail.event.title.replace(/\s+/g, "-")}-participants.xlsx`);
  }

  async function exportAttendancePdf() {
    if (!detail) return;
    const doc = new jsPDF();
    const startY = await addCampusOnePdfHeader(
      doc,
      `${detail.event.title} — Attendance Report`,
      `Date: ${detail.event.date} | Registered: ${detail.stats.totalRegistered} | Present: ${detail.stats.presentCount} | Absent: ${detail.stats.absentCount}`
    );
    autoTable(doc, {
      startY: startY + 2,
      head: [["Name", "Roll No", "Department", "Year", "Team", "Attendance"]],
      body: detail.registrations.map((r) => [
        r.name,
        r.rollNumber,
        r.department,
        r.year,
        r.teamName || "Individual",
        r.attendanceStatus,
      ]),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [122, 31, 61] },
    });
    doc.save(`${detail.event.title.replace(/\s+/g, "-")}-attendance.pdf`);
  }

  if (loading || !detail) {
    return <p className="text-sm text-muted-foreground">Loading event...</p>;
  }

  const { event, isOrganiserOrManager, stats } = detail;
  const fullFormUrl =
    typeof window !== "undefined" && event.registrationFormUrl
      ? `${window.location.origin}${event.registrationFormUrl}`
      : event.registrationFormUrl || "";

  const fullFeedbackUrl =
    typeof window !== "undefined" && detail.feedbackForm?.formUrl
      ? `${window.location.origin}${detail.feedbackForm.formUrl}`
      : detail.feedbackForm?.formUrl || "";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" size="sm" onClick={onBack}>
          <ArrowLeft className="h-4 w-4" />
          Back to All Events
        </Button>
        <StatusBadge status={event.status} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-xl">{event.title}</CardTitle>
          <CardDescription>
            {event.type} • {event.department} • Organiser: {event.organiserName} (
            {event.organiserContact})
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p>{event.description}</p>
          <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-1">
              <Calendar className="h-3.5 w-3.5" />
              {event.date} • {event.startTime}–{event.endTime}
            </span>
            <span className="flex items-center gap-1">
              <MapPin className="h-3.5 w-3.5" />
              Venue: {event.hallName || "Not booked yet"}
            </span>
            <span>
              Mode: {event.participationMode}
              {event.participationMode === "team"
                ? ` (${event.teamSizeMin}–${event.teamSizeMax})`
                : ""}
            </span>
          </div>
          {event.decisionReason && (
            <p className="text-xs text-red-600 font-medium">
              Decision note: {event.decisionReason}
            </p>
          )}
        </CardContent>
      </Card>

      <Tabs defaultValue={isOrganiserOrManager ? "venue" : "certs"}>
        <TabsList>
          {isOrganiserOrManager && <TabsTrigger value="venue">Venue &amp; Registration Form</TabsTrigger>}
          {isOrganiserOrManager && (
            <TabsTrigger value="participants">
              Participants ({stats.totalRegistered})
            </TabsTrigger>
          )}
          {isOrganiserOrManager && <TabsTrigger value="attendance">QR Attendance</TabsTrigger>}
          {isOrganiserOrManager && <TabsTrigger value="feedback">Feedback Form</TabsTrigger>}
          <TabsTrigger value="certs">
            Certificates ({detail.certificates.length})
          </TabsTrigger>
        </TabsList>

        {/* VENUE & REGISTRATION FORM */}
        {isOrganiserOrManager && (
          <TabsContent value="venue" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Venue Booking ({event.date} • {event.startTime}–{event.endTime})
                </CardTitle>
                <CardDescription>
                  Select any FREE hall below to reserve it for this event.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {halls.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    No halls found in master data yet.
                  </p>
                ) : (
                  halls.map((h) => (
                    <div
                      key={h.id}
                      className={`rounded-xl border p-3.5 space-y-2 ${
                        event.hallId === h.id
                          ? "border-primary bg-primary/5"
                          : "border-border"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-sm">{h.hallName}</p>
                          <p className="text-xs text-muted-foreground">
                            {h.block} • Cap {h.capacity}
                          </p>
                        </div>
                        <StatusBadge
                          status={h.isAvailableForRange ? "FREE" : "BUSY"}
                          label={h.isAvailableForRange ? "Free" : "Already booked"}
                        />
                      </div>
                      <Button
                        size="sm"
                        className="w-full"
                        variant={event.hallId === h.id ? "secondary" : "outline"}
                        disabled={!h.isAvailableForRange || event.hallId === h.id}
                        onClick={() =>
                          patchEvent(
                            { action: "book_hall", hallId: h.id },
                            `Booked ${h.hallName}`
                          )
                        }
                      >
                        {event.hallId === h.id ? "Booked Venue" : "Book This Hall"}
                      </Button>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">
                      Online Registration Forms &amp; QR Share
                    </CardTitle>
                    <CardDescription>
                      {event.googleRegResponderUri
                        ? "Google Form (open registration with roll-number check on sync) and CampusOne built-in student-only form are both active."
                        : event.googleRegError || detail.googleStatus.setupNote}
                    </CardDescription>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      patchEvent(
                        { action: "sync_responses" },
                        "Synced registration responses"
                      )
                    }
                  >
                    <RefreshCw className="h-4 w-4" />
                    Sync now
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-6">
                {!event.registrationFormSlug ? (
                  <p className="text-sm text-muted-foreground">
                    Registration form is automatically generated once the HOD approves this event.
                  </p>
                ) : (
                  <>
                    {event.googleRegResponderUri && (
                      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4">
                        <div className="flex flex-col md:flex-row items-center gap-6">
                          <QrCodeDisplay
                            value={event.googleRegResponderUri}
                            size={140}
                            label="Google Form QR"
                            downloadName={`google-reg-qr-${event.registrationFormSlug}`}
                          />
                          <div className="flex-1 space-y-2.5 w-full">
                            <div className="flex flex-wrap items-center gap-2">
                              <Label className="text-emerald-700 dark:text-emerald-300 font-semibold">
                                Open registration (Google Form)
                              </Label>
                              {event.lastSyncedAt && (
                                <span className="text-[11px] text-muted-foreground">
                                  Last synced: {new Date(event.lastSyncedAt).toLocaleString()}
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground">
                              Anyone with the link can submit; roll numbers are validated against the student roster on every 5-minute or manual sync.
                            </p>
                            <div className="flex gap-2">
                              <Input
                                readOnly
                                value={event.googleRegResponderUri}
                                className="font-mono text-xs"
                              />
                              <Button
                                type="button"
                                variant="outline"
                                onClick={() => {
                                  navigator.clipboard?.writeText(event.googleRegResponderUri!);
                                  toast.success("Copied Google Form link");
                                }}
                              >
                                <Copy className="h-4 w-4" />
                                Copy
                              </Button>
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <Button type="button" size="sm" asChild>
                                <a
                                  href={event.googleRegResponderUri}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  <ExternalLink className="h-4 w-4" />
                                  Open registration
                                </a>
                              </Button>
                              {event.googleRegEditUrl && (
                                <Button type="button" variant="outline" size="sm" asChild>
                                  <a
                                    href={event.googleRegEditUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                  >
                                    <ExternalLink className="h-4 w-4" />
                                    Edit Google Form
                                  </a>
                                </Button>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="flex flex-col md:flex-row items-center gap-6">
                      <QrCodeDisplay
                        value={fullFormUrl}
                        size={150}
                        label="Built-in Form QR"
                        downloadName={`reg-qr-${event.registrationFormSlug}`}
                      />
                      <div className="flex-1 space-y-3 w-full">
                        <div>
                          <Label>Built-in Registration Form (Logged-in Eligible Students Only)</Label>
                          <p className="text-xs text-muted-foreground">
                            Requires active CampusOne student sign-in before submission.
                          </p>
                        </div>
                        <div className="flex gap-2">
                          <Input readOnly value={fullFormUrl} className="font-mono text-xs" />
                          <Button
                            type="button"
                            variant="outline"
                            onClick={() => {
                              navigator.clipboard?.writeText(fullFormUrl);
                              toast.success("Copied registration link");
                            }}
                          >
                            <Copy className="h-4 w-4" />
                            Copy
                          </Button>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              window.open(
                                `https://wa.me/?text=${encodeURIComponent(
                                  `Register for ${event.title} (${event.date}): ${fullFormUrl}`
                                )}`,
                                "_blank"
                              )
                            }
                          >
                            <Share2 className="h-4 w-4" />
                            WhatsApp Share
                          </Button>
                          <Button type="button" variant="outline" size="sm" asChild>
                            <Link href={event.registrationFormUrl!} target="_blank">
                              <ExternalLink className="h-4 w-4" />
                              Open Built-in Form
                            </Link>
                          </Button>
                        </div>
                      </div>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        )}

        {/* PARTICIPANTS */}
        {isOrganiserOrManager && (
          <TabsContent value="participants" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-3 text-sm">
                <span>
                  Total: <strong>{stats.totalRegistered}</strong>
                </span>
                <span className="text-emerald-600">
                  Present: <strong>{stats.presentCount}</strong>
                </span>
                <span className="text-red-600">
                  Absent: <strong>{stats.absentCount}</strong>
                </span>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={exportParticipantsExcel}>
                  <FileSpreadsheet className="h-4 w-4" />
                  Excel Export
                </Button>
                <Button size="sm" onClick={exportAttendancePdf}>
                  <FileText className="h-4 w-4" />
                  Attendance PDF
                </Button>
              </div>
            </div>

            {stats.departmentBreakdown.length > 0 && (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">Department-wise Counts</CardTitle>
                </CardHeader>
                <CardContent className="flex flex-wrap gap-2">
                  {stats.departmentBreakdown.map((d) => (
                    <div
                      key={d.department}
                      className="rounded-xl border border-border px-3 py-1.5 text-xs"
                    >
                      <strong>{d.department}:</strong> {d.registered} reg •{" "}
                      <span className="text-emerald-600">{d.present} P</span> /{" "}
                      <span className="text-red-600">{d.absent} A</span>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            <Card>
              <CardContent className="p-0 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border bg-muted/40 text-left text-xs text-muted-foreground">
                      <th className="p-3">Participant</th>
                      <th className="p-3">Dept &amp; Year</th>
                      <th className="p-3">Team / Members</th>
                      <th className="p-3">Attendance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.registrations.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="p-6 text-center text-xs text-muted-foreground"
                        >
                          No registrations yet. Share the form link or QR code above.
                        </td>
                      </tr>
                    ) : (
                      detail.registrations.map((r) => (
                        <tr key={r.id} className="border-b border-border/60">
                          <td className="p-3">
                            <p className="font-semibold">{r.name}</p>
                            <p className="text-xs font-mono text-muted-foreground">
                              {r.rollNumber} • {r.email}
                            </p>
                          </td>
                          <td className="p-3 text-xs">
                            {r.department} • Yr {r.year}
                          </td>
                          <td className="p-3 text-xs">
                            {r.teamName ? (
                              <div>
                                <p className="font-semibold">
                                  {r.teamName} ({r.teamSize})
                                </p>
                                <p className="text-muted-foreground">
                                  {r.teamMembers
                                    .map((m) => `${m.name} (${m.rollNumber})`)
                                    .join(", ")}
                                </p>
                              </div>
                            ) : (
                              "Individual"
                            )}
                          </td>
                          <td className="p-3">
                            <StatusBadge
                              status={
                                r.attendanceStatus === "PRESENT"
                                  ? "PRESENT"
                                  : r.attendanceStatus === "ABSENT"
                                  ? "ABSENT"
                                  : "PENDING"
                              }
                              label={r.attendanceStatus}
                            />
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          </TabsContent>
        )}

        {/* QR ATTENDANCE */}
        {isOrganiserOrManager && (
          <TabsContent value="attendance">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">QR Attendance Check-In</CardTitle>
                <CardDescription>
                  Scan each participant&apos;s personal QR code to mark Present. Closing the event marks remaining registered participants Absent.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  <Input
                    value={attToken}
                    onChange={(e) => setAttToken(e.target.value)}
                    placeholder="Enter EVQR-... token or Roll Number"
                    className="max-w-sm font-mono text-xs"
                  />
                  <Button type="button" onClick={() => markAttendance(attToken)}>
                    <CheckCircle2 className="h-4 w-4" />
                    Mark Present
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setScannerOpen(true)}
                  >
                    <QrCode className="h-4 w-4" />
                    Camera Scan QR
                  </Button>
                </div>

                {event.status === "APPROVED" && (
                  <div className="pt-3 border-t border-border flex items-center justify-between gap-3">
                    <p className="text-xs text-muted-foreground">
                      Ready to finalize attendance and send summary notification?
                    </p>
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      onClick={() =>
                        patchEvent(
                          { action: "close_event" },
                          "Event closed and remaining participants marked Absent"
                        )
                      }
                    >
                      <XCircle className="h-4 w-4" />
                      Close Event &amp; Mark Absent
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        )}

        {/* FEEDBACK FORM & ANALYTICS */}
        {isOrganiserOrManager && (
          <TabsContent value="feedback" className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-primary" />
                  Customize &amp; Send Feedback Form
                </CardTitle>
                <CardDescription>
                  Customize topics, rating questions, and open questions (smart defaults prefilled), then generate and send the link to all PRESENT participants.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={generateAndSendFeedback} className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Topics (one per line)</Label>
                      <Textarea
                        rows={4}
                        value={fbTopicsText}
                        onChange={(e) => setFbTopicsText(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Rating Questions (1–5)</Label>
                      <Textarea
                        rows={4}
                        value={fbRatingText}
                        onChange={(e) => setFbRatingText(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Open Questions</Label>
                      <Textarea
                        rows={4}
                        value={fbOpenText}
                        onChange={(e) => setFbOpenText(e.target.value)}
                      />
                    </div>
                  </div>
                  <Button type="submit" disabled={sendingFeedback}>
                    {sendingFeedback
                      ? "Generating..."
                      : "Generate Feedback Form & Send to Present Participants"}
                  </Button>
                </form>
              </CardContent>
            </Card>

            {(event.googleFbFormId || event.googleFbError) && (
              <Card>
                <CardHeader>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="text-base">Google Feedback Form</CardTitle>
                    {event.googleFbFormId && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          patchEvent({ action: "sync_responses" }, "Synced Google feedback")
                        }
                      >
                        <RefreshCw className="h-4 w-4" />
                        Sync now
                      </Button>
                    )}
                  </div>
                  <CardDescription>
                    {event.googleFbFormId
                      ? detail.eventHasEnded
                        ? "Event has ended — Google Feedback link is published below."
                        : `Google Feedback Form is ready. Its public responder link unlocks automatically after the event ends (${event.date} ${event.endTime}).`
                      : `Using built-in feedback form (${event.googleFbError}).`}
                  </CardDescription>
                </CardHeader>
                {event.googleFbFormId && (
                  <CardContent className="space-y-3">
                    {detail.eventHasEnded && event.googleFbResponderUri ? (
                      <div className="flex flex-col sm:flex-row items-center gap-4">
                        <QrCodeDisplay
                          value={event.googleFbResponderUri}
                          size={130}
                          label="Google Feedback QR"
                        />
                        <div className="space-y-2 flex-1 w-full">
                          <div className="flex gap-2">
                            <Input
                              readOnly
                              value={event.googleFbResponderUri}
                              className="font-mono text-xs"
                            />
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => {
                                navigator.clipboard?.writeText(event.googleFbResponderUri!);
                                toast.success("Copied Google feedback link");
                              }}
                            >
                              Copy
                            </Button>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <Button type="button" size="sm" asChild>
                              <a
                                href={event.googleFbResponderUri}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                <ExternalLink className="h-4 w-4" />
                                Open Google Feedback
                              </a>
                            </Button>
                            {event.googleFbEditUrl && (
                              <Button type="button" size="sm" variant="outline" asChild>
                                <a
                                  href={event.googleFbEditUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  Edit Google Form
                                </a>
                              </Button>
                            )}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs">
                        <span>
                          Responder link stays hidden until the event ends or is closed.
                        </span>
                        {event.googleFbEditUrl && (
                          <Button type="button" size="sm" variant="outline" asChild>
                            <a
                              href={event.googleFbEditUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <ExternalLink className="h-4 w-4" />
                              Edit Google Feedback Form
                            </a>
                          </Button>
                        )}
                      </div>
                    )}
                  </CardContent>
                )}
              </Card>
            )}

            {detail.feedbackForm && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    Feedback Link &amp; Analytics (Sent to {detail.feedbackForm.sentToCount} Present)
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex flex-col sm:flex-row items-center gap-4">
                    <QrCodeDisplay value={fullFeedbackUrl} size={130} />
                    <div className="space-y-2 flex-1 w-full">
                      <div className="flex gap-2">
                        <Input readOnly value={fullFeedbackUrl} className="font-mono text-xs" />
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => {
                            navigator.clipboard?.writeText(fullFeedbackUrl);
                            toast.success("Copied feedback link");
                          }}
                        >
                          Copy
                        </Button>
                      </div>
                      <div className="flex gap-4 text-sm pt-1">
                        <span>
                          Responses:{" "}
                          <strong>{detail.feedbackAnalytics?.responseCount ?? 0}</strong>
                        </span>
                        <span>
                          Avg Rating:{" "}
                          <strong>
                            {detail.feedbackAnalytics?.averageRating ?? 0} / 5
                          </strong>
                        </span>
                      </div>
                    </div>
                  </div>

                  {detail.feedbackAnalytics &&
                    detail.feedbackAnalytics.responses.length > 0 && (
                      <div className="space-y-2 pt-2 border-t border-border">
                        {detail.feedbackAnalytics.responses.map((resp) => (
                          <div
                            key={resp.id}
                            className="rounded-xl border border-border p-3 text-xs space-y-1"
                          >
                            <div className="flex justify-between font-semibold">
                              <span>{resp.respondentName || "Participant"}</span>
                              <span>Rating: {resp.overallRating}/5</span>
                            </div>
                            {resp.comments && (
                              <p className="text-muted-foreground">{resp.comments}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                </CardContent>
              </Card>
            )}
          </TabsContent>
        )}

        {/* CERTIFICATES */}
        <TabsContent value="certs" className="space-y-6">
          {isOrganiserOrManager && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Award className="h-4 w-4 text-primary" />
                  Certificate Template &amp; Generation
                </CardTitle>
                <CardDescription>
                  Customize template details and generate personalised PDF certificates with verification QR for all PRESENT participants.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-4">
                  <div className="space-y-1">
                    <Label className="text-xs">Certificate Title</Label>
                    <Input
                      value={template.title}
                      onChange={(e) =>
                        setTemplate({ ...template, title: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Logo / Institution Text</Label>
                    <Input
                      value={template.logoText}
                      onChange={(e) =>
                        setTemplate({ ...template, logoText: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Seal Text</Label>
                    <Input
                      value={template.sealText}
                      onChange={(e) =>
                        setTemplate({ ...template, sealText: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Accent Color</Label>
                    <Input
                      type="color"
                      value={template.themeColor}
                      onChange={(e) =>
                        setTemplate({ ...template, themeColor: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Signatory 1 Name</Label>
                    <Input
                      value={template.signatory1Name}
                      onChange={(e) =>
                        setTemplate({ ...template, signatory1Name: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Signatory 1 Title</Label>
                    <Input
                      value={template.signatory1Title}
                      onChange={(e) =>
                        setTemplate({ ...template, signatory1Title: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Signatory 2 Name</Label>
                    <Input
                      value={template.signatory2Name}
                      onChange={(e) =>
                        setTemplate({ ...template, signatory2Name: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Signatory 2 Title</Label>
                    <Input
                      value={template.signatory2Title}
                      onChange={(e) =>
                        setTemplate({ ...template, signatory2Title: e.target.value })
                      }
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    disabled={generatingCerts}
                    onClick={handleGenerateCertificates}
                  >
                    <Award className="h-4 w-4" />
                    {generatingCerts
                      ? "Generating..."
                      : "Generate Certificates for Present"}
                  </Button>
                  {detail.certificates.length > 0 && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={zipLoading}
                      onClick={downloadBulkZip}
                    >
                      <FolderArchive className="h-4 w-4" />
                      {zipLoading
                        ? "Zipping..."
                        : `Bulk ZIP Download (${detail.certificates.length})`}
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Issued Certificates ({detail.certificates.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {detail.certificates.length === 0 ? (
                <p className="text-xs text-muted-foreground py-6 text-center">
                  No certificates issued for this event yet.
                </p>
              ) : (
                detail.certificates.map((cert) => (
                  <div
                    key={cert.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border px-4 py-3 text-sm"
                  >
                    <div>
                      <p className="font-semibold">{cert.participantName}</p>
                      <p className="text-xs text-muted-foreground">
                        {cert.rollNumber} • {cert.department} •{" "}
                        <span className="font-mono">{cert.certificateCode}</span>
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button size="sm" variant="outline" asChild>
                        <Link
                          href={`/verify-certificate/${cert.certificateCode}`}
                          target="_blank"
                        >
                          Verify
                        </Link>
                      </Button>
                      <Button size="sm" onClick={() => downloadSingleCert(cert)}>
                        <Download className="h-4 w-4" />
                        Download PDF
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <QrScannerDialog
        open={scannerOpen}
        onOpenChange={setScannerOpen}
        title="Scan Participant Event QR"
        description="Scan a participant's personal registration QR or type their EVQR token / roll number."
        placeholder="e.g. EVQR-XXXX or 22CS001"
        onScan={(val) => void markAttendance(val)}
      />
    </div>
  );
}
