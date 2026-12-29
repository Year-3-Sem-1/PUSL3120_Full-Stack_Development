import { useEffect } from "react";
import { ApiError } from "../api/client.ts";
import { getMySession, type TableSession } from "../api/qr.ts";
import { useLiveChanges } from "../hooks/useLiveChanges.ts";

interface SessionGuestsProps {
  qrToken: string;
  session: TableSession;
  /** Null means the session is over. */
  onChange: (session: TableSession | null) => void;
}

/** Who is at the table, and the PIN while the host is still waiting for friends. */
export function SessionGuests({ qrToken, session, onChange }: SessionGuestsProps) {
  const changes = useLiveChanges("session:changed");

  useEffect(() => {
    if (changes === 0) return;
    const controller = new AbortController();
    getMySession(qrToken, controller.signal)
      .then(onChange)
      .catch((error: unknown) => {
        // Anything else, such as a lost connection, is tried again at the next change or check.
        if (error instanceof ApiError && error.code === "QR_EXPIRED") onChange(null);
      });
    return () => controller.abort();
  }, [qrToken, changes, onChange]);

  const { joinPin, participants, partySize } = session;
  if (partySize === 1) return null;
  const isWaiting = participants.length < partySize;

  return (
    <div className="mt-5">
      {joinPin && isWaiting ? (
        <div className="mb-5">
          <p className="text-inverse text-sm">Friends can scan the same QR code and join with this PIN:</p>
          <p className="text-primary mt-1 text-4xl font-extrabold tracking-[0.2em] tabular-nums">{joinPin}</p>
        </div>
      ) : null}
      <p className="text-inverse text-sm font-bold" aria-live="polite">
        {isWaiting ? `${participants.length} of ${partySize} people are here` : `All ${partySize} people are here`}
      </p>
      <ul className="mt-2 flex flex-wrap gap-2">
        {participants.map(({ name, isHost }, index) => (
          <li key={`${index}-${name}`} className="badge badge-on-dark">
            {isHost ? `${name} (host)` : name}
          </li>
        ))}
      </ul>
    </div>
  );
}
