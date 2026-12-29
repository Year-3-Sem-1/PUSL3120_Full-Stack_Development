import { useEffect, useRef, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import logo from "../assets/logo.webp";
import { ApiError, type DeviceTable, getDeviceStatus, type TableReservation } from "../lib/api.ts";
import { clearDevice, loadDevice } from "../lib/device-storage.ts";
import { QRCodeSVG } from "qrcode.react";
import { tableQrLink } from "../lib/customer-link.ts";
import { openTableSocket } from "../lib/table-socket.ts";

// The socket reports changes at once. This slower check covers what it can't:
// missed messages, and telling the admin app that this tablet is still online.
const checkIntervalMs = 30_000;
const retryMs = 5_000;
const staffHoldMs = 1_500;
const qrShowMs = 60_000;

const tableTypeLabel = { "walk-in": "Dine-in", reservable: "Reservation" } as const;

// Cleaning and start codes end because time passes, so no message is sent. Check right after.
function msUntilNextCheck(table: DeviceTable) {
  const endsAt = table.state === "cleaning" ? table.cleaningUntil : table.startCode?.expiresAt;
  if (!endsAt) return checkIntervalMs;
  const msLeft = new Date(endsAt).getTime() - Date.now();
  return Math.min(checkIntervalMs, Math.max(1_000, msLeft + 500));
}

export function DisplayPage() {
  const [device] = useState(loadDevice);
  if (!device) return <Navigate to="/setup" replace />;
  return <PairedDisplay deviceToken={device.deviceToken} fallbackLabel={device.tableLabel} />;
}

function PairedDisplay({ deviceToken, fallbackLabel }: { deviceToken: string; fallbackLabel: string }) {
  const navigate = useNavigate();
  const [table, setTable] = useState<DeviceTable | null>(null);
  const [reservation, setReservation] = useState<TableReservation | null>(null);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let controller = new AbortController();
    let timer: number | undefined;

    async function refresh() {
      // Drop any check already waiting or running, so an old answer can't
      // arrive late and replace a newer one.
      window.clearTimeout(timer);
      controller.abort();
      controller = new AbortController();
      const { signal } = controller;
      let nextCheckMs = retryMs;

      try {
        const status = await getDeviceStatus(deviceToken, signal);
        if (signal.aborted) return;
        setTable(status.table);
        setReservation(status.reservation);
        setOffline(false);
        nextCheckMs = msUntilNextCheck(status.table);
        // Opens the line again if the server had closed or refused it.
        if (!socket.active) socket.connect();
      } catch (caught) {
        if (signal.aborted) return;
        if (caught instanceof ApiError && caught.status === 401) {
          // Unpaired by an admin, or another tablet was paired to this table.
          clearDevice();
          navigate("/setup", { replace: true, state: { reason: "unpaired" } });
          return;
        }
        // Network or server trouble: keep showing the last known state.
        setOffline(true);
      }
      timer = window.setTimeout(refresh, nextCheckMs);
    }

    const socket = openTableSocket(deviceToken, refresh);
    void refresh();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      socket.disconnect();
    };
  }, [deviceToken, navigate]);

  useScreenWakeLock();

  const label = table?.label ?? fallbackLabel;

  return (
    <main className="relative flex min-h-full flex-col bg-ink text-white select-none">
      <header className="flex items-center justify-between px-8 pt-8">
        {/* The wordmark is dark, so it sits on a light chip to stay readable on the navy screen. */}
        <span className="rounded-xl bg-white px-3 py-2">
          <img src={logo} alt="Restora" className="h-6 w-auto max-w-[8rem] object-contain" />
        </span>
        {table && (
          <span className="rounded-full bg-white/10 px-4 py-1.5 text-sm font-medium">
            {tableTypeLabel[table.tableType]} · {table.capacity} seats
          </span>
        )}
      </header>

      <section className="flex flex-1 flex-col items-center justify-center gap-6 px-8 text-center">
        <p className="text-sm font-semibold tracking-[0.3em] text-white/60 uppercase">{table?.hall ?? "Table"}</p>
        <h1 className="text-[clamp(5rem,22vw,14rem)] leading-none font-extrabold tracking-tight text-brand">
          {label}
        </h1>
        <StateMessage table={table} reservation={reservation} />
      </section>

      <footer className="flex items-center justify-between px-8 pb-6 text-xs text-white/40">
        <span aria-live="polite">{offline ? "Reconnecting to Restora…" : ""}</span>
        <StaffSetupButton onActivate={() => navigate("/setup")} />
      </footer>
    </main>
  );
}

