import { useEffect, useState } from "react";
import { io } from "socket.io-client";
import { getAccessToken } from "../api/client.ts";

// The socket reports changes at once. This slower check covers what it can't:
// missed messages, and held tables whose 10 minutes ran out.
const checkIntervalMs = 30_000;

/**
 * A number that goes up whenever something may have changed, so it can be fetched again.
 * `table:changed` is about any table, `session:changed` is about the customer's session,
 * and `cart:updated` fires when anyone at the table changes the shared cart.
 */
export function useLiveChanges(event: "table:changed" | "session:changed" | "cart:updated" | "checkout:updated"): number {
  const [changes, setChanges] = useState(0);

  useEffect(() => {
    const report = () => setChanges((count) => count + 1);
    // The token is read on every connection, because it is renewed every few minutes.
    const socket = io({ path: "/api/socket.io", auth: (send) => send({ accessToken: getAccessToken() }) });
    socket.on("connect", report);
    socket.on(event, report);
    // Refused, probably because the token is too old. Fetching again renews it.
    socket.on("connect_error", () => {
      if (!socket.active) report();
    });

    const timer = window.setInterval(() => {
      if (!socket.active) socket.connect();
      report();
    }, checkIntervalMs);

    return () => {
      window.clearInterval(timer);
      socket.disconnect();
    };
  }, [event]);

  return changes;
}
