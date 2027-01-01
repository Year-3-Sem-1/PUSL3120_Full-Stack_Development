import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { ApiError } from "../api/client.ts";
import { requestStartCode, type ScannedTable, startDineIn, type TableSession } from "../api/qr.ts";
import { cn } from "../utils/cn.ts";
import { describeApiError, describeError } from "../utils/format.ts";
import { startCodeField } from "../utils/validation.ts";
import { Button, Modal } from "./ui/index.ts";

const codeSchema = z.object({ code: startCodeField });

interface StartOrderingProps {
  qrToken: string;
  table: ScannedTable;
  onStarted: (session: TableSession) => void;
  /** Someone else started at this table first. */
  onTaken: () => void;
  onClose: () => void;
}

export function StartOrdering({ qrToken, table, onStarted, onTaken, onClose }: StartOrderingProps) {
  const [partySize, setPartySize] = useState(1);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const [isRequesting, setIsRequesting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(codeSchema), defaultValues: { code: "" } });

  useEffect(() => {
    if (!secondsLeft) return;
    const timer = window.setTimeout(() => {
      setSecondsLeft(secondsLeft - 1);
      if (secondsLeft === 1) setError(describeApiError("START_CODE_EXPIRED"));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [secondsLeft]);

  const handleError = (caught: unknown) => {
    if (caught instanceof ApiError && caught.code === "SESSION_ALREADY_STARTED") return onTaken();
    if (caught instanceof ApiError && caught.code === "START_CODE_EXPIRED") setSecondsLeft(0);
    setError(describeError(caught));
  };

  const showCode = async () => {
    setError(null);
    setIsRequesting(true);
    try {
      setSecondsLeft(await requestStartCode(qrToken));
      reset();
    } catch (caught) {
      handleError(caught);
    } finally {
      setIsRequesting(false);
    }
  };

  const start = async ({ code }: { code: string }) => {
    setError(null);
    try {
      onStarted(await startDineIn(qrToken, { code, partySize }));
    } catch (caught) {
      handleError(caught);
    }
  };

  const problem = errors.code?.message ?? error;
  const isGroup = partySize > 1;

  return (
    <Modal open title={`Start ordering at table ${table.label}`} size="sm" onClose={onClose}>
      {secondsLeft === null ? (
        <>
          <p className="text-secondary text-sm leading-6">Who is ordering at this table?</p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <Button variant={isGroup ? "outline" : "dark"} aria-pressed={!isGroup} onClick={() => setPartySize(1)}>
              Just me
            </Button>
            <Button
              variant={isGroup ? "dark" : "outline"}
              aria-pressed={isGroup}
              disabled={table.capacity < 2}
              onClick={() => setPartySize(Math.max(2, partySize))}
            >
              A group
            </Button>
          </div>
          {isGroup ? (
            <>
              <label htmlFor="party-size" className="field-label mt-5 block">
                How many people, including you?
              </label>
              <select
                id="party-size"
                className="field mt-2"
                value={partySize}
                onChange={(event) => setPartySize(Number(event.target.value))}
              >
                {Array.from({ length: table.capacity - 1 }, (_, index) => index + 2).map((size) => (
                  <option key={size} value={size}>
                    {size} people
                  </option>
                ))}
              </select>
            </>
          ) : null}
          {error ? (
            <p role="alert" className="alert alert-error mt-5 text-sm">
              {error}
            </p>
          ) : null}
          <Button size="lg" className="mt-5 w-full" loading={isRequesting} onClick={() => void showCode()}>
            Continue
          </Button>
        </>
      ) : (
        <form onSubmit={handleSubmit(start)} noValidate>
          <label htmlFor="start-code" className="field-label block">
            Type the 4-digit code on the table's screen
          </label>
          <input
            id="start-code"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            maxLength={4}
            placeholder="0000"
            className={cn("field mt-2 text-center text-2xl font-extrabold tracking-[0.45em]", problem && "field-invalid")}
            aria-invalid={Boolean(problem)}
            aria-describedby="start-code-help"
            {...register("code")}
          />
          <p
            id="start-code-help"
            role={problem ? "alert" : undefined}
            className={problem ? "field-error" : "field-hint"}
          >
            {problem ?? "This shows us that you are at the table."}
          </p>
          <Button type="submit" size="lg" className="mt-5 w-full" loading={isSubmitting} disabled={secondsLeft === 0}>
            Start ordering
          </Button>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <Button variant="ghost" size="sm" disabled={isSubmitting} onClick={() => setSecondsLeft(null)}>
              Back
            </Button>
            {secondsLeft === 0 ? (
              <Button variant="secondary" size="sm" loading={isRequesting} onClick={() => void showCode()}>
                Show a new code
              </Button>
            ) : (
              <p className="text-secondary text-xs tabular-nums">Code runs out in {secondsLeft}s</p>
            )}
          </div>
        </form>
      )}
    </Modal>
  );
}
