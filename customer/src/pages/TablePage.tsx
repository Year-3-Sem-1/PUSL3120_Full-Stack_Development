import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { ApiError } from "../api/client.ts";
import { getMySession, getScannedTable, type ScannedTable, type TableSession } from "../api/qr.ts";
import logoUrl from "../assets/logo.webp";
import { CheckIn } from "../components/CheckIn.tsx";
import { MenuBrowser } from "../components/MenuBrowser.tsx";
import { Button } from "../components/ui/index.ts";
import { useAuth } from "../hooks/useAuth.ts";
import { formatLocalTime } from "../utils/booking.ts";
import { tableAction } from "../utils/table-qr.ts";

/** The page a customer sees after scanning the QR code on a table's tablet. */
export function TablePage({ qrToken }: { qrToken: string }) {
  const [table, setTable] = useState<ScannedTable | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    getScannedTable(qrToken, controller.signal)
      .then(setTable)
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setErrorCode(error instanceof ApiError ? error.code : "NETWORK_ERROR");
      });
    return () => controller.abort();
  }, [qrToken]);

  return (
    <div className="bg-app flex min-h-dvh flex-col">
      <header className="site-header border-lavender border-b shadow-soft">
        <div className="mx-auto w-full max-w-6xl px-4 py-3 sm:px-6 lg:px-8">
          <img src={logoUrl} alt="Restora" className="h-8 w-auto sm:h-9" />
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
        {errorCode ? (
          <TableError code={errorCode} />
        ) : table ? (
          <>
            <TableHero table={table} qrToken={qrToken} />
            <MenuBrowser />
          </>
        ) : (
          <p className="text-secondary py-16 text-center text-sm">Finding your table…</p>
        )}
      </main>
    </div>
  );
}

function TableHero({ table, qrToken }: { table: ScannedTable; qrToken: string }) {
  const { status, user } = useAuth();
  const navigate = useNavigate();
  const [session, setSession] = useState<TableSession | null>(null);
  const [isCheckingIn, setIsCheckingIn] = useState(false);
  const closeCheckIn = useCallback(() => setIsCheckingIn(false), []);
  const { label, message } = session
    ? { label: null, message: `You are checked in. The table is yours until ${formatLocalTime(session.endsAt)}.` }
    : tableAction(table);
  const customerId = user?.id;

  // Finds the session again if the customer reloads the page or scans a second time.
  useEffect(() => {
    if (!customerId || table.state !== "occupied") return;
    const controller = new AbortController();
    getMySession(qrToken, controller.signal)
      .then(setSession)
      .catch(() => {});
    return () => controller.abort();
  }, [qrToken, customerId, table.state]);

  const canCheckIn = table.tableType === "reservable" && table.state === "available";

  const handleAction = () => {
    if (canCheckIn) {
      setIsCheckingIn(true);
      return;
    }
    if (!user) {
      navigate("/login", { state: { from: `/t/${qrToken}` } });
      return;
    }
    toast.info("This step is coming soon.");
  };

  return (
    <section className="hero-surface rounded-3xl p-6 sm:p-8">
      <div className="flex flex-wrap gap-2">
        <span className="badge badge-on-dark">{table.hall}</span>
        <span className="badge badge-on-dark-muted">Seats {table.capacity}</span>
      </div>
      <h1 className="text-inverse mt-4 text-3xl font-extrabold tracking-tight">Table {table.label}</h1>
      <p className="text-inverse mt-2 text-sm leading-6">{message}</p>
      {label ? (
        <>
          <Button size="lg" className="mt-5 w-full sm:w-auto" disabled={status === "loading"} onClick={handleAction}>
            {label}
          </Button>
          {status === "unauthenticated" && !canCheckIn ? (
            <p className="text-inverse mt-2 text-xs">You will be asked to log in first.</p>
          ) : null}
        </>
      ) : null}
      {isCheckingIn ? (
        <CheckIn
          qrToken={qrToken}
          tableLabel={table.label}
          onCheckedIn={(started) => {
            setSession(started);
            setIsCheckingIn(false);
          }}
          onClose={closeCheckIn}
        />
      ) : null}
    </section>
  );
}

function TableError({ code }: { code: string }) {
  const expired = code === "QR_EXPIRED";
  return (
    <section role="alert" className="surface-card rounded-3xl p-8 text-center">
      <h1 className="text-heading text-xl font-extrabold">
        {expired ? "This QR code has expired" : "We could not load this table"}
      </h1>
      <p className="text-secondary mt-2 text-sm leading-6">
        {expired
          ? "Codes change after every visit. Scan the one on the table's screen now."
          : "Check your connection, then scan the QR code again."}
      </p>
      <Link to="/menu" className="btn btn-secondary btn-sm mt-5">
        Browse the menu
      </Link>
    </section>
  );
}