"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  UserPlus,
  Copy,
  Share2,
  QrCode,
  RefreshCw,
  Ban,
  Upload,
  Download,
} from "lucide-react";
import { getInvitableRoles, ROLE_META } from "@/lib/roles";
import type { UserRole } from "@/db/schema";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { QrCodeDisplay } from "@/components/ui/qr-code-display";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatDateTime } from "@/lib/utils";

interface InviteRow {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  departmentName: string | null;
  token: string;
  status: "PENDING" | "ACCEPTED" | "EXPIRED" | "REVOKED";
  invitedByName: string;
  expiresAt: string;
  createdAt: string;
}

export default function InvitesPage() {
  const [meRole, setMeRole] = React.useState<UserRole>("CAMPUS_ADMIN");
  const [invites, setInvites] = React.useState<InviteRow[]>([]);
  const [statusTab, setStatusTab] = React.useState<string>("PENDING");
  const [loading, setLoading] = React.useState(true);

  // Single invite modal
  const [inviteOpen, setInviteOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [role, setRole] = React.useState<UserRole>("FACULTY_STAFF");
  const [department, setDepartment] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);

  // Share modal
  const [shareData, setShareData] = React.useState<{
    name: string;
    email: string;
    roleLabel: string;
    joinUrl: string;
  } | null>(null);

  // Bulk CSV modal
  const [bulkOpen, setBulkOpen] = React.useState(false);
  const [bulkCsvText, setBulkCsvText] = React.useState("");
  const [bulkResult, setBulkResult] = React.useState<{
    created: Array<{ name: string; email: string; role: string; department: string; joinUrl: string }>;
    errors: Array<{ row: number; email: string; reason: string }>;
  } | null>(null);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    try {
      const [meRes, invRes] = await Promise.all([
        fetch("/api/me"),
        fetch(`/api/invites?status=${statusTab}`),
      ]);
      if (meRes.ok) {
        const me = await meRes.json();
        if (me.user?.role) setMeRole(me.user.role);
      }
      if (invRes.ok) {
        const data = await invRes.json();
        setInvites(data.invites ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [statusTab]);

  React.useEffect(() => {
    const t = setTimeout(() => void loadData(), 0);
    return () => clearTimeout(t);
  }, [loadData]);

  const invitableRoles = React.useMemo(() => getInvitableRoles(meRole), [meRole]);
  const appOrigin =
    typeof window !== "undefined"
      ? window.location.origin
      : process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

  async function handleCreateInvite(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/invites", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          email,
          role,
          departmentName: department || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to create invite");
        return;
      }
      const joinUrl = `${appOrigin}/join/${data.invite.token}`;
      toast.success("Invite link created (expires in 7 days)");
      setInviteOpen(false);
      setShareData({
        name,
        email,
        roleLabel: ROLE_META[role].label,
        joinUrl,
      });
      setName("");
      setEmail("");
      setDepartment("");
      loadData();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAction(inv: InviteRow, action: "resend" | "revoke") {
    const res = await fetch(`/api/invites/${inv.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(data.error || "Action failed");
      return;
    }
    if (action === "resend") {
      const joinUrl = `${appOrigin}/join/${data.token}`;
      toast.success("New invite link generated (7-day expiry)");
      setShareData({
        name: inv.name,
        email: inv.email,
        roleLabel: ROLE_META[inv.role].label,
        joinUrl,
      });
    } else {
      toast.success("Invite revoked");
    }
    loadData();
  }

  async function handleBulkSubmit() {
    if (!bulkCsvText.trim()) {
      toast.error("Please upload or paste a CSV file");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/invites/bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ csvText: bulkCsvText }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Bulk invite failed");
        return;
      }
      setBulkResult(data);
      toast.success(`Created ${data.created.length} invite(s)`);
      loadData();
    } finally {
      setSubmitting(false);
    }
  }

  function downloadTemplate() {
    const csv = "name,email,role,department\n";
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "campus-invites-template.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  function downloadGeneratedLinks() {
    if (!bulkResult?.created.length) return;
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const rows = [
      "name,email,role,department,join_url",
      ...bulkResult.created.map((r) =>
        [r.name, r.email, r.role, r.department, r.joinUrl].map(esc).join(",")
      ),
    ];
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "generated-invite-links.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <UserPlus className="h-6 w-6 text-primary" />
            Invite &amp; Join
          </h1>
          <p className="text-sm text-muted-foreground">
            Generate secure 7-day one-time invite links with QR code and WhatsApp sharing
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => { setBulkResult(null); setBulkOpen(true); }}>
            <Upload className="h-4 w-4" />
            Bulk Invite CSV
          </Button>
          <Button onClick={() => setInviteOpen(true)}>
            <UserPlus className="h-4 w-4" />
            Invite User
          </Button>
        </div>
      </div>

      <Tabs value={statusTab} onValueChange={setStatusTab}>
        <TabsList>
          <TabsTrigger value="PENDING">Pending</TabsTrigger>
          <TabsTrigger value="ACCEPTED">Accepted</TabsTrigger>
          <TabsTrigger value="EXPIRED">Expired</TabsTrigger>
          <TabsTrigger value="REVOKED">Revoked</TabsTrigger>
          <TabsTrigger value="ALL">All</TabsTrigger>
        </TabsList>
      </Tabs>

      {loading ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-muted-foreground">
            Loading invites...
          </CardContent>
        </Card>
      ) : invites.length === 0 ? (
        <EmptyState
          title={`No ${statusTab.toLowerCase()} invites`}
          description="Create a single invite link with QR code or upload a CSV to invite multiple staff and students at once."
          onAdd={() => setInviteOpen(true)}
          addLabel="Invite User"
          onImport={() => { setBulkResult(null); setBulkOpen(true); }}
          importLabel="Bulk Invite CSV"
        />
      ) : (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Invitations</CardTitle>
            <CardDescription>
              {invites.length} invite{invites.length === 1 ? "" : "s"}
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-left font-semibold">Invitee</th>
                  <th className="px-4 py-3 text-left font-semibold">Role</th>
                  <th className="px-4 py-3 text-left font-semibold">Department</th>
                  <th className="px-4 py-3 text-left font-semibold">Status</th>
                  <th className="px-4 py-3 text-left font-semibold">Expires</th>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {invites.map((inv) => {
                  const joinUrl = `${appOrigin}/join/${inv.token}`;
                  return (
                    <tr key={inv.id} className="hover:bg-muted/20">
                      <td className="px-4 py-3">
                        <p className="font-semibold">{inv.name}</p>
                        <p className="text-xs text-muted-foreground">{inv.email}</p>
                      </td>
                      <td className="px-4 py-3">{ROLE_META[inv.role]?.label ?? inv.role}</td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {inv.departmentName || "—"}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={inv.status} />
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {formatDateTime(inv.expiresAt)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          {inv.status === "PENDING" && (
                            <>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  navigator.clipboard.writeText(joinUrl);
                                  toast.success("Invite link copied");
                                }}
                                title="Copy link"
                              >
                                <Copy className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() =>
                                  setShareData({
                                    name: inv.name,
                                    email: inv.email,
                                    roleLabel: ROLE_META[inv.role].label,
                                    joinUrl,
                                  })
                                }
                                title="QR Code & Share"
                              >
                                <QrCode className="h-3.5 w-3.5" />
                              </Button>
                            </>
                          )}
                          {inv.status !== "ACCEPTED" && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleAction(inv, "resend")}
                              title="Resend (new link)"
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {inv.status === "PENDING" && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => handleAction(inv, "revoke")}
                              title="Revoke"
                            >
                              <Ban className="h-3.5 w-3.5 text-red-600" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}

      {/* Single Invite Modal */}
      <Dialog open={inviteOpen} onOpenChange={setInviteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Invite User</DialogTitle>
            <DialogDescription>
              Creates a secure one-time link valid for 7 days.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateInvite} className="space-y-3">
            <div className="space-y-1.5">
              <Label>Full Name</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label>Email</Label>
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label>Role</Label>
              <Select value={role} onValueChange={(v) => setRole(v as UserRole)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {invitableRoles.map((r) => (
                    <SelectItem key={r} value={r}>
                      {ROLE_META[r].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>
                Department {ROLE_META[role]?.needsDepartment ? "(Required)" : "(Optional)"}
              </Label>
              <Input
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder="e.g. CSE, ECE, Mechanical"
                required={ROLE_META[role]?.needsDepartment}
              />
            </div>
            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setInviteOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Generating..." : "Create Invite Link"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Share Link + WhatsApp + QR Modal */}
      <Dialog open={Boolean(shareData)} onOpenChange={(o) => !o && setShareData(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Share Invite Link</DialogTitle>
            <DialogDescription>
              {shareData?.name} ({shareData?.email}) — {shareData?.roleLabel}
            </DialogDescription>
          </DialogHeader>
          {shareData && (
            <div className="space-y-4">
              <div className="flex justify-center py-2">
                <QrCodeDisplay
                  value={shareData.joinUrl}
                  size={180}
                  label="Scan to accept invitation"
                  downloadName={`invite-${shareData.name.toLowerCase().replace(/\s+/g, "-")}`}
                />
              </div>
              <div className="rounded-xl border border-border bg-secondary/40 p-3 text-xs font-mono break-all">
                {shareData.joinUrl}
              </div>
              <div className="flex flex-wrap gap-2 justify-center">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    navigator.clipboard.writeText(shareData.joinUrl);
                    toast.success("Invite link copied to clipboard");
                  }}
                >
                  <Copy className="h-4 w-4" />
                  Copy link
                </Button>
                <Button type="button" variant="teal" asChild>
                  <a
                    href={`https://wa.me/?text=${encodeURIComponent(
                      `Hi ${shareData.name}, you are invited to join CampusOne as ${shareData.roleLabel}. Complete your setup here: ${shareData.joinUrl}`
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <Share2 className="h-4 w-4" />
                    Share on WhatsApp
                  </a>
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Bulk Invite Modal */}
      <Dialog open={bulkOpen} onOpenChange={setBulkOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Bulk Invite via CSV</DialogTitle>
            <DialogDescription>
              Upload a CSV with headers: name, email, role, department
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <Input
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  file.text().then(setBulkCsvText);
                }}
              />
              <Button type="button" variant="outline" size="sm" onClick={downloadTemplate}>
                <Download className="h-3.5 w-3.5" />
                Template
              </Button>
            </div>
            <textarea
              className="w-full min-h-[120px] rounded-xl border border-input bg-background p-3 font-mono text-xs"
              placeholder={"name,email,role,department\n"}
              value={bulkCsvText}
              onChange={(e) => setBulkCsvText(e.target.value)}
            />
            {bulkResult && (
              <div className="rounded-xl border border-border bg-secondary/40 p-3 space-y-2 text-xs">
                <p className="font-semibold">
                  Created {bulkResult.created.length} invite(s), {bulkResult.errors.length} error(s)
                </p>
                {bulkResult.created.length > 0 && (
                  <Button type="button" size="sm" onClick={downloadGeneratedLinks}>
                    <Download className="h-3.5 w-3.5" />
                    Download All Generated Links (CSV)
                  </Button>
                )}
                {bulkResult.errors.length > 0 && (
                  <div className="max-h-28 overflow-y-auto text-red-600 space-y-1">
                    {bulkResult.errors.map((err, i) => (
                      <p key={i}>
                        Row {err.row} ({err.email}): {err.reason}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setBulkOpen(false)}>
              Close
            </Button>
            <Button type="button" onClick={handleBulkSubmit} disabled={submitting}>
              {submitting ? "Processing..." : "Generate Invites"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
