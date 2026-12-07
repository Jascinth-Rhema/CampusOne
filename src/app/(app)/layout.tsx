import { requireSession, getCampusSettings } from "@/lib/session";
import { AppShell } from "@/components/app-shell";

export default async function ProtectedAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await requireSession();
  const settings = await getCampusSettings();

  return (
    <AppShell
      user={session.user}
      campusName={settings?.campusName ?? "CampusOne"}
      maintenanceMode={settings?.maintenanceMode ?? false}
    >
      {children}
    </AppShell>
  );
}
