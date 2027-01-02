import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import type { TableCart as TableCartData } from "../api/cart.ts";
import { ApiError } from "../api/client.ts";
import {
  addTakeawayItem,
  clearTakeawayCart,
  createTakeawaySession,
  getMyTakeaways,
  getOrJoinTakeawaySession,
  getPublicTakeaway,
  lockTakeawayCart,
  payTakeawayOrder,
  removeTakeawayItem,
  unlockTakeawayCart,
  updateTakeawayItem,
  type ActiveTakeawaySummary,
  type PublicTakeawayOverview,
  type TakeawaySessionDetail,
} from "../api/takeaway.ts";
import logoUrl from "../assets/logo.webp";
import { MenuBrowser } from "../components/MenuBrowser.tsx";
import { TakeawayReceiptCard } from "../components/TakeawayReceiptCard.tsx";
import { Badge, Button, Modal } from "../components/ui/index.ts";
import { useAuth } from "../hooks/useAuth.ts";
import { useLiveChanges } from "../hooks/useLiveChanges.ts";
import { copyToClipboard, describeError, formatPrice } from "../utils/format.ts";

export function TakeawayPage() {
  const { code } = useParams<{ code?: string }>();
  return code ? <TakeawaySessionPage code={code} /> : <TakeawayStartPage />;
}

function TakeawayHeader() {
  return (
    <header className="site-header border-lavender border-b shadow-soft">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
        <Link to="/" aria-label="Restora home">
          <img src={logoUrl} alt="Restora" className="h-8 w-auto sm:h-9" />
        </Link>
        <div className="flex items-center gap-2">
          <Link to="/reservations" className="btn btn-secondary btn-sm">
            Reservations &amp; Orders
          </Link>
          <Link to="/" className="btn btn-ghost btn-sm">
            Home
          </Link>
        </div>
      </div>
    </header>
  );
}

function TakeawayStartPage() {
  const { status, user } = useAuth();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const [activeSessions, setActiveSessions] = useState<ActiveTakeawaySummary[]>([]);

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    getMyTakeaways(controller.signal)
      .then((data) => setActiveSessions(data.activeSessions))
      .catch(() => {});
    return () => controller.abort();
  }, [user]);

  const handleStart = async () => {
    setCreating(true);
    try {
      const session = await createTakeawaySession();
      setConfirmOverwrite(false);
      navigate(`/takeaway/${session.code}`, { replace: true });
    } catch (error) {
      toast.error(describeError(error));
    } finally {
      setCreating(false);
    }
  };

  const ongoing = activeSessions[0] ?? null;
  const hostedOngoing = activeSessions.find((s) => s.isHost) ?? null;

  return (
    <div className="bg-app flex min-h-dvh flex-col">
      <TakeawayHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <section className="hero-surface rounded-3xl p-6 sm:p-8">
          <span className="badge badge-on-dark">Takeaway</span>
          <h1 className="text-inverse mt-4 text-3xl font-extrabold tracking-tight">Order Takeaway</h1>
          <p className="text-inverse-75 mt-2 max-w-xl text-sm leading-6">
            Order your favourite dishes for pickup. You can also invite others to add to your bag once started.
          </p>

          {ongoing ? (
            <div className="bg-inverse-10 border-inverse-15 mt-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-4">
              <div className="min-w-0">
                <p className="text-inverse text-sm font-extrabold">
                  You have an ongoing takeaway order ({ongoing.itemCount}{" "}
                  {ongoing.itemCount === 1 ? "item" : "items"} · {formatPrice(ongoing.totalAmountLkr)})
                </p>
                <p className="text-inverse-70 mt-0.5 text-xs">
                  {ongoing.isHost ? "Continue where you left off." : `Joined ${ongoing.hostName}'s order.`}
                </p>
              </div>
              <Link to={`/takeaway/${ongoing.code}`} className="btn btn-primary btn-sm shrink-0">
                Resume Order
              </Link>
            </div>
          ) : null}

          <div className="mt-6 flex flex-wrap gap-3">
            {status === "loading" ? null : user ? (
              <Button
                size="lg"
                variant={ongoing ? "secondary" : "primary"}
                loading={creating}
                onClick={() => {
                  if (hostedOngoing) setConfirmOverwrite(true);
                  else void handleStart();
                }}
              >
                {ongoing ? "Start New Takeaway Order" : "Start Takeaway Order"}
              </Button>
            ) : (
              <>
                <Link to="/login" state={{ from: "/takeaway" }} className="btn btn-primary btn-lg">
                  Log in to order
                </Link>
                <Link to="/signup" state={{ from: "/takeaway" }} className="btn btn-on-dark-outline btn-lg">
                  Create account
                </Link>
              </>
            )}
          </div>
        </section>

        <MenuBrowser />

        <Modal
          open={confirmOverwrite}
          title="Replace ongoing takeaway?"
          size="sm"
          onClose={() => setConfirmOverwrite(false)}
        >
          <p className="text-secondary text-sm leading-6">
            Starting a new takeaway order will overwrite and discard your current ongoing takeaway session
            {hostedOngoing ? ` (${hostedOngoing.itemCount} items · ${formatPrice(hostedOngoing.totalAmountLkr)})` : ""}.
          </p>
          <div className="mt-5 grid grid-cols-2 gap-3">
            <Button size="md" variant="secondary" disabled={creating} onClick={() => setConfirmOverwrite(false)}>
              Cancel
            </Button>
            <Button size="md" loading={creating} onClick={() => void handleStart()}>
              Start new
            </Button>
          </div>
        </Modal>
      </main>
    </div>
  );
}

