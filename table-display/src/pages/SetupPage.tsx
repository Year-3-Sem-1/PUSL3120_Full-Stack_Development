import { type FormEvent, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import logo from "../assets/logo.webp";
import {
  ApiError,
  errorMessage,
  listTables,
  pairDevice,
  type PairableTable,
  type StaffUser,
  staffLogin,
  staffLogout,
} from "../lib/api.ts";
import { loadDevice, saveDevice } from "../lib/device-storage.ts";

type StaffSession = { user: StaffUser; accessToken: string };

const tableTypeLabel = { "walk-in": "Dine-in", reservable: "Reservation" } as const;

export function SetupPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const unpaired = (location.state as { reason?: string } | null)?.reason === "unpaired";
  const currentDevice = useMemo(() => loadDevice(), []);

  const [session, setSession] = useState<StaffSession | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // A previous setup may have been abandoned while a staff member was signed
    // in. Clear that session so no staff login is ever left on the tablet.
    void staffLogout();
  }, []);

  // A 401 after login means the short-lived access token expired (or the
  // account was disabled), so go back to the sign-in step.
  function handleStaffError(caught: unknown) {
    if (caught instanceof ApiError && (caught.status === 401 || caught.status === 403)) {
      setSession(null);
      setError("Your staff session has ended. Please sign in again.");
      void staffLogout();
      return;
    }
    setError(errorMessage(caught));
  }

  async function cancel() {
    setSession(null);
    await staffLogout();
    if (currentDevice) navigate("/", { replace: true });
  }

  return (
    <main className="flex min-h-full items-center justify-center p-6">
      <div className="w-full max-w-md">
        <div className="mb-6">
          {/* The logo is a wide wordmark, so size it by height and keep its proportions. */}
          <img src={logo} alt="Restora" className="h-8 w-auto max-w-[10rem] object-contain" />
          <h1 className="mt-3 text-xl font-bold">Table display setup</h1>
        </div>

        {unpaired && (
          <Notice tone="warning">
            This screen was unpaired or paired to another tablet. A staff member needs to pair it again.
          </Notice>
        )}
        {currentDevice && !session && (
          <Notice tone="info">
            This screen is paired to <strong>{currentDevice.tableLabel}</strong>. Pairing again moves it to the table
            you choose. <Link to="/" className="font-semibold underline">Back to display</Link>
          </Notice>
        )}

        <section className="rounded-3xl border border-lavender bg-white p-6 shadow-sm">
          {session ? (
            <ChooseTableStep
              session={session}
              currentTableId={currentDevice?.tableId ?? null}
              onError={handleStaffError}
              onCancel={cancel}
              onPair={async (table) => {
                setError(null);
                try {
                  const paired = await pairDevice(session.accessToken, table.id, currentDevice?.deviceToken);
                  saveDevice({ deviceToken: paired.deviceToken, tableId: paired.table.id, tableLabel: paired.table.label });
                  // Pairing is done: drop the staff session before showing the display.
                  setSession(null);
                  await staffLogout();
                  navigate("/", { replace: true });
                } catch (caught) {
                  handleStaffError(caught);
                }
              }}
            />
          ) : (
            <LoginStep
              onSignedIn={(signedIn) => {
                setError(null);
                setSession(signedIn);
              }}
              onError={(caught) => setError(errorMessage(caught))}
            />
          )}

          {error && (
            <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
              {error}
            </p>
          )}
        </section>

        <p className="mt-4 text-center text-xs text-muted">
          Staff only. You are signed out automatically once the screen is paired.
        </p>
      </div>
    </main>
  );
}

function LoginStep({
  onSignedIn,
  onError,
}: {
  onSignedIn: (session: StaffSession) => void;
  onError: (error: unknown) => void;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      onSignedIn(await staffLogin(email.trim(), password));
    } catch (caught) {
      onError(caught);
    } finally {
      setPassword("");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Staff sign in</h2>
        <p className="text-sm text-muted">Use a kitchen or admin account to pair this screen with a table.</p>
      </div>
      <Field label="Email">
        <input
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className={inputClass}
        />
      </Field>
      <Field label="Password">
        <input
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className={inputClass}
        />
      </Field>
      <button type="submit" disabled={busy} className={primaryButtonClass}>
        {busy ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}

function ChooseTableStep({
  session,
  currentTableId,
  onPair,
  onCancel,
  onError,
}: {
  session: StaffSession;
  currentTableId: string | null;
  onPair: (table: PairableTable) => Promise<void>;
  onCancel: () => Promise<void>;
  onError: (error: unknown) => void;
}) {
  const [tables, setTables] = useState<PairableTable[] | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [busy, setBusy] = useState(false);
  // Kept in a ref so the table list loads once per staff session, not on every render.
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onErrorRef.current = onError;
  });

  useEffect(() => {
    let cancelled = false;
    listTables(session.accessToken)
      .then((loaded) => {
        if (!cancelled) setTables(loaded);
      })
      .catch((caught: unknown) => {
        if (!cancelled) onErrorRef.current(caught);
      });
    return () => {
      cancelled = true;
    };
  }, [session.accessToken]);

  const selected = tables?.find((table) => table.id === selectedId) ?? null;
  const replacingOther = Boolean(selected?.paired && selected.id !== currentTableId);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!selected) return;
    setBusy(true);
    await onPair(selected);
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Choose this screen's table</h2>
        <p className="text-sm text-muted">Signed in as {session.user.name}.</p>
      </div>

      <Field label="Table">
        <select
          required
          value={selectedId}
          disabled={!tables}
          onChange={(event) => setSelectedId(event.target.value)}
          className={inputClass}
        >
          <option value="" disabled>
            {tables ? (tables.length ? "Select a table" : "No active tables") : "Loading tables…"}
          </option>
          {tables?.map((table) => (
            <option key={table.id} value={table.id}>
              {table.label} · {tableTypeLabel[table.tableType]} · {table.capacity} seats · {table.hall}
              {table.paired ? (table.id === currentTableId ? " (this screen)" : " (already paired)") : ""}
            </option>
          ))}
        </select>
      </Field>

      {replacingOther && (
        <Notice tone="warning">
          {selected?.label} already has a screen. Pairing this one will switch the other screen off.
        </Notice>
      )}

      <div className="flex gap-3">
        <button type="button" onClick={() => void onCancel()} disabled={busy} className={secondaryButtonClass}>
          Cancel
        </button>
        <button type="submit" disabled={!selected || busy} className={primaryButtonClass}>
          {busy ? "Pairing…" : "Pair this screen"}
        </button>
      </div>
    </form>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium">{label}</span>
      {children}
    </label>
  );
}

function Notice({ tone, children }: { tone: "info" | "warning"; children: ReactNode }) {
  const toneClass = tone === "warning" ? "border-brand/50 bg-brand/10" : "border-lavender bg-white";
  return <div className={`mb-4 rounded-2xl border px-4 py-3 text-sm ${toneClass}`}>{children}</div>;
}

const inputClass =
  "w-full rounded-xl border border-lavender bg-white px-4 py-3 text-base outline-none focus:border-brand focus:ring-2 focus:ring-brand/30 disabled:opacity-60";
const primaryButtonClass =
  "flex-1 w-full rounded-xl bg-ink px-4 py-3 text-base font-semibold text-white transition hover:bg-ink/90 disabled:cursor-not-allowed disabled:opacity-50";
const secondaryButtonClass =
  "rounded-xl border border-lavender bg-white px-4 py-3 text-base font-semibold transition hover:bg-canvas disabled:opacity-50";
