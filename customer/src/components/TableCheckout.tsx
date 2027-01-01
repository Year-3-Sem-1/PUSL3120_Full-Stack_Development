import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import type { TableCart as TableCartData } from "../api/cart.ts";
import {
  cancelTableCheckout,
  confirmMemberPayment,
  orderAgain,
  payHostRemainder,
  restartQueueRound,
  startTableCheckout,
  submitQueueTurn,
  type TableCheckout as TableCheckoutData,
} from "../api/checkout.ts";
import { ApiError } from "../api/client.ts";
import { endSession } from "../api/qr.ts";
import { describeError, formatPrice } from "../utils/format.ts";
import { Badge, Button, Modal } from "./ui/index.ts";

interface TableCheckoutProps {
  open: boolean;
  qrToken: string;
  tableLabel: string;
  currentUserId: string;
  isHost: boolean;
  cart: TableCartData;
  checkout: TableCheckoutData | null;
  onClose: () => void;
  onCheckoutChange: (checkout: TableCheckoutData | null) => void;
  onRefreshAll: () => void;
  onSessionEnded: () => void;
}

type PaymentOption = "host-full" | "split-equal" | "pay-ordered" | "selective";

const PAYMENT_OPTION_LABELS: Record<PaymentOption, string> = {
  "host-full": "Host pays full",
  "split-equal": "Split equally",
  "pay-ordered": "Pay what you ordered",
  selective: "Selective split",
};

const PAYMENT_OPTION_LIST: Array<{ id: PaymentOption; label: string }> = [
  { id: "host-full", label: "Host pays full" },
  { id: "split-equal", label: "Split equally" },
  { id: "pay-ordered", label: "Pay what you ordered" },
  { id: "selective", label: "Selective split" },
];

