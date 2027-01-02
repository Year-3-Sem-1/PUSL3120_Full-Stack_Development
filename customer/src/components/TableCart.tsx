import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { getTableCart, lockTableCart, unlockTableCart, type TableCart as TableCartData } from "../api/cart.ts";
import { getActiveCheckout, type TableCheckout as TableCheckoutData } from "../api/checkout.ts";
import { ApiError } from "../api/client.ts";
import { useLiveChanges } from "../hooks/useLiveChanges.ts";
import { describeError, formatPrice } from "../utils/format.ts";
import { TableCheckout } from "./TableCheckout.tsx";
import { Badge, Button, Modal } from "./ui/index.ts";

interface TableCartProps {
  qrToken: string;
  tableLabel: string;
  currentUserId: string;
  isHost: boolean;
  cart: TableCartData | null;
  busyKey: string | null;
  onCartLoaded: (cart: TableCartData) => void;
  onUpdateQuantity: (itemId: string, quantity: number) => void;
  onRemoveItem: (itemId: string) => void;
  onClearCart: () => void;
  onSessionEnded: () => void;
}

const isSessionOverError = (error: unknown) =>
  error instanceof ApiError &&
  (error.code === "QR_EXPIRED" || error.code === "NO_SESSION_HERE" || error.code === "NOT_IN_TABLE_SESSION");

