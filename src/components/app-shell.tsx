"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { toast } from "sonner";
import {
  LayoutDashboard,
  ClockAlert,
  Building2,
  CalendarCheck2,
  QrCode,
  Sparkles,
  Wrench,
  Box,
  FileSpreadsheet,
  Users,
  UserPlus,
  ShieldCheck,
  Settings,
  Bell,
  Search,
  Sun,
  Moon,
  LogOut,
  KeyRound,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Menu,
  X,
  CheckCheck,
  AlertTriangle,
} from "lucide-react";
import { cn, formatRelativeTime } from "@/lib/utils";
import { getNavForRole, ROLE_META, type NavItem } from "@/lib/roles";
import type { CampusSessionUser } from "@/lib/session";
import { signOut } from "@/lib/auth-client";
import { LocationHeartbeat } from "@/components/gate-pass/location-heartbeat";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  LayoutDashboard,
  ClockAlert,
  Building2,
  CalendarCheck2,
  QrCode,
  Sparkles,
  Wrench,
  Box,
  FileSpreadsheet,
  Users,
  UserPlus,
  ShieldCheck,
  Settings,
};

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  type: "info" | "success" | "warning" | "error";
  read: boolean;
  link: string | null;
  createdAt: string;
}

function getFabAction(user: CampusSessionUser): { label: string; href: string } {
  switch (user.role) {
    case "SUPER_ADMIN":
    case "CAMPUS_ADMIN":
      return { label: "Invite User", href: "/users/invites" };
    case "HOD":
      return { label: "View Halls", href: "/halls" };
    case "FACULTY_STAFF":
      return { label: "Raise Complaint", href: "/complaints" };
    case "STUDENT":
      return { label: "Apply Gate Pass", href: "/gate-pass" };
    case "SECURITY":
      return { label: "Scan Gate QR", href: "/gate-pass" };
    case "MAINTENANCE":
      return { label: "My Tasks", href: "/complaints" };
    case "EVENT_COORDINATOR":
      return { label: "Manage Events", href: "/events" };
  }
}

