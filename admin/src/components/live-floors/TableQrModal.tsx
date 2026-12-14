import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import type { FloorTable } from "../../types/liveFloors.ts";
import { Modal } from "../Modal.tsx";
import { DownloadIcon, PrinterIcon } from "./FloorIcons.tsx";
import { HALL_LABELS } from "./statusConfig.ts";

interface TableQrModalProps {
  table: FloorTable | null;
  onClose: () => void;
}

const CUSTOMER_ORIGIN = (
  import.meta.env.VITE_CUSTOMER_ORIGIN || "http://localhost:5175"
).replace(/\/+$/, "");

export function TableQrModal({ table, onClose }: TableQrModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>("");
  const [qrSvg, setQrSvg] = useState<string>("");
  const [generating, setGenerating] = useState(false);

  const checkInUrl = table ? `${CUSTOMER_ORIGIN}/t/${table.qrCodeSlug}` : "";

  useEffect(() => {
    if (!table || !checkInUrl) return;
    let cancelled = false;
    setGenerating(true);

    Promise.all([
      QRCode.toDataURL(checkInUrl, {
        width: 512,
        margin: 2,
        errorCorrectionLevel: "M",
        color: { dark: "#211b45", light: "#ffffff" },
      }),
      QRCode.toString(checkInUrl, {
        type: "svg",
        margin: 2,
        errorCorrectionLevel: "M",
        color: { dark: "#211b45", light: "#ffffff" },
      }),
    ])
      .then(([dataUrl, svgString]) => {
        if (cancelled) return;
        setQrDataUrl(dataUrl);
        setQrSvg(svgString);
      })
      .catch(() => {
        if (!cancelled) toast.error("Could not generate QR code.");
      })
      .finally(() => {
        if (!cancelled) setGenerating(false);
      });

    return () => {
      cancelled = true;
    };
  }, [table, checkInUrl]);

  if (!table) return null;

  const hallInfo = HALL_LABELS[table.hallType];

  const handleDownloadSvg = () => {
    if (!qrSvg) return;
    const blob = new Blob([qrSvg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${table.qrCodeSlug}-qr.svg`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(`Downloaded scannable QR SVG for Table ${table.label}`);
  };

  const handleDownloadPng = () => {
    if (!qrDataUrl) return;
    const link = document.createElement("a");
    link.href = qrDataUrl;
    link.download = `${table.qrCodeSlug}-qr.png`;
    link.click();
    toast.success(`Downloaded scannable QR PNG for Table ${table.label}`);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <Modal
      open={Boolean(table)}
      onClose={onClose}
      eyebrow="Tabletop QR display"
      title={`Table ${table.label} QR Code`}
      subtitle={`${hallInfo.name} · ${table.capacity} Pax`}
      size="sm"
    >
      <div className="flex flex-col items-center text-center">
        <div className="surface-muted w-full rounded-2xl p-6">
          <div className="mx-auto inline-flex rounded-xl border border-lavender bg-surface p-3 shadow-xs">
            {generating || !qrDataUrl ? (
              <div className="skeleton h-48 w-48 rounded-lg" />
            ) : (
              <img
                src={qrDataUrl}
                alt={`Scannable QR code for Table ${table.label}`}
                className="h-48 w-48 rounded-lg object-contain"
              />
            )}
          </div>
          <p className="text-heading mt-3 text-base font-extrabold tracking-tight">
            Table {table.label}
          </p>
          <p className="font-mono-code text-secondary mt-1 break-all text-[0.72rem]">
            {checkInUrl}
          </p>
          <a
            href={checkInUrl}
            target="_blank"
            rel="noreferrer"
            className="btn btn-outline btn-sm mt-3"
          >
            Open QR Destination ↗
          </a>
        </div>

        <p className="text-secondary mt-4 text-xs leading-5">
          Scan this QR code with any camera or QR reader to open Table {table.label} in the customer app.
        </p>

        <div className="border-lavender mt-5 flex w-full flex-col gap-2 border-t pt-4 sm:flex-row">
          <button type="button" onClick={handlePrint} className="btn btn-secondary flex-1">
            <PrinterIcon className="h-4 w-4" />
            Print
          </button>
          <button type="button" onClick={handleDownloadSvg} className="btn btn-outline flex-1">
            <DownloadIcon className="h-4 w-4" />
            SVG
          </button>
          <button type="button" onClick={handleDownloadPng} className="btn btn-primary flex-1">
            <DownloadIcon className="h-4 w-4" />
            PNG
          </button>
        </div>
      </div>
    </Modal>
  );
}
