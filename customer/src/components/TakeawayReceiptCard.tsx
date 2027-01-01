import type { TakeawayReceipt } from "../api/takeaway.ts";
import { formatPrice } from "../utils/format.ts";
import { Badge } from "./ui/index.ts";

function formatReceiptDateTime(iso: string): string {
  const date = new Date(iso);
  return new Intl.DateTimeFormat("en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

const STATUS_LABELS: Record<TakeawayReceipt["status"], string> = {
  received: "Order received · Preparing",
  preparing: "Being prepared",
  ready: "Ready for pickup",
  served: "Picked up",
};

export function TakeawayReceiptCard({ receipt }: { receipt: TakeawayReceipt }) {
  const showGroupBreakdown = receipt.participantBreakdown.length > 1;

  return (
    <section aria-label="Takeaway receipt" className="surface-card overflow-hidden rounded-3xl">
      <div className="hero-surface p-6 text-center sm:p-8">
        <span className="badge badge-on-dark">{STATUS_LABELS[receipt.status]}</span>
        <p className="text-inverse-70 mt-4 text-xs font-extrabold uppercase tracking-[0.2em]">Pickup Code</p>
        <p className="text-primary mt-1 text-4xl font-extrabold tracking-[0.12em] tabular-nums sm:text-5xl">
          {receipt.pickupCode}
        </p>
        <p className="text-inverse-70 mt-2 text-xs">Show this code at the counter when picking up your order.</p>
      </div>

      <div className="space-y-5 p-6 sm:p-8">
        <div className="border-lavender flex flex-wrap items-center justify-between gap-2 border-b pb-4 text-xs">
          <div>
            <p className="text-heading font-extrabold">Restora Takeaway</p>
            <p className="text-secondary mt-0.5">{formatReceiptDateTime(receipt.createdAt)}</p>
          </div>
          <div className="text-right">
            <p className="text-secondary">Paid by</p>
            <p className="text-heading mt-0.5 font-extrabold">{receipt.hostName}</p>
          </div>
        </div>

        <ul className="space-y-2.5" aria-label="Receipt items">
          {receipt.items.map((item, index) => (
            <li key={`${item.name}-${index}`} className="flex items-center justify-between gap-3 text-sm">
              <div className="min-w-0">
                <p className="text-heading font-bold">
                  {item.name} <span className="text-secondary font-semibold">×{item.quantity}</span>
                </p>
                <p className="text-secondary text-xs tabular-nums">{formatPrice(item.unitPriceLkr)} each</p>
              </div>
              <span className="text-heading shrink-0 font-extrabold tabular-nums">
                {formatPrice(item.lineTotalLkr)}
              </span>
            </li>
          ))}
        </ul>

        <div className="border-lavender flex items-center justify-between border-t pt-4">
          <span className="text-heading text-base font-extrabold">Total Paid</span>
          <span className="text-heading text-xl font-extrabold tabular-nums">
            {formatPrice(receipt.totalAmountLkr)}
          </span>
        </div>

        {showGroupBreakdown ? (
          <div className="surface-muted space-y-2 rounded-2xl p-4">
            <p className="text-secondary text-[0.68rem] font-extrabold uppercase tracking-[0.14em]">
              Group breakdown
            </p>
            <ul className="space-y-1.5 text-xs">
              {receipt.participantBreakdown.map((member) => (
                <li key={member.customerId} className="flex items-center justify-between">
                  <span className="text-heading font-bold">
                    {member.name} {member.isHost ? "(host)" : ""}
                  </span>
                  <Badge variant="neutral">{formatPrice(member.orderedAmountLkr)}</Badge>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </section>
  );
}
