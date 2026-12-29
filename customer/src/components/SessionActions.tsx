import { useCallback, useState } from "react";
import { toast } from "sonner";
import { ApiError } from "../api/client.ts";
import { endSession, extendSession, type TableSession } from "../api/qr.ts";
import { formatLocalTime } from "../utils/booking.ts";
import { describeError } from "../utils/format.ts";
import { Button, Modal } from "./ui/index.ts";

interface SessionActionsProps {
  qrToken: string;
  session: TableSession;
  /** Null means the session is over. */
  onChange: (session: TableSession | null) => void;
}

const isOver = (error: unknown) =>
  error instanceof ApiError && (error.code === "QR_EXPIRED" || error.code === "NO_SESSION_HERE");

/** What only the host can do: stay longer, and end the visit for everyone. */
export function SessionActions({ qrToken, session, onChange }: SessionActionsProps) {
  const [pending, setPending] = useState<"extend" | "end" | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const closeConfirm = useCallback(() => setIsConfirming(false), []);

  const run = async (action: "extend" | "end") => {
    setPending(action);
    try {
      if (action === "end") {
        await endSession(qrToken);
        onChange(null);
        return;
      }
      const longer = await extendSession(qrToken);
      toast.success(`The table is yours until ${formatLocalTime(longer.endsAt)}.`);
      onChange(longer);
    } catch (error) {
      if (isOver(error)) onChange(null);
      else toast.error(describeError(error));
    } finally {
      setPending(null);
    }
  };

  return (
    <div className="mt-6 flex flex-wrap items-center gap-3">
      {session.canExtend ? (
        <Button loading={pending === "extend"} onClick={() => void run("extend")}>
          Stay 20 minutes longer
        </Button>
      ) : null}
      <Button variant="secondary" onClick={() => setIsConfirming(true)}>
        End visit
      </Button>
      <Modal open={isConfirming} title="End your visit?" size="sm" onClose={closeConfirm}>
        <p className="text-secondary text-sm leading-6">
          This ends the visit for everyone at your table, and we prepare it for the next guests. You can't undo this.
        </p>
        <Button size="lg" className="mt-5 w-full" loading={pending === "end"} onClick={() => void run("end")}>
          End visit
        </Button>
      </Modal>
    </div>
  );
}
