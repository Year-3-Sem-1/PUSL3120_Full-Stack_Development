import { useMemo, useRef } from "react";
import { toast } from "sonner";
import type { FloorTable } from "../../types/liveFloors.ts";
import { Modal } from "../Modal.tsx";
import { DownloadIcon, PrinterIcon } from "./FloorIcons.tsx";
import { HALL_LABELS } from "./statusConfig.ts";

interface TableQrModalProps {
  table: FloorTable | null;
  onClose: () => void;
}

const GRID_SIZE = 21;

function isFinderModule(row: number, col: number): boolean | null {
  const corners = [
    [0, 0],
    [0, GRID_SIZE - 7],
    [GRID_SIZE - 7, 0],
  ];
  for (const [r0, c0] of corners) {
    if (row >= r0 && row < r0 + 7 && col >= c0 && col < c0 + 7) {
      const dr = row - r0;
      const dc = col - c0;
      if (dr === 0 || dr === 6 || dc === 0 || dc === 6) return true;
      if (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4) return true;
      return false;
    }
  }
  return null;
}

function buildQrMatrix(seedText: string): boolean[][] {
  let hash = 2166136261;
  for (let i = 0; i < seedText.length; i += 1) {
    hash ^= seedText.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const matrix: boolean[][] = [];
  for (let r = 0; r < GRID_SIZE; r += 1) {
    const row: boolean[] = [];
    for (let c = 0; c < GRID_SIZE; c += 1) {
      const finder = isFinderModule(r, c);
      if (finder !== null) {
        row.push(finder);
        continue;
      }
      if (r === 6 || c === 6) {
        row.push((r + c) % 2 === 0);
        continue;
      }
      const bitSeed = (hash ^ (r * 31 + c * 17)) >>> 0;
      row.push((bitSeed & 1) === 1 || ((r * 7 + c * 13 + hash) & 3) === 0);
    }
    matrix.push(row);
  }
  return matrix;
}

export function TableQrModal({ table, onClose }: TableQrModalProps) {
  const svgRef = useRef<SVGSVGElement>(null);

  const matrix = useMemo(() => {
    return buildQrMatrix(table ? `${table.label}:${table.qrCodeSlug}` : "restora");
  }, [table]);

  if (!table) return null;

  const hallInfo = HALL_LABELS[table.hallType];
  const checkInUrl = `https://restora.app/t/${table.qrCodeSlug}`;

  const handleDownloadSvg = () => {
    if (!svgRef.current) return;
    const serializer = new XMLSerializer();
    const source = serializer.serializeToString(svgRef.current);
    const blob = new Blob([source], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${table.qrCodeSlug}-qr.svg`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(`Downloaded QR SVG for Table ${table.label}`);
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
        <div className="surface-muted rounded-2xl p-6">
          <div className="rounded-xl border border-lavender bg-surface p-4 shadow-xs">
            <svg
              ref={svgRef}
              viewBox={`0 0 ${GRID_SIZE + 2} ${GRID_SIZE + 2}`}
              className="h-44 w-44"
              role="img"
              aria-label={`QR code for table ${table.label}`}
            >
              <rect width={GRID_SIZE + 2} height={GRID_SIZE + 2} fill="#ffffff" />
              {matrix.map((row, r) =>
                row.map((filled, c) =>
                  filled ? (
                    <rect
                      key={`${r}-${c}`}
                      x={c + 1}
                      y={r + 1}
                      width={1}
                      height={1}
                      rx={0.14}
                      fill="#211b45"
                    />
                  ) : null,
                ),
              )}
            </svg>
          </div>
          <p className="text-heading mt-3 text-base font-extrabold tracking-tight">Table {table.label}</p>
          <p className="font-mono-code text-secondary mt-1 text-[0.72rem]">{checkInUrl}</p>
        </div>

        <p className="text-secondary mt-4 text-xs leading-5">
          Guests scan this tabletop code to join or start a dining session on {table.label}.
        </p>

        <div className="border-lavender mt-6 flex w-full flex-col gap-2 border-t pt-4 sm:flex-row">
          <button type="button" onClick={handlePrint} className="btn btn-secondary flex-1">
            <PrinterIcon className="h-4 w-4" />
            Print QR
          </button>
          <button type="button" onClick={handleDownloadSvg} className="btn btn-dark flex-1">
            <DownloadIcon className="h-4 w-4" />
            Download SVG
          </button>
        </div>
      </div>
    </Modal>
  );
}
