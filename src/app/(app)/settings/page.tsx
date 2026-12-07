"use client";

import * as React from "react";
import { toast } from "sonner";
import { Settings, Save, Plus, Trash2, MapPin, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { ClassPeriodConfig, GeofenceZoneConfig } from "@/db/schema";

interface SettingsState {
  campusName: string;
  supportEmail: string;
  timeZone: string;
  academicYear: string;
  maintenanceMode: boolean;
  emailOnInvite: boolean;
  useGoogleForms: boolean;
  lateThresholdCount: number;
  lateThresholdDays: number;
  defaultStudentPassword: string;
  geofenceType: "circle" | "polygon";
  geofenceCenterLat: number | null;
  geofenceCenterLng: number | null;
  geofenceRadiusMeters: number;
  geofencePolygon: Array<{ lat: number; lng: number }>;
  geofenceZones: GeofenceZoneConfig[];
  classPeriods: ClassPeriodConfig[];
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function SettingsPage() {
  const [form, setForm] = React.useState<SettingsState | null>(null);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then((data) => {
        if (data && data.campusName) {
          setForm({
            campusName: data.campusName,
            supportEmail: data.supportEmail,
            timeZone: data.timeZone || "Asia/Kolkata",
            academicYear: data.academicYear || "2026-2027",
            maintenanceMode: Boolean(data.maintenanceMode),
            emailOnInvite: Boolean(data.emailOnInvite),
            useGoogleForms: data.useGoogleForms !== false,
            lateThresholdCount: Number(data.lateThresholdCount ?? 3),
            lateThresholdDays: Number(data.lateThresholdDays ?? 30),
            defaultStudentPassword: data.defaultStudentPassword || "Student@123",
            geofenceType: data.geofenceType === "polygon" ? "polygon" : "circle",
            geofenceCenterLat: data.geofenceCenterLat ?? null,
            geofenceCenterLng: data.geofenceCenterLng ?? null,
            geofenceRadiusMeters: Number(data.geofenceRadiusMeters ?? 350),
            geofencePolygon: data.geofencePolygon ?? [],
            geofenceZones: data.geofenceZones ?? [],
            classPeriods: data.classPeriods ?? [],
          });
        }
      });
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to save settings");
        return;
      }
      toast.success("Campus settings saved");
    } finally {
      setSaving(false);
    }
  }

  if (!form) {
    return (
      <div className="p-8 text-center text-sm text-muted-foreground">
        Loading campus settings...
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <Settings className="h-6 w-6 text-primary" />
            Campus Settings
          </h1>
          <p className="text-sm text-muted-foreground">
            Super Admin configuration for campus identity, invites, thresholds, class periods, and geo-fencing
          </p>
        </div>
        <Button type="submit" disabled={saving}>
          <Save className="h-4 w-4" />
          {saving ? "Saving..." : "Save Settings"}
        </Button>
      </div>

      {/* General Campus Settings */}
      <Card>
        <CardHeader>
          <CardTitle>General &amp; System Controls</CardTitle>
          <CardDescription>
            Core campus settings applied across all 6 operational modules
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label>Campus Name</Label>
              <Input
                value={form.campusName}
                onChange={(e) => setForm({ ...form, campusName: e.target.value })}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>Support Email</Label>
              <Input
                type="email"
                value={form.supportEmail}
                onChange={(e) => setForm({ ...form, supportEmail: e.target.value })}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>Time Zone</Label>
              <Input
                value={form.timeZone}
                onChange={(e) => setForm({ ...form, timeZone: e.target.value })}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>Academic Year</Label>
              <Input
                value={form.academicYear}
                onChange={(e) => setForm({ ...form, academicYear: e.target.value })}
                required
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4 pt-2">
            <div className="flex items-center justify-between rounded-xl border border-border p-3.5">
              <div>
                <p className="text-sm font-medium">Maintenance Mode</p>
                <p className="text-xs text-muted-foreground">
                  Restrict portal access to Super Admin only
                </p>
              </div>
              <Switch
                checked={form.maintenanceMode}
                onCheckedChange={(c) => setForm({ ...form, maintenanceMode: c })}
              />
            </div>

            <div className="flex items-center justify-between rounded-xl border border-border p-3.5">
              <div>
                <p className="text-sm font-medium">Email people when invited</p>
                <p className="text-xs text-muted-foreground">
                  Send invite links automatically if email service is connected
                </p>
              </div>
              <Switch
                checked={form.emailOnInvite}
                onCheckedChange={(c) => setForm({ ...form, emailOnInvite: c })}
              />
            </div>

            <div className="flex items-center justify-between rounded-xl border border-border p-3.5 sm:col-span-2">
              <div>
                <p className="text-sm font-medium">Use Google Forms</p>
                <p className="text-xs text-muted-foreground">
                  When on and configured in .env, create Registration &amp; Feedback Google Forms on event approval and sync responses every 5 minutes (built-in student-only form always stays available as fallback).
                </p>
              </div>
              <Switch
                checked={form.useGoogleForms}
                onCheckedChange={(c) => setForm({ ...form, useGoogleForms: c })}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Latecomer & Student Import Defaults */}
      <Card>
        <CardHeader>
          <CardTitle>Late-Arrival Threshold &amp; Student Imports</CardTitle>
          <CardDescription>
            Used for HOD repeat-latecomer alerts and CSV student account creation
          </CardDescription>
        </CardHeader>
        <CardContent className="grid sm:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <Label>Late Arrivals Count</Label>
            <Input
              type="number"
              min={1}
              max={30}
              value={form.lateThresholdCount}
              onChange={(e) =>
                setForm({ ...form, lateThresholdCount: Number(e.target.value || 3) })
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label>Rolling Window (Days)</Label>
            <Input
              type="number"
              min={1}
              max={365}
              value={form.lateThresholdDays}
              onChange={(e) =>
                setForm({ ...form, lateThresholdDays: Number(e.target.value || 30) })
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label>Default Student Import Password</Label>
            <Input
              value={form.defaultStudentPassword}
              onChange={(e) =>
                setForm({ ...form, defaultStudentPassword: e.target.value })
              }
              minLength={6}
              required
            />
          </div>
        </CardContent>
      </Card>

      {/* Class Periods (Gate Pass Blocking) */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-primary" />
              Class Periods
            </CardTitle>
            <CardDescription>
              Gate pass applications during active class periods will be automatically blocked
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              setForm({
                ...form,
                classPeriods: [
                  ...form.classPeriods,
                  {
                    id: crypto.randomUUID(),
                    name: `Period ${form.classPeriods.length + 1}`,
                    startTime: "09:00",
                    endTime: "09:50",
                    days: ["Mon", "Tue", "Wed", "Thu", "Fri"],
                  },
                ],
              })
            }
          >
            <Plus className="h-4 w-4" />
            Add Period
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          {form.classPeriods.length === 0 ? (
            <p className="text-sm text-muted-foreground rounded-xl border border-dashed border-border p-4 text-center">
              No class periods configured yet. Click &quot;Add Period&quot; to define lecture windows.
            </p>
          ) : (
            form.classPeriods.map((p, idx) => (
              <div
                key={p.id}
                className="rounded-xl border border-border p-3.5 space-y-3"
              >
                <div className="grid sm:grid-cols-4 gap-3 items-end">
                  <div className="space-y-1">
                    <Label className="text-xs">Period Name</Label>
                    <Input
                      value={p.name}
                      onChange={(e) => {
                        const next = [...form.classPeriods];
                        next[idx] = { ...p, name: e.target.value };
                        setForm({ ...form, classPeriods: next });
                      }}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Start (24h)</Label>
                    <Input
                      type="time"
                      value={p.startTime}
                      onChange={(e) => {
                        const next = [...form.classPeriods];
                        next[idx] = { ...p, startTime: e.target.value };
                        setForm({ ...form, classPeriods: next });
                      }}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">End (24h)</Label>
                    <Input
                      type="time"
                      value={p.endTime}
                      onChange={(e) => {
                        const next = [...form.classPeriods];
                        next[idx] = { ...p, endTime: e.target.value };
                        setForm({ ...form, classPeriods: next });
                      }}
                    />
                  </div>
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="text-red-600"
                      onClick={() =>
                        setForm({
                          ...form,
                          classPeriods: form.classPeriods.filter((_, i) => i !== idx),
                        })
                      }
                    >
                      <Trash2 className="h-4 w-4" />
                      Remove
                    </Button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {DAYS.map((d) => {
                    const active = p.days.includes(d);
                    return (
                      <button
                        key={d}
                        type="button"
                        onClick={() => {
                          const next = [...form.classPeriods];
                          const days = active
                            ? p.days.filter((x) => x !== d)
                            : [...p.days, d];
                          next[idx] = { ...p, days };
                          setForm({ ...form, classPeriods: next });
                        }}
                        className={`rounded-lg px-2.5 py-1 text-xs font-medium border cursor-pointer ${
                          active
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-background text-muted-foreground border-border"
                        }`}
                      >
                        {d}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Campus Geo-Fence Boundary & Zones */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-primary" />
              Campus Geo-Fence Boundary &amp; Zones
            </CardTitle>
            <CardDescription>
              Configure campus perimeter and zones (Library, Canteen, Ground, Main Gate) for Gate Pass &amp; Crowd Map
            </CardDescription>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              setForm({
                ...form,
                geofenceZones: [
                  ...form.geofenceZones,
                  {
                    id: crypto.randomUUID(),
                    name: "New Zone",
                    type: "general",
                    lat: form.geofenceCenterLat ?? 12.9716,
                    lng: form.geofenceCenterLng ?? 77.5946,
                    radiusMeters: 60,
                    maxCapacity: 100,
                  },
                ],
              })
            }
          >
            <Plus className="h-4 w-4" />
            Add Zone
          </Button>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid sm:grid-cols-4 gap-3">
            <div className="space-y-1.5">
              <Label>Boundary Type</Label>
              <Select
                value={form.geofenceType}
                onValueChange={(v) =>
                  setForm({ ...form, geofenceType: v as "circle" | "polygon" })
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="circle">Circle (Center + Radius)</SelectItem>
                  <SelectItem value="polygon">Polygon</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Center Latitude</Label>
              <Input
                type="number"
                step="any"
                placeholder="e.g. 12.9716"
                value={form.geofenceCenterLat ?? ""}
                onChange={(e) =>
                  setForm({
                    ...form,
                    geofenceCenterLat: e.target.value ? Number(e.target.value) : null,
                  })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>Center Longitude</Label>
              <Input
                type="number"
                step="any"
                placeholder="e.g. 77.5946"
                value={form.geofenceCenterLng ?? ""}
                onChange={(e) =>
                  setForm({
                    ...form,
                    geofenceCenterLng: e.target.value ? Number(e.target.value) : null,
                  })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label>Radius (meters)</Label>
              <Input
                type="number"
                min={50}
                max={10000}
                value={form.geofenceRadiusMeters}
                onChange={(e) =>
                  setForm({
                    ...form,
                    geofenceRadiusMeters: Number(e.target.value || 350),
                  })
                }
              />
            </div>
          </div>

          {form.geofenceZones.length === 0 ? (
            <p className="text-sm text-muted-foreground rounded-xl border border-dashed border-border p-4 text-center">
              No campus zones configured yet. Add zones like Library, Canteen, Main Gate, or Sports Ground.
            </p>
          ) : (
            <div className="space-y-2.5">
              {form.geofenceZones.map((z, idx) => (
                <div
                  key={z.id}
                  className="grid sm:grid-cols-6 gap-2.5 items-end rounded-xl border border-border p-3"
                >
                  <div className="space-y-1 sm:col-span-2">
                    <Label className="text-xs">Zone Name</Label>
                    <Input
                      value={z.name}
                      onChange={(e) => {
                        const next = [...form.geofenceZones];
                        next[idx] = { ...z, name: e.target.value };
                        setForm({ ...form, geofenceZones: next });
                      }}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Lat</Label>
                    <Input
                      type="number"
                      step="any"
                      value={z.lat}
                      onChange={(e) => {
                        const next = [...form.geofenceZones];
                        next[idx] = { ...z, lat: Number(e.target.value) };
                        setForm({ ...form, geofenceZones: next });
                      }}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Lng</Label>
                    <Input
                      type="number"
                      step="any"
                      value={z.lng}
                      onChange={(e) => {
                        const next = [...form.geofenceZones];
                        next[idx] = { ...z, lng: Number(e.target.value) };
                        setForm({ ...form, geofenceZones: next });
                      }}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Max Crowd</Label>
                    <Input
                      type="number"
                      min={1}
                      value={z.maxCapacity}
                      onChange={(e) => {
                        const next = [...form.geofenceZones];
                        next[idx] = { ...z, maxCapacity: Number(e.target.value || 50) };
                        setForm({ ...form, geofenceZones: next });
                      }}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-red-600"
                    onClick={() =>
                      setForm({
                        ...form,
                        geofenceZones: form.geofenceZones.filter((_, i) => i !== idx),
                      })
                    }
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </form>
  );
}
