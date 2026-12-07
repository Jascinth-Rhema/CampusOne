"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2, Lock, AlertCircle, UserCheck, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface InvitePreview {
  name: string;
  email: string;
  role: string;
  roleLabel: string;
  departmentName: string | null;
  expiresAt: string;
}

export default function JoinByInvitePage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const token = params?.token ?? "";

  const [invite, setInvite] = React.useState<InvitePreview | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [submitting, setSubmitting] = React.useState(false);
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [showPass, setShowPass] = React.useState(false);

  React.useEffect(() => {
    if (!token) return;
    const t = setTimeout(() => {
      setLoading(true);
      fetch(`/api/join/${token}`)
        .then(async (res) => {
          const data = await res.json();
          if (!res.ok) {
            setError(data.error || "Invite link is invalid or expired.");
          } else {
            setInvite(data);
          }
        })
        .catch(() => setError("Unable to verify invite link."))
        .finally(() => setLoading(false));
    }, 0);
    return () => clearTimeout(t);
  }, [token]);

  async function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    if (password.length < 6) {
      toast.error("Password must be at least 6 characters");
      return;
    }
    if (password !== confirmPassword) {
      toast.error("Passwords do not match");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/join/${token}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, confirmPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to activate account");
        return;
      }
      toast.success("Account created! Signing you in...");
      router.push(data.redirectTo || "/dashboard");
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-6">
      <Card className="w-full max-w-md shadow-xl">
        <CardHeader className="text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo-horizontal.svg"
            alt="CampusOne — SDNB Vaishnav College for Women"
            className="mx-auto mb-3 h-11 w-auto dark:hidden"
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo-horizontal-light.svg"
            alt="CampusOne — SDNB Vaishnav College for Women"
            className="mx-auto mb-3 hidden h-11 w-auto dark:block"
          />
          <CardTitle className="text-xl">Join CampusOne</CardTitle>
          <CardDescription>
            Accept your personal invitation and set your password
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-3 py-4">
              <div className="h-10 rounded-xl bg-muted animate-pulse" />
              <div className="h-10 rounded-xl bg-muted animate-pulse" />
              <div className="h-10 rounded-xl bg-muted animate-pulse" />
            </div>
          ) : error ? (
            <div className="rounded-xl border border-red-200 bg-red-50 dark:bg-red-950/30 dark:border-red-900 p-5 text-center space-y-3">
              <AlertCircle className="mx-auto h-8 w-8 text-red-600" />
              <p className="text-sm font-semibold text-red-800 dark:text-red-300">
                {error}
              </p>
              <Button variant="outline" asChild className="mt-2">
                <Link href="/login">Go to Sign in</Link>
              </Button>
            </div>
          ) : invite ? (
            <form onSubmit={handleJoin} className="space-y-4">
              <div className="rounded-xl border border-border bg-secondary/40 p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">Invited Name</span>
                  <span className="text-sm font-semibold">{invite.name}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">Email</span>
                  <span className="text-sm font-medium">{invite.email}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">Assigned Role</span>
                  <Badge variant="default">{invite.roleLabel}</Badge>
                </div>
                {invite.departmentName && (
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-muted-foreground">Department</span>
                    <span className="text-sm font-medium">{invite.departmentName}</span>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="join-pass">Create password</Label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    id="join-pass"
                    type={showPass ? "text" : "password"}
                    minLength={6}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="pl-9 pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((s) => !s)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"
                  >
                    {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="join-confirm">Confirm password</Label>
                <Input
                  id="join-confirm"
                  type="password"
                  minLength={6}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                />
              </div>

              <Button type="submit" className="w-full h-11" disabled={submitting}>
                <UserCheck className="h-4 w-4" />
                {submitting ? "Activating account..." : "Create Account & Sign In"}
              </Button>

              <p className="flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                This one-time invite link locks your assigned role.
              </p>
            </form>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