export function AppShell({
  user,
  campusName,
  maintenanceMode,
  children,
}: {
  user: CampusSessionUser;
  campusName: string;
  maintenanceMode: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const [collapsed, setCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [searchResults, setSearchResults] = React.useState<
    Array<{ type: string; title: string; subtitle: string; href: string }>
  >([]);
  const [searchOpen, setSearchOpen] = React.useState(false);

  const [notifications, setNotifications] = React.useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = React.useState(0);
  const [locConsent, setLocConsent] = React.useState(user.locationConsent);

  async function toggleLocationConsent() {
    const next = !locConsent;
    const res = await fetch("/api/location-ping", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ consent: next }),
    });
    if (res.ok) {
      setLocConsent(next);
      toast.success(
        next ? "Location sharing opted in" : "Location sharing opted out"
      );
      router.refresh();
    }
  }

  const navItems = React.useMemo(() => getNavForRole(user.role), [user.role]);
  const fabAction = React.useMemo(() => getFabAction(user), [user]);
  const roleMeta = ROLE_META[user.role];

  const loadNotifications = React.useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setNotifications(data.notifications ?? []);
        setUnreadCount(data.unreadCount ?? 0);
      }
    } catch {
      // ignore transient network failures
    }
  }, []);

  React.useEffect(() => {
    const initTimer = setTimeout(() => void loadNotifications(), 0);
    const timer = setInterval(() => void loadNotifications(), 30000);
    return () => {
      clearTimeout(initTimer);
      clearInterval(timer);
    };
  }, [loadNotifications]);

  React.useEffect(() => {
    if (!searchQuery.trim()) {
      const clearTimer = setTimeout(() => setSearchResults([]), 0);
      return () => clearTimeout(clearTimer);
    }
    const t = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/search?q=${encodeURIComponent(searchQuery.trim())}`
        );
        if (res.ok) {
          const data = await res.json();
          setSearchResults(data.results ?? []);
        }
      } catch {
        // ignore
      }
    }, 200);
    return () => clearTimeout(t);
  }, [searchQuery]);

  async function handleSignOut() {
    await signOut();
    toast.success("Signed out of CampusOne");
    router.push("/login");
    router.refresh();
  }

  async function markAllRead() {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAll: true }),
    });
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    setUnreadCount(0);
  }

  async function markOneRead(id: string, link: string | null) {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read: true } : n))
    );
    setUnreadCount((c) => Math.max(0, c - 1));
    if (link) router.push(link);
  }

  if (maintenanceMode && user.role !== "SUPER_ADMIN") {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-background p-6 text-center">
        <div className="max-w-md rounded-2xl border border-border bg-card p-8 shadow-lg">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300">
            <AlertTriangle className="h-7 w-7" />
          </div>
          <h1 className="text-xl font-bold">CampusOne is in Maintenance Mode</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Your Super Admin has temporarily enabled maintenance mode for system
            updates. Please check back shortly.
          </p>
          <Button variant="outline" className="mt-6" onClick={handleSignOut}>
            <LogOut className="h-4 w-4" />
            Sign out
          </Button>
        </div>
      </div>
    );
  }

  const initials = user.name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const renderNavLink = (item: NavItem, isMobile = false) => {
    const Icon = ICON_MAP[item.icon] ?? LayoutDashboard;
    const active =
      pathname === item.href ||
      (item.href !== "/dashboard" &&
        item.href !== "/users" &&
        pathname.startsWith(item.href));

    return (
      <Link
        key={item.key}
        href={item.href}
        onClick={() => isMobile && setMobileOpen(false)}
        className={cn(
          "group flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors border-l-[3px]",
          active
            ? "border-[var(--accent)] bg-[var(--sidebar-hover)] text-white font-semibold"
            : "border-transparent text-[var(--sidebar-muted)] hover:bg-[var(--sidebar-hover)]/75 hover:text-white",
          collapsed && !isMobile && "justify-center px-2 border-l-0"
        )}
        title={collapsed ? item.label : undefined}
      >
          <Icon
            className={cn(
              "h-4 w-4 shrink-0",
              active ? "text-[var(--accent)]" : "text-[var(--sidebar-muted)] group-hover:text-white"
            )}
          />
        {(!collapsed || isMobile) && (
          <span className="truncate flex-1">{item.label}</span>
        )}
      </Link>
    );
  };

  const groups: Array<{ id: NavItem["group"]; label: string }> = [
    { id: "core", label: "Overview" },
    { id: "modules", label: "Operations" },
    { id: "admin", label: "Administration" },
  ];

  const mobileBottomItems = navItems.slice(0, 4);

  return (
    <div className="min-h-screen flex bg-background text-foreground">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={cn(
          "hidden md:flex flex-col border-r border-[var(--sidebar-border)] bg-[var(--sidebar)] text-[var(--sidebar-foreground)] transition-all duration-200 sticky top-0 h-screen z-30",
          collapsed ? "w-[74px]" : "w-64"
        )}
      >
        <div className="flex min-h-[68px] items-center justify-between border-b border-[var(--sidebar-border)] px-3.5 py-2.5">
          <Link href="/dashboard" className="flex items-center gap-2 overflow-hidden min-w-0">
            {collapsed ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src="/logo.svg"
                alt="CampusOne"
                className="h-8 w-8 shrink-0 rounded-lg"
              />
            ) : (
              <div className="min-w-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/logo-horizontal-light.svg"
                  alt="CampusOne — SDNB Vaishnav College for Women"
                  className="h-10 w-auto max-w-[188px] object-contain"
                />
                <span className="sr-only">
                  {campusName} — SDNB Vaishnav College for Women
                </span>
              </div>
            )}
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="rounded-lg p-1.5 text-[var(--sidebar-muted)] hover:bg-[var(--sidebar-hover)] hover:text-white cursor-pointer"
            aria-label="Toggle sidebar"
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto p-3 space-y-5">
          {groups.map((grp) => {
            const items = navItems.filter((i) => i.group === grp.id);
            if (items.length === 0) return null;
            return (
              <div key={grp.id} className="space-y-1">
                {!collapsed && (
                  <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--sidebar-muted)]">
                    {grp.label}
                  </p>
                )}
                {items.map((item) => renderNavLink(item))}
              </div>
            );
          })}
        </nav>

        <div className="border-t border-[var(--sidebar-border)] p-3">
          <button
            type="button"
            onClick={handleSignOut}
            className={cn(
              "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-red-300 hover:bg-red-950/50 hover:text-red-200 transition-colors cursor-pointer",
              collapsed && "justify-center px-2"
            )}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Sign out</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-[var(--sidebar)] text-white border-r border-[var(--sidebar-border)] h-full shadow-2xl">
            <div className="flex min-h-[68px] items-center justify-between border-b border-[var(--sidebar-border)] px-4 py-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/logo-horizontal-light.svg"
                  alt="CampusOne — SDNB Vaishnav College for Women"
                  className="h-10 w-auto max-w-[196px] object-contain"
                />
                <span className="sr-only">
                  {campusName} — SDNB Vaishnav College for Women
                </span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="rounded-lg p-1.5 text-slate-300 hover:bg-[var(--sidebar-hover)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-4">
              {groups.map((grp) => {
                const items = navItems.filter((i) => i.group === grp.id);
                if (items.length === 0) return null;
                return (
                  <div key={grp.id} className="space-y-1">
                    <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--sidebar-muted)]">
                      {grp.label}
                    </p>
                    {items.map((item) => renderNavLink(item, true))}
                  </div>
                );
              })}
            </nav>
            <div className="border-t border-[var(--sidebar-border)] p-3">
              <button
                type="button"
                onClick={handleSignOut}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-red-300 hover:bg-red-950/50"
              >
                <LogOut className="h-4 w-4" />
                <span>Sign out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {maintenanceMode && user.role === "SUPER_ADMIN" && (
          <div className="bg-amber-500/15 border-b border-amber-500/30 px-4 py-2 text-xs font-medium text-amber-800 dark:text-amber-200 flex items-center justify-between">
            <span>
              Maintenance Mode is currently ON. Non-admin users cannot access the portal.
            </span>
            <Link href="/settings" className="underline font-semibold">
              Manage in Settings
            </Link>
          </div>
        )}

        {/* Top Bar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-border bg-card px-4 sm:px-6">
          <div className="flex items-center gap-2.5 flex-1 max-w-md">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="md:hidden rounded-xl p-2 text-muted-foreground hover:bg-secondary"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchOpen(true);
                }}
                onFocus={() => setSearchOpen(true)}
                onBlur={() => setTimeout(() => setSearchOpen(false), 180)}
                placeholder="Search pages, users, records..."
                className="pl-9 h-9 bg-secondary/60 border-transparent focus-visible:bg-background focus-visible:border-input"
              />
              {searchOpen && searchQuery.trim() && (
                <div className="absolute left-0 right-0 top-11 z-50 rounded-xl border border-border bg-popover p-1.5 shadow-xl">
                  {searchResults.length === 0 ? (
                    <p className="px-3 py-2 text-xs text-muted-foreground">
                      No matching results found.
                    </p>
                  ) : (
                    searchResults.map((r, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onMouseDown={() => {
                          router.push(r.href);
                          setSearchQuery("");
                          setSearchOpen(false);
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-sm hover:bg-secondary"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium">{r.title}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            {r.subtitle}
                          </p>
                        </div>
                        <span className="ml-2 shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium">
                          {r.type}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {/* Dark Mode Toggle */}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              aria-label="Toggle theme"
              className="rounded-xl"
            >
              <Sun className="h-4 w-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
              <Moon className="absolute h-4 w-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
            </Button>

            {/* Notifications Bell */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="relative rounded-xl"
                  aria-label="Notifications"
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
                      {unreadCount > 9 ? "9+" : unreadCount}
                    </span>
                  )}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-80 sm:w-96 p-2">
                <div className="flex items-center justify-between px-2 py-1.5">
                  <span className="text-sm font-semibold">Notifications</span>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={markAllRead}
                      className="flex items-center gap-1 text-xs font-medium text-primary hover:underline cursor-pointer"
                    >
                      <CheckCheck className="h-3.5 w-3.5" />
                      Mark all read
                    </button>
                  )}
                </div>
                <DropdownMenuSeparator />
                <div className="max-h-72 overflow-y-auto space-y-1 py-1">
                  {notifications.length === 0 ? (
                    <p className="px-3 py-6 text-center text-xs text-muted-foreground">
                      You have no notifications yet.
                    </p>
                  ) : (
                    notifications.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => markOneRead(n.id, n.link)}
                        className={cn(
                          "w-full rounded-xl px-3 py-2 text-left transition-colors hover:bg-secondary cursor-pointer",
                          !n.read && "bg-[var(--info-soft)]"
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-xs font-semibold">{n.title}</p>
                          <span className="text-[10px] text-muted-foreground shrink-0">
                            {formatRelativeTime(n.createdAt)}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground line-clamp-2">
                          {n.message}
                        </p>
                      </button>
                    ))
                  )}
                </div>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* Profile Menu with Role Badge */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  className="flex items-center gap-2 rounded-xl border border-border bg-background px-2 py-1.5 hover:bg-secondary transition-colors cursor-pointer"
                >
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--primary)] text-xs font-semibold text-[var(--primary-foreground)]">
                    {initials}
                  </div>
                  <div className="hidden sm:block text-left">
                    <p className="text-xs font-semibold leading-none truncate max-w-[120px]">
                      {user.name}
                    </p>
                    <p className="mt-0.5 text-[10px] text-muted-foreground">
                      {roleMeta.shortLabel}
                    </p>
                  </div>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <div className="px-2.5 py-2">
                  <p className="text-sm font-semibold truncate">{user.name}</p>
                  <p className="text-xs text-muted-foreground truncate">
                    {user.email}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <span
                      className={cn(
                        "inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium",
                        roleMeta.badgeClass
                      )}
                    >
                      {roleMeta.label}
                    </span>
                    {user.departmentName && (
                      <span className="inline-flex items-center rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground">
                        {user.departmentName}
                      </span>
                    )}
                  </div>
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => router.push("/change-password")}>
                  <KeyRound className="h-4 w-4" />
                  Change password
                </DropdownMenuItem>
                <DropdownMenuItem onClick={toggleLocationConsent}>
                  <ShieldCheck className="h-4 w-4" />
                  Location sharing: {locConsent ? "ON (Opt out)" : "OFF"}
                </DropdownMenuItem>
                {user.role === "SUPER_ADMIN" && (
                  <DropdownMenuItem onClick={() => router.push("/settings")}>
                    <Settings className="h-4 w-4" />
                    Campus settings
                  </DropdownMenuItem>
                )}
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={handleSignOut}
                  className="text-red-600 focus:text-red-600"
                >
                  <LogOut className="h-4 w-4" />
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 p-4 sm:p-6 pb-24 md:pb-8 max-w-7xl w-full mx-auto">
          <LocationHeartbeat enabled={locConsent} />
          {children}
        </main>
      </div>

      {/* Mobile Floating Main-Action Button */}
      <Link
        href={fabAction.href}
        className="md:hidden fixed bottom-20 right-4 z-40 flex h-12 items-center gap-2 rounded-full bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-foreground)] shadow-lg active:scale-95 transition-transform"
      >
        <Plus className="h-4 w-4" />
        <span>{fabAction.label}</span>
      </Link>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 flex h-16 items-center justify-around border-t border-border bg-card/95 backdrop-blur-md px-1">
        {mobileBottomItems.map((item) => {
          const Icon = ICON_MAP[item.icon] ?? LayoutDashboard;
          const active =
            pathname === item.href ||
            (item.href !== "/dashboard" && pathname.startsWith(item.href));
          return (
            <Link
              key={item.key}
              href={item.href}
              className={cn(
                "flex flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-[11px] font-medium min-w-[60px]",
                active ? "text-primary" : "text-muted-foreground"
              )}
            >
              <Icon className="h-5 w-5" />
              <span className="truncate max-w-[70px]">{item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1 text-[11px] font-medium text-muted-foreground min-w-[60px]"
        >
          <Menu className="h-5 w-5" />
          <span>More</span>
        </button>
      </nav>
    </div>
  );
}