function StateMessage({ table, reservation }: { table: DeviceTable | null; reservation: TableReservation | null }) {
  if (!table) return <p className="text-xl text-white/70">Connecting…</p>;

  switch (table.state) {
    case "inactive":
      return <p className="text-2xl font-medium text-white/80">Not in service</p>;
    case "cleaning":
      return <CleaningMessage until={table.cleaningUntil} />;
    case "occupied":
      return <OccupiedMessage qrToken={table.qrToken} />;
    case "available":
      return (
        <div className="flex flex-col items-center gap-4">
          {reservation && (
            <p className="text-3xl font-bold text-brand">Reserved for {formatTime(reservation)}</p>
          )}
          <div className="flex flex-wrap items-center justify-center gap-10">
            {table.startCode && <StartCode code={table.startCode.code} />}
            {table.qrToken ? (
              <TableQr qrToken={table.qrToken} />
            ) : (
              <p className="text-xl text-white/70">Preparing QR code…</p>
            )}
          </div>
          <p className="text-2xl font-medium">
            {table.tableType === "reservable" ? "Scan to check in" : "Scan to order"}
          </p>
        </div>
      );
  }
}

function formatTime({ startsAt, timezone }: TableReservation) {
  return new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: timezone }).format(
    new Date(startsAt),
  );
}

// The QR stays next to the code, so nobody can hide it by pressing Start from far away.
function StartCode({ code }: { code: string }) {
  return (
    <div role="status" className="flex flex-col items-center gap-2">
      <p className="text-2xl font-medium">Type this code on your phone</p>
      <p className="text-8xl font-extrabold tracking-[0.15em] text-brand tabular-nums">{code}</p>
    </div>
  );
}

// QR codes need dark modules on a light background with a quiet margin to
// scan reliably, so the code sits on a white card on the navy screen.
function TableQr({ qrToken }: { qrToken: string }) {
  return (
    <div className="rounded-3xl bg-white p-5">
      <QRCodeSVG value={tableQrLink(qrToken)} size={224} level="M" />
    </div>
  );
}

// During a session the QR is hidden so passers-by don't scan it. Guests can
// show it for a minute at a time, as often as they like, so friends can join.
function OccupiedMessage({ qrToken }: { qrToken: string | null }) {
  const [showQr, setShowQr] = useState(false);

  useEffect(() => {
    if (!showQr) return;
    const timer = window.setTimeout(() => setShowQr(false), qrShowMs);
    return () => window.clearTimeout(timer);
  }, [showQr]);

  if (showQr && qrToken) {
    return (
      <div className="flex flex-col items-center gap-4">
        <TableQr qrToken={qrToken} />
        <p className="text-2xl font-medium">Scan to join</p>
        <button
          type="button"
          onClick={() => setShowQr(false)}
          className="rounded-full px-5 py-2 text-white/70 hover:text-white"
        >
          Hide QR
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-6">
      <p className="text-2xl font-medium text-white/80">Enjoy your meal</p>
      {qrToken && (
        <button
          type="button"
          onClick={() => setShowQr(true)}
          className="rounded-full bg-brand px-6 py-3 text-lg font-semibold text-ink"
        >
          Show QR
        </button>
      )}
    </div>
  );
}

function CleaningMessage({ until }: { until: string | null }) {
  const now = useNow(1_000);
  const secondsLeft = until ? Math.max(0, Math.ceil((new Date(until).getTime() - now) / 1000)) : 0;
  const minutes = Math.floor(secondsLeft / 60);
  const seconds = String(secondsLeft % 60).padStart(2, "0");

  return (
    <div className="flex flex-col items-center gap-2">
      <p className="text-2xl font-medium text-white/80">Being prepared</p>
      <p className="text-5xl font-bold text-brand tabular-nums">
        {minutes}:{seconds}
      </p>
    </div>
  );
}

// The current time, refreshed every `intervalMs`, so a countdown re-renders.
function useNow(intervalMs: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}

// Guests should not open the setup screen by accident, so staff press and hold.
function StaffSetupButton({ onActivate }: { onActivate: () => void }) {
  const timer = useRef<number | undefined>(undefined);
  const [holding, setHolding] = useState(false);

  const start = () => {
    setHolding(true);
    timer.current = window.setTimeout(() => {
      setHolding(false);
      onActivate();
    }, staffHoldMs);
  };
  const stop = () => {
    setHolding(false);
    window.clearTimeout(timer.current);
  };

  useEffect(() => () => window.clearTimeout(timer.current), []);

  return (
    <button
      type="button"
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(event) => event.preventDefault()}
      className={`rounded-full px-3 py-1.5 transition ${holding ? "bg-white/20 text-white" : "hover:text-white/70"}`}
    >
      {holding ? "Keep holding…" : "Staff: hold for setup"}
    </button>
  );
}

// Keeps the tablet screen on while the display is showing, where supported.
function useScreenWakeLock() {
  useEffect(() => {
    if (!("wakeLock" in navigator)) return;
    let sentinel: WakeLockSentinel | null = null;
    let released = false;

    const acquire = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        sentinel = await navigator.wakeLock.request("screen");
        if (released) void sentinel.release();
      } catch {
        // Not allowed (e.g. low battery or no user gesture yet); the screen may sleep.
      }
    };

    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => {
      released = true;
      document.removeEventListener("visibilitychange", acquire);
      void sentinel?.release();
    };
  }, []);
}
