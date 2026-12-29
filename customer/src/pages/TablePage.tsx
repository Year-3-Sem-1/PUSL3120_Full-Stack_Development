import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { ApiError } from "../api/client.ts";
import { getMySession, getScannedTable, type ScannedTable, type TableSession } from "../api/qr.ts";
import logoUrl from "../assets/logo.webp";
import { CheckIn } from "../components/CheckIn.tsx";
import { JoinTable } from "../components/JoinTable.tsx";
import { MenuBrowser } from "../components/MenuBrowser.tsx";
import { SessionActions } from "../components/SessionActions.tsx";
import { SessionGuests } from "../components/SessionGuests.tsx";
import { StartOrdering } from "../components/StartOrdering.tsx";
import { Button } from "../components/ui/index.ts";
import { useAuth } from "../hooks/useAuth.ts";
import { describeApiError } from "../utils/format.ts";
import { sessionMessage, tableAction } from "../utils/table-qr.ts";

/** The page a customer sees after scanning the QR code on a table's tablet. */
export function TablePage({ qrToken }: { qrToken: string }) {
  const [table, setTable] = useState<ScannedTable | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [reloads, setReloads] = useState(0);
  const [isOver, setIsOver] = useState(false);
  const reload = useCallback(() => setReloads((count) => count + 1), []);
  const handleEnded = useCallback(() => setIsOver(true), []);

  useEffect(() => {
    const controller = new AbortController();
    getScannedTable(qrToken, controller.signal)
      .then(setTable)
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setErrorCode(error instanceof ApiError ? error.code : "NETWORK_ERROR");
      });
    return () => controller.abort();
  }, [qrToken, reloads]);

  return (
    <div className="bg-app flex min-h-dvh flex-col">
      <header className="site-header border-lavender border-b shadow-soft">
        <div className="mx-auto w-full max-w-6xl px-4 py-3 sm:px-6 lg:px-8">
          <img src={logoUrl} alt="Restora" className="h-8 w-auto sm:h-9" />
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
        {isOver ? (
          <VisitOver />
        ) : errorCode ? (
          <TableError code={errorCode} />
        ) : table ? (
          <>
            <TableHero table={table} qrToken={qrToken} onOutdated={reload} onEnded={handleEnded} />
            <MenuBrowser />
          </>
        ) : (
          <p className="text-secondary py-16 text-center text-sm">Finding your table…</p>
        )}
      </main>
    </div>
  );
}

interface TableHeroProps {
  table: ScannedTable;
  qrToken: string;
  onOutdated: () => void;
  onEnded: () => void;
}

function TableHero({ table, qrToken, onOutdated, onEnded }: TableHeroProps) {
  const { status, user } = useAuth();
  const navigate = useNavigate();
  const [session, setSession] = useState<TableSession | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const close = useCallback(() => setIsOpen(false), []);
  const { label, message } = session
    ? { label: null, message: sessionMessage(table.tableType, session) }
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

  const handleSessionChange = useCallback(
    (latest: TableSession | null) => {
      if (latest) setSession(latest);
      else onEnded();
    },
    [onEnded],
  );

  const canCheckIn = table.tableType === "reservable" && table.state === "available";

  const handleAction = () => {
    // Checking in has its own login form.
    if (!canCheckIn && !user) {
      navigate("/login", { state: { from: `/t/${qrToken}` } });
      return;
    }
    setIsOpen(true);
  };

  const handleStarted = (started: TableSession) => {
    setSession(started);
    setIsOpen(false);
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
      {session ? <SessionGuests qrToken={qrToken} session={session} onChange={handleSessionChange} /> : null}
      {session?.isHost ? (
        <SessionActions qrToken={qrToken} session={session} onChange={handleSessionChange} />
      ) : null}
      {isOpen && table.state === "occupied" ? (
        <JoinTable qrToken={qrToken} tableLabel={table.label} onJoined={handleStarted} onClose={close} />
      ) : null}
      {isOpen && canCheckIn ? (
        <CheckIn qrToken={qrToken} tableLabel={table.label} onCheckedIn={handleStarted} onClose={close} />
      ) : null}
      {isOpen && table.state === "available" && !canCheckIn ? (
        <StartOrdering
          qrToken={qrToken}
          table={table}
          onStarted={handleStarted}
          onTaken={() => {
            setIsOpen(false);
            toast.info(describeApiError("SESSION_ALREADY_STARTED"));
            onOutdated();
          }}
          onClose={close}
        />
      ) : null}
    </section>
  );
}

function VisitOver() {
  return (
    <section role="status" className="surface-card rounded-3xl p-8 text-center">
      <h1 className="text-heading text-xl font-extrabold">Thank you for visiting</h1>
      <p className="text-secondary mt-2 text-sm leading-6">
        Your visit has ended. To order again, scan the QR code on a table's screen.
      </p>
      <Link to="/menu" className="btn btn-secondary btn-sm mt-5">
        Browse the menu
      </Link>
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