import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { ApiError } from "../api/client.ts";
import {
  addCustomerCartItem,
  endCustomerTableSession,
  getCustomerTableSession,
  getPublicTableOverview,
  joinCustomerTableSession,
  payCustomerCheckout,
  startCustomerCheckout,
  startCustomerTableSession,
  type CustomerTableSession,
  type PublicTableOverview,
  type SplitMode,
} from "../api/tables.ts";
import { SiteHeader } from "../components/SiteHeader.tsx";
import { useAuth } from "../hooks/useAuth.ts";
import { cn } from "../utils/cn.ts";
import { initialsFor } from "../utils/format.ts";

const QUICK_MENU_ITEMS = [
  { name: "Margherita Pizza", unitPriceLkr: 1800 },
  { name: "Truffle Mushroom Pasta", unitPriceLkr: 1450 },
  { name: "Caesar Salad", unitPriceLkr: 750 },
  { name: "Iced Tea", unitPriceLkr: 825 },
  { name: "Fresh Lime Soda", unitPriceLkr: 225 },
] as const;

const SPLIT_LABELS: Record<SplitMode, string> = {
  "free-queue": "Free Queue",
  percentage: "Percentage",
  "fixed-amount": "Fixed Amount",
};

function formatLkr(amount: number): string {
  return `LKR ${new Intl.NumberFormat("en-US").format(amount)}`;
}

const errorMap: Record<string, string> = {
  TABLE_NOT_FOUND: "We could not find a dining table for this QR code.",
  TABLE_NOT_ACTIVE: "This table is currently inactive.",
  ACTIVE_SESSION_EXISTS: "A dining session is already active at this table. Join with the 4-digit PIN.",
  INVALID_JOIN_PIN: "That 4-digit Join PIN does not match the active table session.",
  TABLE_AT_CAPACITY: "This table has reached its maximum seat capacity.",
  PARTY_EXCEEDS_CAPACITY: "Party size exceeds this table's maximum seat capacity.",
  CART_IN_CHECKOUT: "The cart is currently in checkout.",
  EMPTY_CART: "Add at least one item before starting checkout.",
  ONLY_HOST_CAN_END: "Only the session host can end the dining session.",
};

function describeTableError(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    return errorMap[error.code] ?? fallback;
  }
  return fallback;
}

