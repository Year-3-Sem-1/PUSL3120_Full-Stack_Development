import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { joinSession, type TableSession } from "../api/qr.ts";
import { cn } from "../utils/cn.ts";
import { describeError } from "../utils/format.ts";
import { joinPinField } from "../utils/validation.ts";
import { Button, Modal } from "./ui/index.ts";

const pinSchema = z.object({ pin: joinPinField });

interface JoinTableProps {
  qrToken: string;
  tableLabel: string;
  onJoined: (session: TableSession) => void;
  onClose: () => void;
}

export function JoinTable({ qrToken, tableLabel, onJoined, onClose }: JoinTableProps) {
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(pinSchema), defaultValues: { pin: "" } });

  const join = async ({ pin }: { pin: string }) => {
    setError(null);
    try {
      onJoined(await joinSession(qrToken, pin));
    } catch (caught) {
      setError(describeError(caught));
    }
  };

  const problem = errors.pin?.message ?? error;

  return (
    <Modal open title={`Join table ${tableLabel}`} size="sm" onClose={onClose}>
      <form onSubmit={handleSubmit(join)} noValidate>
        <label htmlFor="join-pin" className="field-label block">
          4-digit PIN
        </label>
        <input
          id="join-pin"
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={4}
          placeholder="0000"
          className={cn("field mt-2 text-center text-2xl font-extrabold tracking-[0.45em]", problem && "field-invalid")}
          aria-invalid={Boolean(problem)}
          aria-describedby="join-pin-help"
          {...register("pin")}
        />
        <p id="join-pin-help" role={problem ? "alert" : undefined} className={problem ? "field-error" : "field-hint"}>
          {problem ?? "Ask the person who started. It is on their phone."}
        </p>
        <Button type="submit" size="lg" className="mt-5 w-full" loading={isSubmitting}>
          Join
        </Button>
      </form>
    </Modal>
  );
}
