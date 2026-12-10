import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ApiError } from "../api/client.ts";
import { getRestaurantSettings, updateRestaurantSettings } from "../api/settings.ts";
import type { RestaurantSettings, WeeklyWindow } from "../types/settings.ts";
import { cn } from "../utils/cn.ts";

interface DayScheduleRow {
  weekday: number;
  label: string;
  isOpen: boolean;
  openingTime: string;
  closingTime: string;
}

interface SettingsFormState {
  name: string;
  timezone: string;
  currency: "LKR";
  defaultVisitMinutes: string;
  minReservationMinutes: string;
  maxReservationMinutes: string;
  noShowWarningMinutes: string;
  noShowCancelMinutes: string;
  freeSplitTurnSeconds: string;
  days: DayScheduleRow[];
}

const WEEKDAYS: Array<{ weekday: number; label: string }> = [
  { weekday: 0, label: "Sunday" },
  { weekday: 1, label: "Monday" },
  { weekday: 2, label: "Tuesday" },
  { weekday: 3, label: "Wednesday" },
  { weekday: 4, label: "Thursday" },
  { weekday: 5, label: "Friday" },
  { weekday: 6, label: "Saturday" },
];

function minutesToTimeInput(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(1440, totalMinutes));
  if (clamped === 1440) return "23:59";
  const hours = Math.floor(clamped / 60);
  const minutes = clamped % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function timeInputToMinutes(value: string, isClosing: boolean): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  if (isClosing && hours === 23 && minutes === 59) return 1440;
  return hours * 60 + minutes;
}

function buildFormState(settings: RestaurantSettings): SettingsFormState {
  const days = WEEKDAYS.map(({ weekday, label }) => {
    const window = settings.bookingHours.find((item) => item.weekday === weekday);
    if (!window) {
      return {
        weekday,
        label,
        isOpen: false,
        openingTime: "10:00",
        closingTime: "23:00",
      };
    }
    return {
      weekday,
      label,
      isOpen: true,
      openingTime: minutesToTimeInput(window.startMinute),
      closingTime: minutesToTimeInput(window.endMinute),
    };
  });

  return {
    name: settings.name || "Restora",
    timezone: settings.timezone || "Asia/Colombo",
    currency: "LKR",
    defaultVisitMinutes: String(settings.defaultVisitMinutes ?? 90),
    minReservationMinutes: String(settings.minReservationMinutes ?? 30),
    maxReservationMinutes: String(settings.maxReservationMinutes ?? 180),
    noShowWarningMinutes: String(settings.noShowWarningMinutes ?? 10),
    noShowCancelMinutes: String(settings.noShowCancelMinutes ?? 20),
    freeSplitTurnSeconds: String(settings.freeSplitTurnSeconds ?? 30),
    days,
  };
}

