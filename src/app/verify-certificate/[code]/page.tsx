"use client";

import * as React from "react";
import { useParams } from "next/navigation";
import { Award, CheckCircle2, XCircle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

interface VerifiedCert {
  certificateCode: string;
  participantName: string;
  rollNumber: string;
  department: string;
  eventTitle: string;
  eventDate: string;
  issuedAt: string;
}

export default function VerifyCertificatePage() {
  const params = useParams<{ code: string }>();
  const [loading, setLoading] = React.useState(true);
  const [cert, setCert] = React.useState<VerifiedCert | null>(null);

  React.useEffect(() => {
    fetch(`/api/verify-certificate/${encodeURIComponent(params.code)}`, {
      cache: "no-store",
    })
      .then(async (r) => {
        if (r.ok) {
          const j = await r.json();
          if (j.valid) setCert(j.certificate);
        }
      })
      .finally(() => setLoading(false));
  }, [params.code]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <Skeleton className="h-64 w-full max-w-md rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-6">
      <Card className="max-w-md w-full">
        <CardHeader className="text-center">
          <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-2xl campus-gradient text-white">
            <Award className="h-6 w-6" />
          </div>
          <CardTitle>CampusOne Certificate Verification</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-center">
          {cert ? (
            <>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />
                Authentic Certificate Verified
              </div>
              <div className="rounded-xl border border-border bg-muted/40 p-4 text-left text-sm space-y-1.5">
                <p>
                  <strong>Certificate ID:</strong>{" "}
                  <span className="font-mono">{cert.certificateCode}</span>
                </p>
                <p>
                  <strong>Participant:</strong> {cert.participantName}
                </p>
                <p>
                  <strong>Roll Number:</strong> {cert.rollNumber}
                </p>
                <p>
                  <strong>Department:</strong> {cert.department}
                </p>
                <p>
                  <strong>Event:</strong> {cert.eventTitle}
                </p>
                <p>
                  <strong>Event Date:</strong> {cert.eventDate}
                </p>
              </div>
            </>
          ) : (
            <div className="space-y-2 py-4">
              <XCircle className="h-10 w-10 mx-auto text-red-600" />
              <p className="font-semibold text-red-700 dark:text-red-300">
                Certificate Not Found
              </p>
              <p className="text-xs text-muted-foreground">
                No valid certificate matches ID &quot;{params.code}&quot;.
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
