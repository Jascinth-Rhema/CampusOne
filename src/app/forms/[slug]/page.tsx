"use client";

import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { toast } from "sonner";
import {
  Sparkles,
  CheckCircle2,
  Calendar,
  MapPin,
  Star,
  Users,
  Lock,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { QrCodeDisplay } from "@/components/ui/qr-code-display";

interface FormEventData {
  id: string;
  title: string;
  description?: string;
  type?: string;
  department: string;
  date: string;
  startTime?: string;
  endTime?: string;
  hallName?: string | null;
  participationMode?: "individual" | "team";
  teamSizeMin?: number;
  teamSizeMax?: number;
  organiserName?: string;
  organiserContact?: string;
  status?: string;
}

interface FeedbackFormData {
  id: string;
  slug: string;
  topics: string[];
  ratingQuestions: string[];
  openQuestions: string[];
}

interface TeamMemberDraft {
  name: string;
  rollNumber: string;
  department: string;
  year: string;
}

export default function PublicEventFormPage() {
  const params = useParams<{ slug: string }>();
  const [loading, setLoading] = React.useState(true);
  const [kind, setKind] = React.useState<"registration" | "feedback" | null>(null);
  const [event, setEvent] = React.useState<FormEventData | null>(null);
  const [eligibility, setEligibility] = React.useState<{
    loggedIn: boolean;
    isStudent: boolean;
    isActive: boolean;
    user: {
      name: string;
      email: string;
      rollNumber?: string | null;
      departmentName?: string | null;
    } | null;
  } | null>(null);
  const [fbForm, setFbForm] = React.useState<FeedbackFormData | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  // Registration state
  const [name, setName] = React.useState("");
  const [rollNumber, setRollNumber] = React.useState("");
  const [department, setDepartment] = React.useState("");
  const [year, setYear] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [teamName, setTeamName] = React.useState("");
  const [leaderContact, setLeaderContact] = React.useState("");
  const [teamSize, setTeamSize] = React.useState(2);
  const [teamMembers, setTeamMembers] = React.useState<TeamMemberDraft[]>([]);
  const [submitting, setSubmitting] = React.useState(false);
  const [submittedQr, setSubmittedQr] = React.useState<{
    qrToken: string;
    name: string;
    rollNumber: string;
  } | null>(null);

  // Feedback state
  const [respondentName, setRespondentName] = React.useState("");
  const [respondentEmail, setRespondentEmail] = React.useState("");
  const [overallRating, setOverallRating] = React.useState(5);
  const [questionRatings, setQuestionRatings] = React.useState<Record<string, number>>({});
  const [openAnswers, setOpenAnswers] = React.useState<Record<string, string>>({});
  const [comments, setComments] = React.useState("");
  const [fbSubmitted, setFbSubmitted] = React.useState(false);

  React.useEffect(() => {
    fetch(`/api/forms/${params.slug}`, { cache: "no-store" })
      .then(async (res) => {
        const j = await res.json();
        if (!res.ok) {
          setErrorMsg(j.error || "Form not found");
          return;
        }
        setKind(j.kind);
        setEvent(j.event);
        if (j.kind === "registration") {
          setEligibility(j.eligibility ?? null);
          if (j.eligibility?.user) {
            setName((prev) => prev || j.eligibility.user.name || "");
            setEmail((prev) => prev || j.eligibility.user.email || "");
            setRollNumber((prev) => prev || j.eligibility.user.rollNumber || "");
            setDepartment((prev) => prev || j.eligibility.user.departmentName || "");
          }
        }
        if (j.kind === "registration" && j.event?.participationMode === "team") {
          const minSz = j.event.teamSizeMin ?? 2;
          setTeamSize(minSz);
          setTeamMembers(
            Array.from({ length: minSz }, () => ({
              name: "",
              rollNumber: "",
              department: "",
              year: "",
            }))
          );
        }
        if (j.kind === "feedback" && j.feedbackForm) {
          setFbForm(j.feedbackForm);
          const initRatings: Record<string, number> = {};
          for (const q of j.feedbackForm.ratingQuestions ?? []) {
            initRatings[q] = 5;
          }
          setQuestionRatings(initRatings);
        }
      })
      .catch(() => setErrorMsg("Failed to load form"))
      .finally(() => setLoading(false));
  }, [params.slug]);

  function handleTeamSizeChange(nextSize: number) {
    setTeamSize(nextSize);
    setTeamMembers((prev) => {
      const copy = [...prev];
      while (copy.length < nextSize) {
        copy.push({ name: "", rollNumber: "", department: "", year: "" });
      }
      return copy.slice(0, nextSize);
    });
  }

  async function submitRegistration(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch(`/api/forms/${params.slug}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          rollNumber,
          department,
          year,
          email,
          phone,
          teamName: event?.participationMode === "team" ? teamName : null,
          teamSize: event?.participationMode === "team" ? teamSize : 1,
          teamMembers: event?.participationMode === "team" ? teamMembers : [],
          leaderContact:
            event?.participationMode === "team" ? leaderContact || phone : null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Registration failed");
        return;
      }
      toast.success("Registration confirmed! Save your personal attendance QR code.");
      setSubmittedQr({
        qrToken: json.registration.qrToken,
        name: json.registration.name,
        rollNumber: json.registration.rollNumber,
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function submitFeedback(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch(`/api/forms/${params.slug}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          respondentName: respondentName || null,
          respondentEmail: respondentEmail || null,
          overallRating,
          questionRatings,
          openAnswers,
          comments,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error || "Feedback submission failed");
        return;
      }
      toast.success("Thank you for your feedback!");
      setFbSubmitted(true);
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-background p-6 max-w-2xl mx-auto space-y-4">
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="h-96 rounded-2xl" />
      </div>
    );
  }

  if (errorMsg || !kind) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <Card className="max-w-md w-full">
          <CardContent className="py-12 text-center space-y-2">
            <p className="font-bold text-lg">Form Unavailable</p>
            <p className="text-sm text-muted-foreground">{errorMsg || "Form not found"}</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background py-8 px-4">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="rounded-2xl campus-gradient p-6 text-white shadow-md">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#F6E9EE] flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5" />
            CampusOne {kind === "registration" ? "Event Registration" : "Event Feedback"}
          </p>
          <h1 className="mt-1.5 text-2xl font-bold">{event?.title}</h1>
          {event && (
            <div className="mt-2 flex flex-wrap gap-3 text-xs text-[#F6E9EE]">
              <span className="flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5" />
                {event.date}
                {event.startTime ? ` • ${event.startTime}–${event.endTime}` : ""}
              </span>
              <span>Dept: {event.department}</span>
              {event.hallName && (
                <span className="flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5" />
                  {event.hallName}
                </span>
              )}
            </div>
          )}
        </div>

        {/* REGISTRATION FORM */}
        {kind === "registration" && event && (
          submittedQr ? (
            <Card>
              <CardContent className="py-10 flex flex-col items-center text-center gap-4">
                <CheckCircle2 className="h-12 w-12 text-emerald-600" />
                <div>
                  <h2 className="text-xl font-bold">You&apos;re Registered!</h2>
                  <p className="text-sm text-muted-foreground mt-1">
                    {submittedQr.name} ({submittedQr.rollNumber}) — Present this personal QR code at the venue for attendance.
                  </p>
                </div>
                <QrCodeDisplay
                  value={submittedQr.qrToken}
                  size={200}
                  label={submittedQr.qrToken}
                  downloadName={`event-qr-${submittedQr.rollNumber}`}
                />
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>Registration Details</CardTitle>
                <CardDescription>
                  {event.description}
                  {event.participationMode === "team" && (
                    <span className="block mt-1 font-medium text-primary">
                      Team Event ({event.teamSizeMin}–{event.teamSizeMax} members)
                    </span>
                  )}
                </CardDescription>
              </CardHeader>
              <CardContent>
                {event.status !== "APPROVED" ? (
                  <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-700 dark:text-amber-300">
                    Registrations are currently closed ({event.status}).
                  </p>
                ) : eligibility && !eligibility.loggedIn ? (
                  <div className="rounded-xl border border-[var(--primary)]/25 bg-[var(--primary-soft)]/50 p-5 space-y-3 text-center">
                    <Lock className="h-8 w-8 text-primary mx-auto" />
                    <p className="font-semibold text-sm">
                      Student Sign-In Required
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Only logged-in eligible students can submit the built-in CampusOne registration form.
                    </p>
                    <Button asChild size="sm">
                      <Link href="/login">Sign In as Student</Link>
                    </Button>
                  </div>
                ) : eligibility && (!eligibility.isStudent || !eligibility.isActive) ? (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-700 dark:text-amber-300 space-y-2">
                    <p>
                      Only active eligible student accounts can register using the built-in form.
                    </p>
                    <Button asChild variant="outline" size="sm">
                      <Link href="/events">Back to Events</Link>
                    </Button>
                  </div>
                ) : (
                  <form onSubmit={submitRegistration} className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label>
                          {event.participationMode === "team" ? "Team Leader Name" : "Full Name"}
                        </Label>
                        <Input
                          required
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Enter full name"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Roll Number</Label>
                        <Input
                          required
                          value={rollNumber}
                          onChange={(e) => setRollNumber(e.target.value)}
                          placeholder="e.g. 22CS001"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Department</Label>
                        <Input
                          required
                          value={department}
                          onChange={(e) => setDepartment(e.target.value)}
                          placeholder="e.g. CSE"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Year</Label>
                        <Input
                          required
                          value={year}
                          onChange={(e) => setYear(e.target.value)}
                          placeholder="e.g. 3"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Email</Label>
                        <Input
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="student@campus.com"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label>Phone</Label>
                        <Input
                          required
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="+91 9876543210"
                        />
                      </div>
                    </div>

                    {event.participationMode === "team" && (
                      <div className="space-y-4 rounded-2xl border border-border bg-muted/30 p-4">
                        <p className="text-sm font-semibold flex items-center gap-1.5">
                          <Users className="h-4 w-4 text-primary" />
                          Team Details
                        </p>
                        <div className="grid gap-3 sm:grid-cols-3">
                          <div className="space-y-1.5">
                            <Label className="text-xs">Team Name</Label>
                            <Input
                              required
                              value={teamName}
                              onChange={(e) => setTeamName(e.target.value)}
                            />
                          </div>
                          <div className="space-y-1.5">
                            <Label className="text-xs">Number of Members</Label>
                            <Input
                              type="number"
                              min={event.teamSizeMin ?? 1}
                              max={event.teamSizeMax ?? 10}
                              value={teamSize}
                              onChange={(e) =>
                                handleTeamSizeChange(Number(e.target.value || 1))
                              }
                            />
                          </div>
                          <div className="space-y-1.5">
                            <Label className="text-xs">Leader Contact</Label>
                            <Input
                              value={leaderContact}
                              onChange={(e) => setLeaderContact(e.target.value)}
                              placeholder="Same as phone if blank"
                            />
                          </div>
                        </div>

                        <div className="space-y-2.5">
                          {teamMembers.map((m, idx) => (
                            <div
                              key={idx}
                              className="grid gap-2 sm:grid-cols-4 rounded-xl border border-border bg-background p-2.5"
                            >
                              <Input
                                required
                                placeholder={`Member ${idx + 1} Name`}
                                value={m.name}
                                onChange={(e) => {
                                  const next = [...teamMembers];
                                  next[idx] = { ...m, name: e.target.value };
                                  setTeamMembers(next);
                                }}
                              />
                              <Input
                                required
                                placeholder="Roll No"
                                value={m.rollNumber}
                                onChange={(e) => {
                                  const next = [...teamMembers];
                                  next[idx] = { ...m, rollNumber: e.target.value };
                                  setTeamMembers(next);
                                }}
                              />
                              <Input
                                required
                                placeholder="Dept"
                                value={m.department}
                                onChange={(e) => {
                                  const next = [...teamMembers];
                                  next[idx] = { ...m, department: e.target.value };
                                  setTeamMembers(next);
                                }}
                              />
                              <Input
                                required
                                placeholder="Year"
                                value={m.year}
                                onChange={(e) => {
                                  const next = [...teamMembers];
                                  next[idx] = { ...m, year: e.target.value };
                                  setTeamMembers(next);
                                }}
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <Button type="submit" className="w-full" disabled={submitting}>
                      {submitting ? "Submitting..." : "Complete Registration"}
                    </Button>
                  </form>
                )}
              </CardContent>
            </Card>
          )
        )}

        {/* FEEDBACK FORM */}
        {kind === "feedback" && fbForm && (
          fbSubmitted ? (
            <Card>
              <CardContent className="py-12 text-center space-y-2">
                <CheckCircle2 className="h-12 w-12 mx-auto text-emerald-600" />
                <h2 className="text-xl font-bold">Feedback Submitted!</h2>
                <p className="text-sm text-muted-foreground">
                  Thank you for sharing your thoughts on {event?.title}.
                </p>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>Event Feedback</CardTitle>
                <CardDescription>
                  Topics covered: {fbForm.topics.join(" • ")}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={submitFeedback} className="space-y-5">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label>Your Name (optional)</Label>
                      <Input
                        value={respondentName}
                        onChange={(e) => setRespondentName(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Email (optional)</Label>
                      <Input
                        type="email"
                        value={respondentEmail}
                        onChange={(e) => setRespondentEmail(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label>Overall Rating</Label>
                    <div className="flex gap-2">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setOverallRating(n)}
                          className={`flex items-center gap-1 rounded-xl border px-3.5 py-2 text-sm font-semibold cursor-pointer ${
                            overallRating >= n
                              ? "border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                              : "border-border text-muted-foreground"
                          }`}
                        >
                          <Star className="h-4 w-4 fill-current" />
                          {n}
                        </button>
                      ))}
                    </div>
                  </div>

                  {fbForm.ratingQuestions.map((q) => (
                    <div key={q} className="space-y-1.5">
                      <Label className="text-xs">{q}</Label>
                      <div className="flex gap-2">
                        {[1, 2, 3, 4, 5].map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() =>
                              setQuestionRatings((prev) => ({ ...prev, [q]: n }))
                            }
                            className={`rounded-lg border px-3 py-1 text-xs font-medium cursor-pointer ${
                              (questionRatings[q] ?? 5) === n
                                ? "bg-primary text-primary-foreground border-primary"
                                : "border-border"
                            }`}
                          >
                            {n}/5
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}

                  {fbForm.openQuestions.map((q) => (
                    <div key={q} className="space-y-1.5">
                      <Label className="text-xs">{q}</Label>
                      <Textarea
                        rows={2}
                        value={openAnswers[q] ?? ""}
                        onChange={(e) =>
                          setOpenAnswers((prev) => ({ ...prev, [q]: e.target.value }))
                        }
                      />
                    </div>
                  ))}

                  <div className="space-y-1.5">
                    <Label>Additional Comments</Label>
                    <Textarea
                      rows={3}
                      value={comments}
                      onChange={(e) => setComments(e.target.value)}
                      placeholder="Any other feedback..."
                    />
                  </div>

                  <Button type="submit" className="w-full" disabled={submitting}>
                    {submitting ? "Submitting..." : "Submit Feedback"}
                  </Button>
                </form>
              </CardContent>
            </Card>
          )
        )}
      </div>
    </div>
  );
}