export function SettingsPage() {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<SettingsFormState | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const { data, isPending, error, refetch } = useQuery({
    queryKey: ["restaurant-settings"],
    queryFn: getRestaurantSettings,
  });

  useEffect(() => {
    if (data) {
      setForm(buildFormState(data));
      setValidationError(null);
    }
  }, [data]);

  const mutation = useMutation({
    mutationFn: updateRestaurantSettings,
    onSuccess: (updated) => {
      queryClient.setQueryData(["restaurant-settings"], updated);
      setForm(buildFormState(updated));
      setValidationError(null);
      toast.success("Restaurant settings saved.");
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        setValidationError(err.code);
        toast.error("Could not save settings.");
        return;
      }
      toast.error("Could not save settings.");
    },
  });

  const handleDiscard = () => {
    if (!data) return;
    setForm(buildFormState(data));
    setValidationError(null);
    toast.info("Unsaved changes discarded.");
  };

  const handleDayToggle = (weekday: number) => {
    setForm((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        days: prev.days.map((day) => (day.weekday === weekday ? { ...day, isOpen: !day.isOpen } : day)),
      };
    });
  };

  const handleDayTimeChange = (weekday: number, field: "openingTime" | "closingTime", value: string) => {
    setForm((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        days: prev.days.map((day) => (day.weekday === weekday ? { ...day, [field]: value } : day)),
      };
    });
  };

  const handleSave = (event: React.FormEvent) => {
    event.preventDefault();
    if (!form) return;

    const defaultVisitMinutes = Number(form.defaultVisitMinutes);
    const minReservationMinutes = Number(form.minReservationMinutes);
    const maxReservationMinutes = Number(form.maxReservationMinutes);
    const noShowWarningMinutes = Number(form.noShowWarningMinutes);
    const noShowCancelMinutes = Number(form.noShowCancelMinutes);
    const freeSplitTurnSeconds = Number(form.freeSplitTurnSeconds);

    if (
      !Number.isInteger(defaultVisitMinutes) ||
      defaultVisitMinutes < 15 ||
      defaultVisitMinutes > 480 ||
      !Number.isInteger(minReservationMinutes) ||
      minReservationMinutes < 15 ||
      minReservationMinutes > 480 ||
      !Number.isInteger(maxReservationMinutes) ||
      maxReservationMinutes < 15 ||
      maxReservationMinutes > 480
    ) {
      setValidationError("Session duration values must be whole numbers between 15 and 480 minutes.");
      return;
    }

    if (maxReservationMinutes < minReservationMinutes) {
      setValidationError("Maximum reservation duration must be at least the minimum duration.");
      return;
    }

    if (
      !Number.isInteger(noShowWarningMinutes) ||
      noShowWarningMinutes < 1 ||
      noShowWarningMinutes > 120 ||
      !Number.isInteger(noShowCancelMinutes) ||
      noShowCancelMinutes < 2 ||
      noShowCancelMinutes > 180 ||
      noShowCancelMinutes <= noShowWarningMinutes
    ) {
      setValidationError("No-show cancel delay must be greater than warning delay.");
      return;
    }

    if (!Number.isInteger(freeSplitTurnSeconds) || freeSplitTurnSeconds < 10 || freeSplitTurnSeconds > 300) {
      setValidationError("Free-queue split turn timer must be between 10 and 300 seconds.");
      return;
    }

    const bookingHours: WeeklyWindow[] = [];
    for (const day of form.days) {
      if (!day.isOpen) continue;
      const startMinute = timeInputToMinutes(day.openingTime, false);
      const endMinute = timeInputToMinutes(day.closingTime, true);
      if (startMinute === null || endMinute === null || endMinute <= startMinute) {
        setValidationError(`Check opening and closing times for ${day.label}.`);
        return;
      }
      bookingHours.push({
        weekday: day.weekday,
        startMinute,
        endMinute,
      });
    }

    setValidationError(null);
    mutation.mutate({
      name: form.name.trim() || "Restora",
      timezone: form.timezone.trim() || "Asia/Colombo",
      currency: "LKR",
      defaultVisitMinutes,
      minReservationMinutes,
      maxReservationMinutes,
      noShowWarningMinutes,
      noShowCancelMinutes,
      freeSplitTurnSeconds,
      bookingHours,
    });
  };

  if (isPending || !form) {
    return (
      <div className="border-lavender bg-surface rounded-2xl border p-6">
        <p className="text-secondary text-sm">Loading restaurant settings...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="border-lavender bg-surface rounded-2xl border p-6">
        <p className="text-heading text-sm font-bold">Could not load restaurant settings.</p>
        <button type="button" onClick={() => void refetch()} className="btn btn-secondary btn-sm mt-3">
          Retry
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-6">
      {validationError ? (
        <div className="border-lavender bg-surface rounded-xl border p-4">
          <p className="text-heading text-xs font-bold">{validationError}</p>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="border-lavender bg-surface rounded-2xl border p-5">
          <h2 className="text-heading text-base font-extrabold">Regional &amp; Currency</h2>
          <p className="text-secondary mt-1 text-xs">Read-only confirmation of regional defaults.</p>

          <div className="mt-4 space-y-4">
            <div>
              <label className="text-secondary block text-xs font-bold uppercase tracking-wider">Timezone</label>
              <input
                type="text"
                readOnly
                value={form.timezone}
                className="border-lavender bg-app text-heading mt-1.5 w-full rounded-xl border px-3.5 py-2 text-sm"
              />
            </div>

            <div>
              <label className="text-secondary block text-xs font-bold uppercase tracking-wider">Currency</label>
              <input
                type="text"
                readOnly
                value={form.currency}
                className="border-lavender bg-app text-heading mt-1.5 w-full rounded-xl border px-3.5 py-2 text-sm"
              />
            </div>
          </div>
        </section>

        <section className="border-lavender bg-surface rounded-2xl border p-5">
          <h2 className="text-heading text-base font-extrabold">Automation &amp; Session Timers</h2>
          <p className="text-secondary mt-1 text-xs">Configure visit duration, no-show thresholds, and split timers.</p>

          <div className="mt-4 space-y-3.5">
            <div className="flex items-center justify-between gap-4">
              <label htmlFor="defaultVisitMinutes" className="text-heading text-sm font-medium">
                Default Table Visit Duration (Minutes)
              </label>
              <input
                id="defaultVisitMinutes"
                type="number"
                min={15}
                max={480}
                value={form.defaultVisitMinutes}
                onChange={(e) => setForm((prev) => (prev ? { ...prev, defaultVisitMinutes: e.target.value } : prev))}
                className="border-lavender bg-surface text-heading w-24 rounded-xl border px-3 py-1.5 text-right text-sm"
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <label htmlFor="noShowWarningMinutes" className="text-heading text-sm font-medium">
                No-Show Email Warning Delay (Minutes)
              </label>
              <input
                id="noShowWarningMinutes"
                type="number"
                min={1}
                max={120}
                value={form.noShowWarningMinutes}
                onChange={(e) => setForm((prev) => (prev ? { ...prev, noShowWarningMinutes: e.target.value } : prev))}
                className="border-lavender bg-surface text-heading w-24 rounded-xl border px-3 py-1.5 text-right text-sm"
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <label htmlFor="noShowCancelMinutes" className="text-heading text-sm font-medium">
                No-Show Auto-Cancel Time (Minutes)
              </label>
              <input
                id="noShowCancelMinutes"
                type="number"
                min={2}
                max={180}
                value={form.noShowCancelMinutes}
                onChange={(e) => setForm((prev) => (prev ? { ...prev, noShowCancelMinutes: e.target.value } : prev))}
                className="border-lavender bg-surface text-heading w-24 rounded-xl border px-3 py-1.5 text-right text-sm"
              />
            </div>

            <div className="flex items-center justify-between gap-4">
              <label htmlFor="freeSplitTurnSeconds" className="text-heading text-sm font-medium">
                Free-Queue Split Turn Timer (Seconds)
              </label>
              <input
                id="freeSplitTurnSeconds"
                type="number"
                min={10}
                max={300}
                value={form.freeSplitTurnSeconds}
                onChange={(e) => setForm((prev) => (prev ? { ...prev, freeSplitTurnSeconds: e.target.value } : prev))}
                className="border-lavender bg-surface text-heading w-24 rounded-xl border px-3 py-1.5 text-right text-sm"
              />
            </div>
          </div>
        </section>
      </div>

      <section className="border-lavender bg-surface rounded-2xl border p-5">
        <h2 className="text-heading text-base font-extrabold">Weekly Operating Hours</h2>
        <p className="text-secondary mt-1 text-xs">Set Open or Closed status, opening time, and closing time for each day.</p>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-lavender border-b text-xs font-bold uppercase tracking-wider text-secondary">
                <th className="py-2.5 pr-4">Day</th>
                <th className="py-2.5 pr-4">Status</th>
                <th className="py-2.5 pr-4">Opening Time</th>
                <th className="py-2.5">Closing Time</th>
              </tr>
            </thead>
            <tbody>
              {form.days.map((day) => (
                <tr key={day.weekday} className="border-lavender border-b last:border-b-0">
                  <td className="text-heading py-3 pr-4 font-semibold">{day.label}</td>
                  <td className="py-3 pr-4">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={day.isOpen}
                      aria-label={`${day.label} status`}
                      onClick={() => handleDayToggle(day.weekday)}
                      className={cn("btn btn-sm", day.isOpen ? "btn-dark" : "btn-secondary")}
                    >
                      {day.isOpen ? "Open" : "Closed"}
                    </button>
                  </td>
                  <td className="py-3 pr-4">
                    <input
                      type="time"
                      disabled={!day.isOpen}
                      value={day.openingTime}
                      onChange={(e) => handleDayTimeChange(day.weekday, "openingTime", e.target.value)}
                      className="border-lavender bg-surface text-heading rounded-xl border px-3 py-1.5 text-sm disabled:opacity-50"
                    />
                  </td>
                  <td className="py-3">
                    <input
                      type="time"
                      disabled={!day.isOpen}
                      value={day.closingTime}
                      onChange={(e) => handleDayTimeChange(day.weekday, "closingTime", e.target.value)}
                      className="border-lavender bg-surface text-heading rounded-xl border px-3 py-1.5 text-sm disabled:opacity-50"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="border-lavender mt-6 flex flex-wrap items-center justify-end gap-3 border-t pt-4">
          <button
            type="button"
            onClick={handleDiscard}
            disabled={mutation.isPending}
            className="btn btn-secondary btn-sm"
          >
            Discard Changes
          </button>
          <button
            type="submit"
            disabled={mutation.isPending}
            className="btn btn-dark btn-sm"
          >
            {mutation.isPending ? "Saving..." : "Save Settings"}
          </button>
        </div>
      </section>
    </form>
  );
}