function TakeawaySessionPage({ code }: { code: string }) {
  const { status: authStatus, user } = useAuth();
  const navigate = useNavigate();

  const [overview, setOverview] = useState<PublicTakeawayOverview | null>(null);
  const [session, setSession] = useState<TakeawaySessionDetail | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirmPay, setConfirmPay] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const loadSession = useCallback(
    (signal?: AbortSignal) => {
      if (!user) return;
      getOrJoinTakeawaySession(code, signal)
        .then((data) => {
          setSession(data);
          setErrorCode(null);
        })
        .catch((error: unknown) => {
          if (signal?.aborted) return;
          setErrorCode(error instanceof ApiError ? error.code : "NETWORK_ERROR");
        });
    },
    [code, user],
  );

  useEffect(() => {
    const controller = new AbortController();
    getPublicTakeaway(code, controller.signal)
      .then(setOverview)
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setErrorCode(error instanceof ApiError ? error.code : "NETWORK_ERROR");
      });
    return () => controller.abort();
  }, [code]);

  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    loadSession(controller.signal);
    return () => controller.abort();
  }, [user, loadSession]);

  const inviteLink = `${window.location.origin}/takeaway/${code}`;

  const handleCopyInviteLink = async () => {
    const ok = await copyToClipboard(inviteLink);
    if (ok) {
      setCopied(true);
      toast.success("Invite link copied!");
      window.setTimeout(() => setCopied(false), 2000);
    } else {
      toast.info("Select the link above to copy it.");
    }
  };

  const runCartAction = useCallback(async (key: string, fn: () => Promise<TableCartData>) => {
    setBusyKey(key);
    try {
      const nextCart = await fn();
      setSession((prev) => (prev ? { ...prev, cart: nextCart } : prev));
    } catch (error) {
      toast.error(describeError(error));
    } finally {
      setBusyKey(null);
    }
  }, []);

  const handleAdd = useCallback(
    (menuItemId: string) => {
      void runCartAction(`add:${menuItemId}`, () => addTakeawayItem(code, menuItemId, 1));
    },
    [code, runCartAction],
  );

  const handleUpdateQty = useCallback(
    (itemId: string, quantity: number) => {
      void runCartAction(`qty:${itemId}`, () => updateTakeawayItem(code, itemId, quantity));
    },
    [code, runCartAction],
  );

  const handleRemove = useCallback(
    (itemId: string) => {
      void runCartAction(`remove:${itemId}`, () => removeTakeawayItem(code, itemId));
    },
    [code, runCartAction],
  );

  const handleClear = useCallback(() => {
    void runCartAction("clear", () => clearTakeawayCart(code));
  }, [code, runCartAction]);

  const handleLockForPayment = async () => {
    setBusyKey("lock");
    try {
      const lockedCart = await lockTakeawayCart(code);
      setSession((prev) => (prev ? { ...prev, status: "in-checkout", cart: lockedCart } : prev));
      setConfirmPay(true);
    } catch (error) {
      toast.error(describeError(error));
    } finally {
      setBusyKey(null);
    }
  };

  const handleUnlockFromPayment = async () => {
    setBusyKey("unlock");
    try {
      const unlockedCart = await unlockTakeawayCart(code);
      setSession((prev) => (prev ? { ...prev, status: "open", cart: unlockedCart } : prev));
      setConfirmPay(false);
    } catch (error) {
      toast.error(describeError(error));
    } finally {
      setBusyKey(null);
    }
  };

  const handlePay = async () => {
    setBusyKey("pay");
    try {
      const receipt = await payTakeawayOrder(code);
      setSession((prev) => (prev ? { ...prev, status: "closed", receipt } : prev));
      setConfirmPay(false);
      setCartOpen(false);
      toast.success(`Order placed! Pickup code: ${receipt.pickupCode}`);
    } catch (error) {
      toast.error(describeError(error));
    } finally {
      setBusyKey(null);
    }
  };

  const handleStartNew = async () => {
    setBusyKey("new");
    try {
      const created = await createTakeawaySession();
      navigate(`/takeaway/${created.code}`);
    } catch (error) {
      toast.error(describeError(error));
    } finally {
      setBusyKey(null);
    }
  };

  const cart = session?.cart ?? null;
  const isBusy = busyKey !== null;
  const isLocked = session?.status === "in-checkout" || cart?.status === "in-checkout";
  const isActive = session?.status === "open" || session?.status === "in-checkout";
  const isGroup = (session?.cart.participants.length ?? overview?.participantCount ?? 1) > 1;

  return (
    <div className="bg-app flex min-h-dvh flex-col">
      <TakeawayHeader />
      {session && isActive ? <TakeawayLiveSync onRefresh={loadSession} /> : null}

      <main
        className={`mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8 ${cart && isActive ? "pb-28" : ""}`}
      >
        {errorCode ? (
          <section role="alert" className="surface-card rounded-3xl p-8 text-center">
            <h1 className="text-heading text-xl font-extrabold">We could not load this takeaway order</h1>
            <p className="text-secondary mt-2 text-sm">{describeError(new ApiError(404, errorCode))}</p>
            <Link to="/takeaway" className="btn btn-primary btn-sm mt-5">
              Start a new takeaway order
            </Link>
          </section>
        ) : session?.receipt ? (
          <div className="mx-auto max-w-xl space-y-5">
            <TakeawayReceiptCard receipt={session.receipt} />
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Link to="/reservations" className="btn btn-secondary btn-md">
                Reservations &amp; Orders
              </Link>
              <Button size="md" loading={busyKey === "new"} onClick={() => void handleStartNew()}>
                Start New Takeaway
              </Button>
            </div>
          </div>
        ) : overview || session ? (
          <>
            <section className="hero-surface rounded-3xl p-6 sm:p-8">
              <div className="flex flex-wrap items-center gap-2">
                <span className="badge badge-on-dark">Takeaway</span>
                {!user && overview ? (
                  <span className="badge badge-on-dark-muted">Invited by {overview.hostName}</span>
                ) : null}
              </div>

              <h1 className="text-inverse mt-4 text-3xl font-extrabold tracking-tight">
                {isGroup ? "Group Takeaway Order" : "Takeaway Order"}
              </h1>

              {!user && authStatus !== "loading" ? (
                <div className="mt-5 flex flex-wrap gap-3">
                  <Link to="/login" state={{ from: `/takeaway/${code}` }} className="btn btn-primary btn-lg">
                    Log in to join
                  </Link>
                  <Link to="/signup" state={{ from: `/takeaway/${code}` }} className="btn btn-on-dark-outline btn-lg">
                    Create account
                  </Link>
                </div>
              ) : session ? (
                <div className="mt-5 space-y-4">
                  {isGroup ? (
                    <div className="flex flex-wrap items-center gap-2">
                      {session.cart.participants.map((p) => (
                        <span key={p.customerId} className="badge badge-on-dark">
                          {p.isHost ? `${p.name} (host)` : p.name}
                        </span>
                      ))}
                    </div>
                  ) : null}

                  {isLocked ? (
                    <div role="status" className="alert alert-info">
                      <p className="font-extrabold">
                        {session.isHost ? "Checkout in progress" : `${session.hostName} is completing payment`}
                      </p>
                      <p className="mt-1 text-xs">Adding or editing items is paused while payment is being completed.</p>
                    </div>
                  ) : null}

                  <div>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={isLocked}
                      onClick={() => {
                        setCopied(false);
                        setInviteOpen(true);
                      }}
                    >
                      Invite others to order
                    </Button>
                  </div>
                </div>
              ) : null}
            </section>

            <MenuBrowser
              cartControls={
                session && isActive
                  ? {
                      cart: session.cart,
                      busyKey,
                      onAdd: handleAdd,
                      onUpdateQuantity: handleUpdateQty,
                    }
                  : undefined
              }
            />

            {session && cart && isActive ? (
              <>
                <div className="fixed inset-x-0 bottom-0 z-40 px-4 pb-4 sm:px-6">
                  <div className="hero-surface shadow-lift mx-auto flex max-w-3xl items-center justify-between gap-4 rounded-2xl px-4 py-3 sm:px-6">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="badge badge-on-dark">Takeaway</span>
                        <span className="badge badge-on-dark-muted">
                          {cart.itemCount} {cart.itemCount === 1 ? "item" : "items"}
                        </span>
                        {isLocked ? <span className="badge badge-warning">Host paying</span> : null}
                      </div>
                      <p className="text-inverse mt-1.5 text-base font-extrabold tabular-nums">
                        {formatPrice(cart.totalAmountLkr)}
                      </p>
                    </div>
                    <Button
                      size="md"
                      onClick={() => {
                        if (isLocked && session.isHost) setConfirmPay(true);
                        setCartOpen(true);
                      }}
                    >
                      {isLocked && session.isHost ? "Complete Payment" : "View cart"}
                    </Button>
                  </div>
                </div>

                <Modal
                  open={inviteOpen}
                  title="Invite others to order"
                  size="sm"
                  onClose={() => setInviteOpen(false)}
                >
                  <div className="space-y-4">
                    <p className="text-secondary text-sm">
                      Share this link so friends can log in and add dishes to your takeaway bag.
                    </p>
                    <input
                      type="text"
                      readOnly
                      aria-label="Takeaway invite link"
                      value={inviteLink}
                      onFocus={(e) => e.currentTarget.select()}
                      onClick={(e) => e.currentTarget.select()}
                      className="input bg-app w-full font-mono text-xs font-semibold select-all"
                    />
                    <div className="grid grid-cols-2 gap-3">
                      <Button size="md" variant="secondary" onClick={() => setInviteOpen(false)}>
                        Close
                      </Button>
                      <Button size="md" onClick={() => void handleCopyInviteLink()}>
                        {copied ? "Copied!" : "Copy link"}
                      </Button>
                    </div>
                  </div>
                </Modal>

                <Modal
                  open={cartOpen}
                  eyebrow="Takeaway Bag"
                  title={confirmPay ? "Confirm Takeaway Payment" : isGroup ? "Shared Takeaway Cart" : "Takeaway Cart"}
                  size="md"
                  onClose={() => {
                    if (confirmPay && session.isHost && isLocked) {
                      void handleUnlockFromPayment();
                    }
                    setCartOpen(false);
                    setConfirmPay(false);
                    setConfirmClear(false);
                  }}
                >
                  {confirmPay && session.isHost ? (
                    <div className="space-y-5">
                      <div className="surface-muted space-y-2 rounded-2xl p-4">
                        <p className="text-secondary text-xs font-extrabold uppercase">Total to pay (cart locked)</p>
                        <p className="text-heading text-2xl font-extrabold tabular-nums">
                          {formatPrice(cart.totalAmountLkr)}
                        </p>
                      </div>

                      {cart.participants.length > 1 ? (
                        <ul className="space-y-1.5 text-xs">
                          {cart.participants.map((p) => (
                            <li
                              key={p.customerId}
                              className="surface-muted flex items-center justify-between rounded-xl px-3.5 py-2"
                            >
                              <span className="text-heading font-bold">
                                {p.name} {p.isHost ? "(host)" : ""}
                              </span>
                              <span className="text-heading font-extrabold tabular-nums">
                                {formatPrice(p.orderedAmountLkr)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : null}

                      <div className="grid grid-cols-2 gap-3">
                        <Button
                          size="lg"
                          variant="secondary"
                          loading={busyKey === "unlock"}
                          disabled={isBusy}
                          onClick={() => void handleUnlockFromPayment()}
                        >
                          Back
                        </Button>
                        <Button
                          size="lg"
                          loading={busyKey === "pay"}
                          disabled={isBusy}
                          onClick={() => void handlePay()}
                        >
                          Pay {formatPrice(cart.totalAmountLkr)}
                        </Button>
                      </div>
                    </div>
                  ) : cart.items.length === 0 ? (
                    <div className="surface-muted rounded-2xl p-8 text-center">
                      <p className="text-heading text-base font-extrabold">Your takeaway bag is empty</p>
                      <p className="text-secondary mt-1 text-sm">
                        Tap <span className="font-bold">+ Add</span> on any dish from the menu.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <ul className="space-y-3" aria-label="Takeaway cart items">
                        {cart.items.map((item) => (
                          <li
                            key={item.id}
                            className="surface-muted flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="text-heading text-sm font-extrabold">{item.name}</p>
                                {isGroup
                                  ? item.shares.map((share) => (
                                      <Badge key={share.customerId} variant="neutral">
                                        {share.name} ×{share.quantity}
                                      </Badge>
                                    ))
                                  : null}
                              </div>
                              <p className="text-secondary mt-1 text-xs tabular-nums">
                                {formatPrice(item.unitPriceLkr)} each ·{" "}
                                <span className="text-heading font-bold">{formatPrice(item.lineTotalLkr)}</span>
                              </p>
                            </div>

                            {!isLocked ? (
                              <div className="flex items-center justify-between gap-3 sm:justify-end">
                                <div className="border-lavender bg-surface flex items-center gap-1 rounded-full border p-1">
                                  <button
                                    type="button"
                                    aria-label={`Decrease quantity of ${item.name}`}
                                    disabled={isBusy}
                                    onClick={() => handleUpdateQty(item.id, item.quantity - 1)}
                                    className="btn btn-secondary h-7 w-7 rounded-full p-0 text-sm font-extrabold"
                                  >
                                    −
                                  </button>
                                  <span className="text-heading min-w-6 text-center text-xs font-extrabold tabular-nums">
                                    {item.quantity}
                                  </span>
                                  <button
                                    type="button"
                                    aria-label={`Increase quantity of ${item.name}`}
                                    disabled={isBusy || item.quantity >= 50}
                                    onClick={() => handleUpdateQty(item.id, item.quantity + 1)}
                                    className="btn btn-primary h-7 w-7 rounded-full p-0 text-sm font-extrabold"
                                  >
                                    +
                                  </button>
                                </div>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleRemove(item.id)}
                                  className="text-secondary hover:text-heading text-xs font-bold underline underline-offset-4 disabled:opacity-50"
                                >
                                  Remove
                                </button>
                              </div>
                            ) : (
                              <span className="text-heading text-xs font-extrabold tabular-nums">×{item.quantity}</span>
                            )}
                          </li>
                        ))}
                      </ul>

                      <div className="border-lavender space-y-4 border-t pt-4">
                        <div className="flex items-center justify-between">
                          <span className="text-secondary text-sm font-bold">
                            Total ({cart.itemCount} {cart.itemCount === 1 ? "item" : "items"})
                          </span>
                          <span className="text-heading text-xl font-extrabold tabular-nums">
                            {formatPrice(cart.totalAmountLkr)}
                          </span>
                        </div>

                        {session.isHost ? (
                          <Button
                            size="lg"
                            className="w-full"
                            loading={busyKey === "lock"}
                            disabled={isBusy}
                            onClick={() => void handleLockForPayment()}
                          >
                            Proceed to Pay ({formatPrice(cart.totalAmountLkr)})
                          </Button>
                        ) : (
                          <p className="text-secondary text-center text-xs font-bold">
                            {isLocked
                              ? `${session.hostName} is completing payment right now.`
                              : `Host (${session.hostName}) completes payment for the group.`}
                          </p>
                        )}

                        {!isLocked ? (
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            {confirmClear ? (
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-secondary text-xs font-semibold">Clear bag?</span>
                                <Button
                                  size="sm"
                                  variant="dark"
                                  loading={busyKey === "clear"}
                                  disabled={isBusy}
                                  onClick={() => {
                                    setConfirmClear(false);
                                    handleClear();
                                  }}
                                >
                                  Yes, clear
                                </Button>
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  disabled={isBusy}
                                  onClick={() => setConfirmClear(false)}
                                >
                                  Cancel
                                </Button>
                              </div>
                            ) : (
                              <Button size="sm" variant="secondary" disabled={isBusy} onClick={() => setConfirmClear(true)}>
                                Clear bag
                              </Button>
                            )}
                            <Button size="sm" variant="secondary" onClick={() => setCartOpen(false)}>
                              Keep browsing
                            </Button>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  )}
                </Modal>
              </>
            ) : null}
          </>
        ) : (
          <p className="text-secondary py-16 text-center text-sm">Loading takeaway order…</p>
        )}
      </main>
    </div>
  );
}

function TakeawayLiveSync({ onRefresh }: { onRefresh: (signal?: AbortSignal) => void }) {
  const cartChanges = useLiveChanges("cart:updated");
  const sessionChanges = useLiveChanges("session:changed");

  useEffect(() => {
    if (cartChanges === 0 && sessionChanges === 0) return;
    const controller = new AbortController();
    onRefresh(controller.signal);
    return () => controller.abort();
  }, [cartChanges, sessionChanges, onRefresh]);

  return null;
}