function PaymentModeDropdown({
  value,
  onChange,
}: {
  value: PaymentOption;
  onChange: (next: PaymentOption) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("mousedown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        id="checkout-payment-mode"
        aria-haspopup="listbox"
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((prev) => !prev)}
        className={`bg-surface text-heading shadow-soft flex w-full cursor-pointer items-center justify-between rounded-2xl border-2 px-4 py-3.5 text-left text-sm font-extrabold transition outline-none ${
          menuOpen
            ? "border-[var(--color-primary)]"
            : "border-lavender hover:border-[var(--color-primary)] hover:bg-[var(--color-primary-soft)]"
        }`}
      >
        <span>{PAYMENT_OPTION_LABELS[value]}</span>
        <svg
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className={`text-heading h-4 w-4 shrink-0 transition-transform duration-150 ${menuOpen ? "rotate-180" : ""}`}
        >
          <path d="m6 8 4 4 4-4" />
        </svg>
      </button>

      {menuOpen ? (
        <ul
          role="listbox"
          aria-labelledby="checkout-payment-mode"
          className="border-lavender bg-surface shadow-lift animate-fade-up absolute inset-x-0 top-full z-20 mt-2 space-y-1 rounded-2xl border p-1.5"
        >
          {PAYMENT_OPTION_LIST.map((item) => {
            const selected = item.id === value;
            return (
              <li key={item.id} role="option" aria-selected={selected}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(item.id);
                    setMenuOpen(false);
                  }}
                  className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-sm transition-colors ${
                    selected
                      ? "bg-primary text-heading font-extrabold"
                      : "text-heading hover:bg-[var(--color-primary-soft)] font-bold"
                  }`}
                >
                  <span>{item.label}</span>
                  {selected ? (
                    <svg
                      viewBox="0 0 20 20"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2.5}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                      className="h-4 w-4 shrink-0"
                    >
                      <path d="m5 10.5 3.2 3.2L15 7" />
                    </svg>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

const isSessionOverError = (error: unknown) =>
  error instanceof ApiError &&
  (error.code === "QR_EXPIRED" || error.code === "NO_SESSION_HERE" || error.code === "NOT_IN_TABLE_SESSION");

function buildEqualAllocations(ids: string[], total: number): Array<{ customerId: string; assignedAmountLkr: number }> {
  const count = ids.length;
  if (count === 0) return [];
  const base = Math.floor(total / count);
  const remainder = total - base * count;
  return ids.map((customerId, index) => ({
    customerId,
    assignedAmountLkr: index === 0 ? base + remainder : base,
  }));
}

interface NumberPadProps {
  value: string;
  maxAmount: number;
  disabled: boolean;
  onChange: (next: string) => void;
}

function NumberPad({ value, maxAmount, disabled, onChange }: NumberPadProps) {
  const numericValue = value === "" ? 0 : Number.parseInt(value, 10) || 0;
  const half = Math.ceil(maxAmount / 2);

  const appendDigit = (digit: string) => {
    const raw = value === "0" ? digit : `${value}${digit}`;
    const parsed = Number.parseInt(raw, 10);
    if (!Number.isFinite(parsed)) return;
    onChange(String(Math.min(parsed, maxAmount)));
  };

  const backspace = () => {
    if (value.length <= 1) onChange("");
    else onChange(value.slice(0, -1));
  };

  return (
    <div className="space-y-3">
      <div className="surface-muted flex items-center justify-between rounded-2xl px-4 py-3">
        <span className="text-secondary text-xs font-extrabold uppercase">Amount</span>
        <span className="text-heading text-2xl font-extrabold tabular-nums">{formatPrice(numericValue)}</span>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Button size="sm" variant="secondary" disabled={disabled} onClick={() => onChange("0")}>
          0
        </Button>
        <Button size="sm" variant="secondary" disabled={disabled} onClick={() => onChange(String(half))}>
          Half ({formatPrice(half)})
        </Button>
        <Button size="sm" variant="secondary" disabled={disabled} onClick={() => onChange(String(maxAmount))}>
          Full ({formatPrice(maxAmount)})
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-2">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((digit) => (
          <button
            key={digit}
            type="button"
            disabled={disabled}
            onClick={() => appendDigit(digit)}
            className="btn btn-secondary h-12 text-lg font-extrabold tabular-nums"
          >
            {digit}
          </button>
        ))}
        <button
          type="button"
          disabled={disabled}
          onClick={() => onChange("")}
          className="btn btn-secondary h-12 text-sm font-extrabold"
        >
          C
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => appendDigit("0")}
          className="btn btn-secondary h-12 text-lg font-extrabold tabular-nums"
        >
          0
        </button>
        <button
          type="button"
          aria-label="Backspace"
          disabled={disabled}
          onClick={backspace}
          className="btn btn-secondary h-12 text-lg font-extrabold"
        >
          ⌫
        </button>
      </div>
    </div>
  );
}

export function TableCheckout({
  open,
  qrToken,
  tableLabel,
  currentUserId,
  isHost,
  cart,
  checkout,
  onClose,
  onCheckoutChange,
  onRefreshAll,
  onSessionEnded,
}: TableCheckoutProps) {
  const [option, setOption] = useState<PaymentOption>("host-full");
  const [confirmStart, setConfirmStart] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [padValue, setPadValue] = useState("");
  const [sendAgainOpen, setSendAgainOpen] = useState(false);
  const [hostPartValue, setHostPartValue] = useState("0");
  const [working, setWorking] = useState<string | null>(null);

  const participantIds = useMemo(() => cart.participants.map((p) => p.customerId), [cart.participants]);
  const hostId = useMemo(
    () => cart.participants.find((p) => p.isHost)?.customerId ?? currentUserId,
    [cart.participants, currentUserId],
  );

  const equalAllocations = useMemo(
    () => buildEqualAllocations(participantIds, cart.totalAmountLkr),
    [participantIds, cart.totalAmountLkr],
  );

  const orderedAllocations = useMemo(() => {
    const base = cart.participants.map((p) => ({
      customerId: p.customerId,
      assignedAmountLkr: p.orderedAmountLkr,
    }));
    const sum = base.reduce((acc, item) => acc + item.assignedAmountLkr, 0);
    const diff = cart.totalAmountLkr - sum;
    if (diff !== 0) {
      const hostEntry = base.find((item) => item.customerId === hostId) ?? base[0];
      if (hostEntry) hostEntry.assignedAmountLkr = Math.max(0, hostEntry.assignedAmountLkr + diff);
    }
    return base;
  }, [cart.participants, cart.totalAmountLkr, hostId]);

  const runAction = async (key: string, fn: () => Promise<void>) => {
    setWorking(key);
    try {
      await fn();
    } catch (error) {
      if (isSessionOverError(error)) onSessionEnded();
      else toast.error(describeError(error));
    } finally {
      setWorking(null);
    }
  };

  const handleConfirmStart = () => {
    void runAction("start", async () => {
      if (option === "host-full") {
        const allocations = participantIds.map((id) => ({
          customerId: id,
          assignedAmountLkr: id === hostId ? cart.totalAmountLkr : 0,
        }));
        const started = await startTableCheckout(qrToken, { splitMode: "fixed-amount", allocations });
        onCheckoutChange(started);
      } else if (option === "split-equal") {
        const started = await startTableCheckout(qrToken, {
          splitMode: "fixed-amount",
          allocations: equalAllocations,
        });
        onCheckoutChange(started);
      } else if (option === "pay-ordered") {
        const started = await startTableCheckout(qrToken, {
          splitMode: "fixed-amount",
          allocations: orderedAllocations,
        });
        onCheckoutChange(started);
      } else {
        const started = await startTableCheckout(qrToken, { splitMode: "free-queue" });
        onCheckoutChange(started);
      }
      setConfirmStart(false);
      setPadValue("");
      setSendAgainOpen(false);
      onRefreshAll();
    });
  };

  const handleCancelCheckout = () => {
    void runAction("cancel", async () => {
      await cancelTableCheckout(qrToken);
      onCheckoutChange(null);
      setSendAgainOpen(false);
      setConfirmStart(false);
      onRefreshAll();
      onClose();
    });
  };

  const handleConfirmPayment = () => {
    void runAction("pay", async () => {
      const updated = await confirmMemberPayment(qrToken);
      onCheckoutChange(updated);
      if (updated.status === "paid") toast.success("Your food is being prepared!");
    });
  };

  const handleSubmitTurn = (overrideAmount?: number) => {
    const amount = overrideAmount ?? (padValue === "" ? 0 : Number.parseInt(padValue, 10) || 0);
    void runAction("queue", async () => {
      const updated = await submitQueueTurn(qrToken, amount);
      setPadValue("");
      onCheckoutChange(updated);
      if (updated.status === "paid") toast.success("Your food is being prepared!");
    });
  };

  const handlePayRemainder = () => {
    void runAction("remainder", async () => {
      const updated = await payHostRemainder(qrToken);
      setSendAgainOpen(false);
      onCheckoutChange(updated);
      toast.success("Your food is being prepared!");
    });
  };

  const handleSendAnotherRound = () => {
    const hostAmountLkr = hostPartValue === "" ? 0 : Number.parseInt(hostPartValue, 10) || 0;
    void runAction("restart", async () => {
      const updated = await restartQueueRound(qrToken, { hostAmountLkr });
      setSendAgainOpen(false);
      setHostPartValue("0");
      setPadValue("");
      onCheckoutChange(updated);
      if (updated.status === "paid") toast.success("Your food is being prepared!");
    });
  };

  const handleOrderAgain = () => {
    void runAction("order-again", async () => {
      const { currentRound } = await orderAgain(qrToken);
      onCheckoutChange(null);
      setConfirmEnd(false);
      onRefreshAll();
      onClose();
      toast.success(`Round ${currentRound} open`);
    });
  };

  const handleEndVisit = () => {
    void runAction("end", async () => {
      await endSession(qrToken);
      setConfirmEnd(false);
      onSessionEnded();
    });
  };

  const title = !checkout
    ? "Checkout"
    : checkout.status === "paid"
      ? `Round ${checkout.round} Confirmed`
      : `Round ${checkout.round} Payment`;

  const paidPercent =
    checkout && checkout.totalAmountLkr > 0
      ? Math.min(100, Math.round((checkout.paidAmountLkr / checkout.totalAmountLkr) * 100))
      : 100;

  const myAllocation = checkout?.allocations.find((entry) => entry.customerId === currentUserId) ?? null;
  const isMyQueueTurn =
    checkout?.status === "paying" &&
    checkout.splitMode === "free-queue" &&
    checkout.queueState &&
    !checkout.queueState.isQueueFinished &&
    checkout.queueState.activeCustomerId === currentUserId;

  const canUnlock =
    Boolean(checkout) &&
    isHost &&
    checkout?.status === "paying" &&
    checkout.paidAmountLkr === 0 &&
    checkout.contributions.length === 0;

  const padAmount = padValue === "" ? 0 : Number.parseInt(padValue, 10) || 0;

  return (
    <>
      <Modal
        open={open}
        eyebrow={`Table ${tableLabel}`}
        title={title}
        size="md"
        onClose={() => {
          setConfirmStart(false);
          onClose();
        }}
      >
        {!checkout ? (
          isHost ? (
            confirmStart ? (
              <div className="space-y-5">
                <div className="surface-muted space-y-2 rounded-2xl p-4">
                  <p className="text-secondary text-xs font-extrabold uppercase">Confirm payment mode</p>
                  <p className="text-heading text-lg font-extrabold">{PAYMENT_OPTION_LABELS[option]}</p>
                  <p className="text-heading text-base font-extrabold tabular-nums">
                    {formatPrice(cart.totalAmountLkr)}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <Button
                    size="lg"
                    variant="secondary"
                    disabled={working !== null}
                    onClick={() => setConfirmStart(false)}
                  >
                    Back
                  </Button>
                  <Button
                    size="lg"
                    loading={working === "start"}
                    disabled={working !== null}
                    onClick={handleConfirmStart}
                  >
                    Confirm
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex min-h-[26rem] flex-col justify-between gap-5">
                <div className="space-y-5">
                  <div className="surface-muted flex items-center justify-between rounded-2xl px-4 py-3">
                  <span className="text-secondary text-xs font-extrabold uppercase">Total</span>
                  <span className="text-heading text-xl font-extrabold tabular-nums">
                    {formatPrice(cart.totalAmountLkr)}
                  </span>
                </div>

                <div>
                  <label htmlFor="checkout-payment-mode" className="field-label mb-2 block">
                    Choose payment mode
                  </label>
                  <PaymentModeDropdown value={option} onChange={setOption} />
                </div>

                {option === "host-full" ? (
                  <div className="surface-muted flex items-center justify-between rounded-2xl px-4 py-3 text-sm">
                    <span className="text-heading font-extrabold">
                      {cart.participants.find((p) => p.customerId === hostId)?.name ?? "Host"}
                    </span>
                    <span className="text-heading font-extrabold tabular-nums">{formatPrice(cart.totalAmountLkr)}</span>
                  </div>
                ) : option === "split-equal" ? (
                  <ul className="space-y-2">
                    {equalAllocations.map((alloc) => {
                      const member = cart.participants.find((p) => p.customerId === alloc.customerId);
                      return (
                        <li
                          key={alloc.customerId}
                          className="surface-muted flex items-center justify-between rounded-2xl px-4 py-3 text-sm"
                        >
                          <span className="text-heading font-bold">
                            {member?.name ?? "Guest"}
                            {member?.isHost ? " (host)" : ""}
                          </span>
                          <span className="text-heading font-extrabold tabular-nums">
                            {formatPrice(alloc.assignedAmountLkr)}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                ) : option === "pay-ordered" ? (
                  <ul className="space-y-2">
                    {orderedAllocations.map((alloc) => {
                      const member = cart.participants.find((p) => p.customerId === alloc.customerId);
                      return (
                        <li
                          key={alloc.customerId}
                          className="surface-muted flex items-center justify-between rounded-2xl px-4 py-3 text-sm"
                        >
                          <span className="text-heading font-bold">
                            {member?.name ?? "Guest"}
                            {member?.isHost ? " (host)" : ""}
                          </span>
                          <span className="text-heading font-extrabold tabular-nums">
                            {formatPrice(alloc.assignedAmountLkr)}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <ul className="space-y-2">
                    {cart.participants.map((p) => (
                      <li
                        key={p.customerId}
                        className="surface-muted flex items-center justify-between rounded-2xl px-4 py-2.5 text-sm"
                      >
                        <span className="text-heading font-bold">
                          {p.name}
                          {p.isHost ? " (host)" : ""}
                        </span>
                        <Badge variant="neutral">In turn</Badge>
                      </li>
                    ))}
                  </ul>
                )}

                </div>

                <Button
                  size="lg"
                  className="w-full"
                  disabled={working !== null}
                  onClick={() => setConfirmStart(true)}
                >
                  Proceed
                </Button>
              </div>
            )
          ) : (
            <p className="text-secondary text-sm">Waiting for host.</p>
          )
        ) : (
          <div className="space-y-5">

            {checkout.status !== "paid" ? (
              <div className="surface-muted rounded-2xl p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-secondary text-xs font-extrabold uppercase">Remaining</span>
                  <span className="text-heading text-2xl font-extrabold tabular-nums">
                    {formatPrice(checkout.remainingAmountLkr)}
                  </span>
                </div>
                <div className="bg-lavender mt-2.5 h-2 w-full overflow-hidden rounded-full">
                  <div
                    className="bg-primary h-full rounded-full transition-all duration-300"
                    style={{ width: `${paidPercent}%` }}
                  />
                </div>
                <div className="text-secondary mt-2 flex items-center justify-between text-xs font-bold tabular-nums">
                  <span>Paid {formatPrice(checkout.paidAmountLkr)}</span>
                  <span>Total {formatPrice(checkout.totalAmountLkr)}</span>
                </div>
              </div>
            ) : null}

            {checkout.status === "paid" ? (
              <div className="space-y-5">
                <div role="status" className="surface-muted rounded-3xl p-6 text-center">
                  <Badge variant="dark">{checkout.order?.status ?? "received"}</Badge>
                  <h3 className="text-heading mt-3 text-xl font-extrabold">Your food is being prepared</h3>
                  <p className="text-secondary mt-1.5 text-sm font-bold tabular-nums">
                    Round {checkout.round} · {formatPrice(checkout.totalAmountLkr)} paid
                  </p>
                </div>

                {isHost ? (
                  <div className="border-lavender flex flex-wrap items-center justify-between gap-2 border-t pt-4">
                    <Button
                      size="sm"
                      variant="primary"
                      loading={working === "order-again"}
                      disabled={working !== null}
                      onClick={handleOrderAgain}
                    >
                      Order again
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={working !== null}
                      onClick={() => setConfirmEnd(true)}
                    >
                      End session
                    </Button>
                  </div>
                ) : null}
              </div>
            ) : checkout.splitMode === "free-queue" && checkout.queueState ? (

              <div className="space-y-4">
                {!checkout.queueState.isQueueFinished ? (
                  isMyQueueTurn ? (
                    <div className="space-y-4">
                      <p className="text-heading text-base font-extrabold">How much do you want to pay?</p>

                      <NumberPad
                        value={padValue}
                        maxAmount={checkout.remainingAmountLkr}
                        disabled={working !== null}
                        onChange={setPadValue}
                      />

                      <div className="grid grid-cols-2 gap-2.5">
                        <Button
                          size="lg"
                          variant="secondary"
                          loading={working === "queue" && padAmount === 0}
                          disabled={working !== null}
                          onClick={() => handleSubmitTurn(0)}
                        >
                          Skip my turn
                        </Button>
                        <Button
                          size="lg"
                          loading={working === "queue" && padAmount > 0}
                          disabled={working !== null || padAmount <= 0}
                          onClick={() => handleSubmitTurn(padAmount)}
                        >
                          Pay {formatPrice(padAmount)}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div role="status" className="surface-muted flex items-center justify-between rounded-2xl px-4 py-4">
                      <p className="text-heading text-sm font-extrabold">
                        {checkout.queueState.activeCustomerName ?? "Guest"} is paying…
                      </p>
                      <Badge variant="dark">Live</Badge>
                    </div>
                  )
                ) : isHost ? (
                  sendAgainOpen ? (
                    <div className="space-y-4">
                      <p className="text-heading text-sm font-extrabold">Your amount (optional)</p>
                      <NumberPad
                        value={hostPartValue}
                        maxAmount={checkout.remainingAmountLkr}
                        disabled={working !== null}
                        onChange={setHostPartValue}
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <Button
                          size="md"
                          variant="secondary"
                          disabled={working !== null}
                          onClick={() => setSendAgainOpen(false)}
                        >
                          Back
                        </Button>
                        <Button
                          size="md"
                          loading={working === "restart"}
                          disabled={working !== null}
                          onClick={handleSendAnotherRound}
                        >
                          Send Again
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <Button
                        size="lg"
                        loading={working === "remainder"}
                        disabled={working !== null}
                        onClick={handlePayRemainder}
                      >
                        Pay {formatPrice(checkout.remainingAmountLkr)}
                      </Button>
                      <Button
                        size="lg"
                        variant="secondary"
                        disabled={working !== null}
                        onClick={() => {
                          setHostPartValue("0");
                          setSendAgainOpen(true);
                        }}
                      >
                        Send Again
                      </Button>
                    </div>
                  )
                ) : (
                  <p className="text-secondary text-center text-sm font-bold">Waiting for host…</p>
                )}

                {checkout.contributions.length > 0 ? (
                  <ul className="space-y-1.5 text-xs" aria-label="Payments">
                    {checkout.contributions.map((entry, index) => (
                      <li
                        key={`${entry.customerId}-${index}`}
                        className="surface-muted flex items-center justify-between rounded-xl px-3.5 py-2"
                      >
                        <span className="text-heading font-bold">{entry.name}</span>
                        <span className="text-heading font-extrabold tabular-nums">
                          {entry.amountLkr === 0 ? "Skipped" : formatPrice(entry.amountLkr)}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : (

              <div className="space-y-4">
                <ul className="space-y-2" aria-label="Member shares">
                  {checkout.allocations
                    .filter((alloc) => alloc.assignedAmountLkr > 0)
                    .map((alloc) => (
                      <li
                        key={alloc.customerId}
                        className="surface-muted flex items-center justify-between gap-3 rounded-2xl px-4 py-3"
                      >
                        <span className="text-heading text-sm font-extrabold">
                          {alloc.name} {alloc.customerId === currentUserId ? "(you)" : ""}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-heading text-sm font-extrabold tabular-nums">
                            {formatPrice(alloc.assignedAmountLkr)}
                          </span>
                          <Badge variant={alloc.isPaid ? "dark" : "neutral"}>{alloc.isPaid ? "Paid" : "Pending"}</Badge>
                        </div>
                      </li>
                    ))}
                </ul>

                {myAllocation && !myAllocation.isPaid ? (
                  <Button
                    size="lg"
                    className="w-full"
                    loading={working === "pay"}
                    disabled={working !== null}
                    onClick={handleConfirmPayment}
                  >
                    Pay {formatPrice(myAllocation.assignedAmountLkr)}
                  </Button>
                ) : (
                  <p className="text-secondary text-center text-xs font-bold">Waiting for payment…</p>
                )}
              </div>
            )}

            {canUnlock ? (
              <div className="border-lavender border-t pt-3">
                <Button
                  size="sm"
                  variant="secondary"
                  loading={working === "cancel"}
                  disabled={working !== null}
                  onClick={handleCancelCheckout}
                >
                  Unlock Cart
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </Modal>

      <Modal open={confirmEnd} title="End your session?" size="sm" onClose={() => setConfirmEnd(false)}>
        <p className="text-secondary text-sm leading-6">
          This ends the visit for everyone at Table {tableLabel} and frees the table.
        </p>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <Button size="md" variant="secondary" disabled={working !== null} onClick={() => setConfirmEnd(false)}>
            Cancel
          </Button>
          <Button size="md" loading={working === "end"} disabled={working !== null} onClick={handleEndVisit}>
            End session
          </Button>
        </div>
      </Modal>
    </>
  );
}