export function TableCart({
  qrToken,
  tableLabel,
  currentUserId,
  isHost,
  cart,
  busyKey,
  onCartLoaded,
  onUpdateQuantity,
  onRemoveItem,
  onClearCart,
  onSessionEnded,
}: TableCartProps) {
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [checkout, setCheckout] = useState<TableCheckoutData | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [locking, setLocking] = useState(false);
  const [manualReloads, setManualReloads] = useState(0);
  const previousCheckoutId = useRef<string | null>(null);

  const cartChanges = useLiveChanges("cart:updated");
  const checkoutChanges = useLiveChanges("checkout:updated");

  const closeCart = useCallback(() => {
    setCartOpen(false);
    setConfirmClear(false);
  }, []);

  const refreshAll = useCallback(() => setManualReloads((count) => count + 1), []);

  const handleLockAndOpenCheckout = async () => {
    setLocking(true);
    try {
      const locked = await lockTableCart(qrToken);
      onCartLoaded(locked);
      setCartOpen(false);
      setCheckoutOpen(true);
    } catch (error) {
      if (isSessionOverError(error)) onSessionEnded();
      else toast.error(describeError(error));
    } finally {
      setLocking(false);
    }
  };

  const closeCheckout = useCallback(() => {
    setCheckoutOpen(false);
    if (isHost && !checkout && cart?.status === "in-checkout") {
      void unlockTableCart(qrToken)
        .then(onCartLoaded)
        .catch(() => {});
    }
  }, [isHost, checkout, cart?.status, qrToken, onCartLoaded]);

  useEffect(() => {
    const controller = new AbortController();
    getTableCart(qrToken, controller.signal)
      .then(onCartLoaded)
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (isSessionOverError(error)) onSessionEnded();
      });
    return () => controller.abort();
  }, [qrToken, cartChanges, manualReloads, onCartLoaded, onSessionEnded]);

  useEffect(() => {
    const controller = new AbortController();
    getActiveCheckout(qrToken, controller.signal)
      .then((latest) => {
        setCheckout(latest);

        if (latest && latest.id !== previousCheckoutId.current) {
          setCartOpen(false);
          setCheckoutOpen(true);
        }
        previousCheckoutId.current = latest?.id ?? null;
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (isSessionOverError(error)) onSessionEnded();
      });
    return () => controller.abort();
  }, [qrToken, checkoutChanges, manualReloads, onSessionEnded]);

  if (!cart) return null;

  const isLocked = cart.status === "in-checkout";
  const isBusy = busyKey !== null;

  return (
    <>
      <div className="fixed inset-x-0 bottom-0 z-40 px-4 pb-4 sm:px-6">
        <div className="hero-surface shadow-lift mx-auto flex max-w-3xl items-center justify-between gap-4 rounded-2xl px-4 py-3 sm:px-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="badge badge-on-dark">Round {cart.currentRound}</span>
              <span className="badge badge-on-dark-muted">
                {cart.itemCount} {cart.itemCount === 1 ? "item" : "items"}
              </span>
              {isLocked ? (
                <span className="badge badge-warning">
                  {checkout?.status === "paid" ? "Order paid" : "In checkout"}
                </span>
              ) : null}
            </div>
            <p className="text-inverse mt-1.5 text-base font-extrabold tabular-nums">
              {checkout && checkout.status === "paying"
                ? `Remaining ${formatPrice(checkout.remainingAmountLkr)}`
                : formatPrice(cart.totalAmountLkr)}
            </p>
          </div>
          {isLocked && checkout ? (
            <Button size="md" onClick={() => setCheckoutOpen(true)}>
              {checkout.status === "paid" ? "Order Status" : "Open Checkout"}
            </Button>
          ) : isLocked && isHost ? (
            <Button size="md" onClick={() => setCheckoutOpen(true)}>
              Continue Checkout
            </Button>
          ) : (
            <Button size="md" onClick={() => setCartOpen(true)}>
              View cart
            </Button>
          )}
        </div>
      </div>

      <Modal
        open={cartOpen}
        eyebrow={`Table ${tableLabel} · Round ${cart.currentRound}`}
        title="Shared Table Cart"
        subtitle={
          isLocked
            ? "The host has locked this cart for checkout."
            : "Everyone at your table can add, adjust, or remove dishes in real time."
        }
        size="md"
        onClose={closeCart}
      >
        {isLocked ? (
          <div role="status" className="alert alert-info mb-4">
            <p className="font-extrabold">Cart locked for checkout</p>
            <p className="mt-1">Items can't be changed while the group is paying for this round.</p>
          </div>
        ) : null}

        {cart.items.length === 0 ? (
          <div className="surface-muted rounded-2xl p-8 text-center">
            <p className="text-heading text-base font-extrabold">Your table's cart is empty</p>
            <p className="text-secondary mt-1 text-sm">
              Tap <span className="font-bold">+ Add</span> on any dish from the menu to start Round {cart.currentRound}.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <ul className="space-y-3" aria-label="Cart items">
              {cart.items.map((item) => (
                <li
                  key={item.id}
                  className="surface-muted flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-heading text-sm font-extrabold">{item.name}</p>
                      {item.shares.length > 0 ? (
                        item.shares.map((share) => (
                          <Badge key={share.customerId} variant="neutral">
                            {share.name} ×{share.quantity}
                          </Badge>
                        ))
                      ) : item.addedByName ? (
                        <Badge variant="neutral">{item.addedByName}</Badge>
                      ) : null}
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
                          onClick={() => onUpdateQuantity(item.id, item.quantity - 1)}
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
                          onClick={() => onUpdateQuantity(item.id, item.quantity + 1)}
                          className="btn btn-primary h-7 w-7 rounded-full p-0 text-sm font-extrabold"
                        >
                          +
                        </button>
                      </div>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onRemoveItem(item.id)}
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

              {!isLocked && isHost ? (
                <Button
                  size="lg"
                  className="w-full"
                  loading={locking}
                  disabled={isBusy || locking}
                  onClick={() => void handleLockAndOpenCheckout()}
                >
                  Lock Cart & Split Bill
                </Button>
              ) : null}

              {!isLocked ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {confirmClear ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-secondary text-xs font-semibold">Clear all items?</span>
                      <Button
                        size="sm"
                        variant="dark"
                        loading={busyKey === "clear"}
                        disabled={isBusy}
                        onClick={() => {
                          setConfirmClear(false);
                          onClearCart();
                        }}
                      >
                        Yes, clear
                      </Button>
                      <Button size="sm" variant="secondary" disabled={isBusy} onClick={() => setConfirmClear(false)}>
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <Button size="sm" variant="secondary" disabled={isBusy} onClick={() => setConfirmClear(true)}>
                      Clear cart
                    </Button>
                  )}
                  <Button size="sm" variant="secondary" onClick={closeCart}>
                    Keep browsing
                  </Button>
                </div>
              ) : null}
            </div>
          </div>
        )}
      </Modal>

      <TableCheckout
        open={checkoutOpen}
        qrToken={qrToken}
        tableLabel={tableLabel}
        currentUserId={currentUserId}
        isHost={isHost}
        cart={cart}
        checkout={checkout}
        onClose={closeCheckout}
        onCheckoutChange={setCheckout}
        onRefreshAll={refreshAll}
        onSessionEnded={onSessionEnded}
      />
    </>
  );
}