export function TableQrPage() {
  const { slug = "" } = useParams();
  const { status: authStatus, user } = useAuth();
  const isAuthenticated = authStatus === "authenticated" && Boolean(user);

  const [publicInfo, setPublicInfo] = useState<PublicTableOverview["table"] | null>(null);
  const [sessionData, setSessionData] = useState<CustomerTableSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [working, setWorking] = useState(false);

  const [partySize, setPartySize] = useState("2");
  const [joinPin, setJoinPin] = useState("");
  const [splitMode, setSplitMode] = useState<SplitMode>("free-queue");
  const [customPayAmount, setCustomPayAmount] = useState("");

  const loadTable = useCallback(async () => {
    if (!slug) {
      setLoadError("Invalid table QR link.");
      setLoading(false);
      return;
    }

    try {
      const overview = await getPublicTableOverview(slug);
      setPublicInfo(overview.table);
      setLoadError(null);

      if (isAuthenticated) {
        const customerSession = await getCustomerTableSession(slug);
        setSessionData(customerSession);
        if (customerSession.session) {
          setSplitMode(customerSession.session.splitMode);
        }
      } else {
        setSessionData(null);
      }
    } catch (error) {
      setLoadError(describeTableError(error, "Could not load this table."));
    } finally {
      setLoading(false);
    }
  }, [slug, isAuthenticated]);

  useEffect(() => {
    void loadTable();
  }, [loadTable]);

  useEffect(() => {
    if (!isAuthenticated || !slug) return;
    const timer = window.setInterval(() => {
      void loadTable();
    }, 4000);
    return () => window.clearInterval(timer);
  }, [isAuthenticated, slug, loadTable]);

  const handleStartSession = async (event: FormEvent) => {
    event.preventDefault();
    if (!publicInfo) return;
    setWorking(true);
    try {
      const parsedSize = Math.max(
        1,
        Math.min(publicInfo.capacity, Number.parseInt(partySize, 10) || 1),
      );
      const next = await startCustomerTableSession(slug, parsedSize);
      setSessionData(next);
      toast.success(`Welcome to Table ${next.table.label}!`, {
        description: next.session ? `Share Join PIN ${next.session.joinPin} with your table.` : undefined,
      });
      await loadTable();
    } catch (error) {
      toast.error("Could not start session", {
        description: describeTableError(error, "Please try again."),
      });
    } finally {
      setWorking(false);
    }
  };

  const handleJoinSession = async (event: FormEvent) => {
    event.preventDefault();
    setWorking(true);
    try {
      const next = await joinCustomerTableSession(slug, joinPin.trim());
      setSessionData(next);
      setJoinPin("");
      toast.success(`Joined Table ${next.table.label}!`);
      await loadTable();
    } catch (error) {
      toast.error("Could not join table", {
        description: describeTableError(error, "Check the 4-digit PIN and try again."),
      });
    } finally {
      setWorking(false);
    }
  };

  const handleAddItem = async (name: string, unitPriceLkr: number) => {
    setWorking(true);
    try {
      const next = await addCustomerCartItem(slug, { name, unitPriceLkr, quantity: 1 });
      setSessionData(next);
      toast.success(`Added ${name} to Round ${next.session?.currentRound ?? 1}.`);
      await loadTable();
    } catch (error) {
      toast.error("Could not add item", {
        description: describeTableError(error, "Please try again."),
      });
    } finally {
      setWorking(false);
    }
  };

  const handleStartCheckout = async () => {
    setWorking(true);
    try {
      const next = await startCustomerCheckout(slug, splitMode);
      setSessionData(next);
      toast.success("Checkout opened for your table.");
      await loadTable();
    } catch (error) {
      toast.error("Could not start checkout", {
        description: describeTableError(error, "Please try again."),
      });
    } finally {
      setWorking(false);
    }
  };

  const handlePay = async (amountLkr: number) => {
    if (!Number.isFinite(amountLkr) || amountLkr <= 0) {
      toast.error("Enter a valid LKR amount.");
      return;
    }
    setWorking(true);
    try {
      const next = await payCustomerCheckout(slug, Math.round(amountLkr));
      setSessionData(next);
      setCustomPayAmount("");
      toast.success(`Payment of ${formatLkr(Math.round(amountLkr))} recorded.`);
      await loadTable();
    } catch (error) {
      toast.error("Payment failed", {
        description: describeTableError(error, "Please try again."),
      });
    } finally {
      setWorking(false);
    }
  };

  const handleEndSession = async () => {
    setWorking(true);
    try {
      const next = await endCustomerTableSession(slug);
      setSessionData(next);
      toast.success(`Ended session for Table ${next.table.label}.`);
      await loadTable();
    } catch (error) {
      toast.error("Could not end session", {
        description: describeTableError(error, "Please try again."),
      });
    } finally {
      setWorking(false);
    }
  };

  const table = sessionData?.table ?? publicInfo;
  const session = sessionData?.session ?? null;
  const inCheckout = table?.status === "in-checkout";

  return (
    <div className="bg-app flex min-h-dvh flex-col">
      <SiteHeader />

      <main className="flex-1 px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
        <div className="mx-auto w-full max-w-4xl space-y-6">
          {loading ? (
            <section className="surface-card p-8 text-center">
              <div className="mx-auto flex justify-center">
                <div className="loading-bar" role="progressbar" aria-label="Loading table" />
              </div>
              <p className="text-heading mt-4 text-sm font-extrabold">Resolving tabletop QR...</p>
            </section>
          ) : loadError || !table ? (
            <section className="surface-card p-8 text-center">
              <p className="text-secondary text-[0.65rem] font-extrabold uppercase tracking-[0.18em]">
                Tabletop QR
              </p>
              <h1 className="text-heading mt-2 text-2xl font-extrabold">Table not found</h1>
              <p className="text-secondary mt-2 text-sm">{loadError ?? "Invalid QR code."}</p>
              <Link to="/" className="btn btn-primary mt-6">
                Back to Restora Home
              </Link>
            </section>
          ) : (
            <>
              {/* Table Hero */}
              <section className="hero-surface animate-fade-up rounded-[1.75rem] p-6 sm:p-8">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="badge badge-on-dark">{table.hall}</span>
                    <span className="badge badge-on-dark-muted">{table.capacity} Pax</span>
                  </div>
                  <span className="badge badge-on-dark">
                    <span className="status-dot bg-[#f5a623]" />
                    {table.status.replace("-", " ")}
                  </span>
                </div>

                <h1 className="text-inverse mt-5 text-3xl font-extrabold tracking-tight sm:text-4xl">
                  Table {table.label}
                </h1>
                <p className="text-inverse-70 mt-2 text-sm">
                  {session
                    ? `Session active · Round ${session.currentRound} · Join PIN ${session.joinPin}`
                    : table.status === "free"
                      ? "This table is open and ready for walk-in dining."
                      : table.status === "inactive"
                        ? "This table is currently disabled from service."
                        : "A dining session is currently active at this table."}
                </p>
              </section>

              {!isAuthenticated ? (
                <section className="surface-card p-6 sm:p-8">
                  <h2 className="text-heading text-xl font-extrabold">Sign in to use Table {table.label}</h2>
                  <p className="text-secondary mt-2 text-sm leading-6">
                    Log in or create a Restora customer account to start a dining session or join your group with the 4-digit PIN.
                  </p>
                  <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                    <Link
                      to="/login"
                      state={{ from: `/t/${slug}` }}
                      className="btn btn-primary"
                    >
                      Log in to continue
                    </Link>
                    <Link to="/signup" className="btn btn-secondary">
                      Create customer account
                    </Link>
                  </div>
                </section>
              ) : !table.isActive ? (
                <section className="surface-card p-6 text-center sm:p-8">
                  <h2 className="text-heading text-lg font-extrabold">Table Currently Inactive</h2>
                  <p className="text-secondary mt-2 text-sm">
                    Please check with Restora staff or scan an active table QR code.
                  </p>
                </section>
              ) : sessionData?.joined && session ? (
                <div className="grid gap-6 lg:grid-cols-2">
                  {/* Left: Group & Quick Order */}
                  <section className="surface-card space-y-5 p-6">
                    <div className="flex items-center justify-between gap-2 border-b border-lavender pb-4">
                      <div>
                        <p className="text-secondary text-[0.62rem] font-extrabold uppercase tracking-[0.16em]">
                          Group Session
                        </p>
                        <h2 className="text-heading mt-1 text-lg font-extrabold">
                          4-Digit Join PIN:{" "}
                          <span className="font-mono-code rounded-lg bg-lavender-light px-2 py-0.5">
                            {session.joinPin}
                          </span>
                        </h2>
                      </div>
                      <span className="badge badge-neutral">
                        {session.groupMembers.length}/{table.capacity} Pax
                      </span>
                    </div>

                    <ul className="space-y-2">
                      {session.groupMembers.map((member) => (
                        <li
                          key={member.id}
                          className="surface-muted flex items-center justify-between rounded-xl px-3.5 py-2.5"
                        >
                          <div className="flex items-center gap-2.5">
                            <span
                              className={cn(
                                "monogram h-8 w-8 text-[0.65rem]",
                                member.isHost ? "monogram-accent" : "monogram-lavender",
                              )}
                            >
                              {initialsFor(member.name)}
                            </span>
                            <span className="text-heading text-sm font-bold">{member.name}</span>
                          </div>
                          {member.isHost ? <span className="badge badge-dark">Host</span> : null}
                        </li>
                      ))}
                    </ul>

                    {!inCheckout ? (
                      <div className="border-t border-lavender pt-4">
                        <p className="text-heading text-xs font-extrabold uppercase tracking-[0.14em]">
                          Add Items to Round {session.currentRound}
                        </p>
                        <div className="mt-3 grid gap-2">
                          {QUICK_MENU_ITEMS.map((dish) => (
                            <div
                              key={dish.name}
                              className="surface-muted flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5"
                            >
                              <div>
                                <p className="text-heading text-xs font-extrabold">{dish.name}</p>
                                <p className="text-secondary text-[0.72rem] font-semibold">
                                  {formatLkr(dish.unitPriceLkr)}
                                </p>
                              </div>
                              <button
                                type="button"
                                disabled={working}
                                onClick={() => void handleAddItem(dish.name, dish.unitPriceLkr)}
                                className="btn btn-secondary btn-sm"
                              >
                                + Add
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </section>

                  {/* Right: Live Cart & Checkout */}
                  <section className="surface-card flex flex-col justify-between space-y-5 p-6">
                    <div className="space-y-4">
                      <div className="flex items-center justify-between gap-2 border-b border-lavender pb-4">
                        <div>
                          <p className="text-secondary text-[0.62rem] font-extrabold uppercase tracking-[0.16em]">
                            Live Cart &amp; Checkout
                          </p>
                          <h2 className="text-heading mt-1 text-lg font-extrabold">
                            Round {session.currentRound}
                          </h2>
                        </div>
                        <span className="text-heading text-lg font-extrabold tabular-nums">
                          {formatLkr(session.totalLkr)}
                        </span>
                      </div>

                      {session.items.length === 0 ? (
                        <p className="surface-muted rounded-xl p-4 text-center text-xs text-secondary">
                          No items ordered yet. Add dishes from the left panel.
                        </p>
                      ) : (
                        <ul className="space-y-2">
                          {session.items.map((item) => (
                            <li
                              key={item.id}
                              className="flex items-center justify-between gap-3 text-xs"
                            >
                              <span className="text-heading font-semibold">
                                {item.name} ×{item.quantity}
                              </span>
                              <span className="text-heading font-bold tabular-nums">
                                {formatLkr(item.quantity * item.unitPriceLkr)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}

                      <div className="surface-muted space-y-3 rounded-2xl p-4">
                        <div className="flex items-center justify-between gap-3">
                          <label htmlFor="customer-split-mode" className="text-secondary text-xs font-bold">
                            Split Mode
                          </label>
                          <select
                            id="customer-split-mode"
                            value={splitMode}
                            disabled={inCheckout || working}
                            onChange={(event) => setSplitMode(event.target.value as SplitMode)}
                            className="rounded-xl border border-lavender bg-surface px-3 py-1.5 text-xs font-bold text-heading"
                          >
                            {(Object.keys(SPLIT_LABELS) as SplitMode[]).map((mode) => (
                              <option key={mode} value={mode}>
                                {SPLIT_LABELS[mode]}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="flex items-center justify-between text-xs">
                          <span className="text-secondary font-semibold">Paid</span>
                          <span className="text-heading font-bold tabular-nums">
                            {formatLkr(session.paidLkr)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-heading font-extrabold">Remaining</span>
                          <span className="text-heading font-extrabold tabular-nums">
                            {formatLkr(session.remainingLkr)}
                          </span>
                        </div>
                      </div>

                      {!inCheckout ? (
                        <button
                          type="button"
                          disabled={working || session.items.length === 0}
                          onClick={() => void handleStartCheckout()}
                          className="btn btn-primary w-full"
                        >
                          Proceed to Checkout
                        </button>
                      ) : (
                        <div className="space-y-2.5">
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              disabled={working}
                              onClick={() => void handlePay(Math.ceil(session.remainingLkr / 2))}
                              className="btn btn-secondary btn-sm"
                            >
                              Pay Half ({formatLkr(Math.ceil(session.remainingLkr / 2))})
                            </button>
                            <button
                              type="button"
                              disabled={working}
                              onClick={() => void handlePay(session.remainingLkr)}
                              className="btn btn-primary btn-sm"
                            >
                              Pay Full ({formatLkr(session.remainingLkr)})
                            </button>
                          </div>
                          <div className="flex gap-2">
                            <input
                              type="number"
                              min={1}
                              max={session.remainingLkr}
                              value={customPayAmount}
                              onChange={(event) => setCustomPayAmount(event.target.value)}
                              placeholder="Custom LKR amount"
                              className="field flex-1"
                            />
                            <button
                              type="button"
                              disabled={working || !customPayAmount}
                              onClick={() => void handlePay(Number(customPayAmount))}
                              className="btn btn-dark"
                            >
                              Pay
                            </button>
                          </div>
                        </div>
                      )}
                    </div>

                    {sessionData.isHost ? (
                      <div className="border-t border-lavender pt-4">
                        <button
                          type="button"
                          disabled={working}
                          onClick={() => void handleEndSession()}
                          className="btn btn-danger-soft w-full"
                        >
                          End Table Session
                        </button>
                      </div>
                    ) : null}
                  </section>
                </div>
              ) : table.status === "free" ? (
                <section className="surface-card p-6 sm:p-8">
                  <h2 className="text-heading text-xl font-extrabold">Start Dining at Table {table.label}</h2>
                  <p className="text-secondary mt-1.5 text-sm">
                    You will become the session host and receive a 4-digit Join PIN for friends at your table.
                  </p>
                  <form onSubmit={handleStartSession} className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-end">
                    <div className="flex-1">
                      <label htmlFor="start-party-size" className="field-label">
                        Party Size (1–{table.capacity} Pax)
                      </label>
                      <input
                        id="start-party-size"
                        type="number"
                        min={1}
                        max={table.capacity}
                        value={partySize}
                        onChange={(event) => setPartySize(event.target.value)}
                        className="field mt-2"
                      />
                    </div>
                    <button type="submit" disabled={working} className="btn btn-primary">
                      {working ? "Starting..." : "Start Table Session"}
                    </button>
                  </form>
                </section>
              ) : (
                <section className="surface-card p-6 sm:p-8">
                  <h2 className="text-heading text-xl font-extrabold">Join Table {table.label}</h2>
                  <p className="text-secondary mt-1.5 text-sm">
                    A dining session is already active here. Enter the 4-digit Join PIN from the host to join the live cart.
                  </p>
                  <form onSubmit={handleJoinSession} className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-end">
                    <div className="flex-1">
                      <label htmlFor="join-pin-input" className="field-label">
                        4-Digit Join PIN
                      </label>
                      <input
                        id="join-pin-input"
                        type="text"
                        inputMode="numeric"
                        maxLength={4}
                        value={joinPin}
                        onChange={(event) => setJoinPin(event.target.value.replace(/\D/g, "").slice(0, 4))}
                        placeholder="e.g. 4829"
                        className="field font-mono-code mt-2"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={working || joinPin.length !== 4}
                      className="btn btn-primary"
                    >
                      {working ? "Joining..." : "Join Session"}
                    </button>
                  </form>
                </section>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}
