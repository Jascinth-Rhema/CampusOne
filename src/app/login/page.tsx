"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Eye,
  EyeOff,
  Lock,
  Mail,
  ChevronDown,
  ChevronUp,
  ArrowRight,
  Shield,
  ClockAlert,
  Building2,
  QrCode,
  Sparkles,
  Wrench,
} from "lucide-react";
import { signIn } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";

const DEMO_ACCOUNTS = [
  { role: "Super Admin", email: "superadmin@campus.com", pass: "SuperAdmin@123" },
  { role: "Campus Admin", email: "campusadmin@campus.com", pass: "CampusAdmin@123" },
  { role: "HOD", email: "hod@campus.com", pass: "Hod@12345" },
  { role: "Faculty / Staff", email: "staff@campus.com", pass: "Staff@12345" },
  { role: "Student", email: "student@campus.com", pass: "Student@123" },
  { role: "Security", email: "security@campus.com", pass: "Security@123" },
  { role: "Maintenance", email: "maintenance@campus.com", pass: "Maintain@123" },
  { role: "Event Coordinator", email: "coordinator@campus.com", pass: "Coord@12345" },
];

const SHOW_DEMO =
  process.env.NODE_ENV !== "production" &&
  process.env.NEXT_PUBLIC_SHOW_DEMO_CREDENTIALS !== "false";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [demoOpen, setDemoOpen] = React.useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password) {
      toast.error("Please enter your email and password");
      return;
    }
    setLoading(true);
    try {
      const res = await signIn.email({
        email: email.trim().toLowerCase(),
        password,
      });
      if (res.error) {
        toast.error(res.error.message || "Invalid email or password");
        return;
      }
      toast.success("Welcome back to CampusOne");
      router.push("/dashboard");
      router.refresh();
    } catch {
      toast.error("Failed to sign in. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-background">
      {/* Left Split Screen Solid Maroon Brand Panel */}
      <div className="relative hidden lg:flex flex-col justify-between p-12 text-white overflow-hidden bg-[var(--banner)] border-r border-[var(--banner-border)]">
        <div className="relative z-10 flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo-horizontal-light.svg"
            alt="CampusOne — SDNB Vaishnav College for Women"
            className="h-12 w-auto"
          />
        </div>

        <div className="relative z-10 space-y-6 max-w-lg">
          <h1 className="text-4xl font-semibold leading-tight tracking-tight">
            One campus. Every operation. Real time.
          </h1>
          <p className="text-slate-300 text-base leading-relaxed">
            Unifying latecomer tracking, live classroom occupancy, hall booking,
            geo-fenced gate passes, college events, and maintenance workflows into
            one role-aware command center.
          </p>

          <div className="grid grid-cols-2 gap-3 pt-2">
            {[
              { icon: ClockAlert, text: "Latecomers & ID Tracking" },
              { icon: Building2, text: "Live Classrooms & Halls" },
              { icon: QrCode, text: "Geo-Fenced Gate Passes" },
              { icon: Sparkles, text: "Events, QR & Certificates" },
              { icon: Wrench, text: "Maintenance Complaints" },
              { icon: Shield, text: "8 Role-Based Dashboards" },
            ].map((item) => (
              <div
                key={item.text}
                className="flex items-center gap-2.5 rounded-lg bg-white/10 border border-white/15 px-3.5 py-2.5 text-sm"
              >
                <item.icon className="h-4 w-4 text-[#E3C04A] shrink-0" />
                <span className="truncate">{item.text}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 text-xs text-slate-400">
          Powered by real-time PostgreSQL &amp; Better Auth
        </div>
      </div>

      {/* Right Login Form Panel */}
      <div className="flex flex-col items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-md space-y-6">
          {/* Mobile Brand Header */}
          <div className="flex lg:hidden items-center justify-center mb-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo-horizontal.svg"
              alt="CampusOne — SDNB Vaishnav College for Women"
              className="h-11 w-auto dark:hidden"
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo-horizontal-light.svg"
              alt="CampusOne — SDNB Vaishnav College for Women"
              className="hidden h-11 w-auto dark:block"
            />
          </div>

          <Card className="border-border/80 shadow-lg">
            <CardHeader className="space-y-1">
              <CardTitle className="text-2xl font-bold">Sign in</CardTitle>
              <CardDescription>
                Enter your campus credentials to access your role dashboard
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="email">Email address</Label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="email"
                      type="email"
                      autoComplete="email"
                      placeholder="name@campus.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="pl-9"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="password">Password</Label>
                    <Link
                      href="/forgot-password"
                      className="text-xs font-medium text-primary hover:underline"
                    >
                      Forgot password?
                    </Link>
                  </div>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="pl-9 pr-10"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <Button type="submit" className="w-full h-11" disabled={loading}>
                  {loading ? "Signing in..." : "Sign in to CampusOne"}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </form>

              {SHOW_DEMO && (
                <div className="mt-6 rounded-xl border border-border bg-secondary/40">
                  <button
                    type="button"
                    onClick={() => setDemoOpen((o) => !o)}
                    className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-semibold text-foreground cursor-pointer"
                  >
                    <span>Demo credentials (8 roles)</span>
                    {demoOpen ? (
                      <ChevronUp className="h-4 w-4 text-muted-foreground" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-muted-foreground" />
                    )}
                  </button>
                  {demoOpen && (
                    <div className="border-t border-border px-3 py-2 space-y-1.5 max-h-60 overflow-y-auto">
                      {DEMO_ACCOUNTS.map((acc) => (
                        <button
                          key={acc.email}
                          type="button"
                          onClick={() => {
                            setEmail(acc.email);
                            setPassword(acc.pass);
                            toast.info(`Filled credentials for ${acc.role}`);
                          }}
                          className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-card transition-colors cursor-pointer"
                        >
                          <div>
                            <p className="font-semibold text-foreground">
                              {acc.role}
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              {acc.email}
                            </p>
                          </div>
                          <span className="font-mono text-[11px] text-primary">
                            Use
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
