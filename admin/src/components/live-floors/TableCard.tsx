import type { FloorTable } from "../../types/liveFloors.ts";
import { cn } from "../../utils/cn.ts";
import { EditIcon, QrCodeIcon, TabletIcon, UserIcon, UsersIcon } from "./FloorIcons.tsx";
import {
  SCREEN_STATUS_CONFIG,
  TABLE_STATUS_CONFIG,
  formatLkr,
  getScreenStatus,
  getSessionRemainingLkr,
  getSessionTotalLkr,
} from "./statusConfig.ts";

interface TableCardProps {
  table: FloorTable;
  selected: boolean;
  onSelect: (table: FloorTable) => void;
  onViewQr: (table: FloorTable) => void;
  onEdit: (table: FloorTable) => void;
  onUnpairScreen?: (table: FloorTable) => void;
}

export function TableCard({ table, selected, onSelect, onViewQr, onEdit, onUnpairScreen }: TableCardProps) {
  const statusStyle = TABLE_STATUS_CONFIG[table.status];
  const screenStatus = getScreenStatus(table);
  const screenStyle = SCREEN_STATUS_CONFIG[screenStatus];
  const sessionTotal = getSessionTotalLkr(table.session);
  const remainingTotal = getSessionRemainingLkr(table.session);
  const isInactive = table.status === "inactive";

  return (
    <article
      onClick={() => onSelect(table)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect(table);
        }
      }}
      tabIndex={0}
      role="button"
      aria-pressed={selected}
      aria-label={`Inspect table ${table.label}`}
      className={cn(
        "group relative flex cursor-pointer flex-col justify-between overflow-hidden rounded-[1.35rem] border bg-surface p-4 pl-5 text-left transition-all duration-150 focus-visible:outline-2 focus-visible:outline-primary",
        selected
          ? "border-primary bg-primary-soft/30 ring-2 ring-[#f5a623]/25"
          : "border-lavender hover:border-strong hover:bg-app/50",
        isInactive && "opacity-75",
      )}
    >
      <span
        aria-hidden="true"
        className={cn("absolute inset-y-0 left-0 w-1.5 transition-colors", statusStyle.accentBarClass)}
      />

      <div>
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-heading text-lg font-extrabold tracking-tight">{table.label}</h3>
              {table.session ? (
                <span className="font-mono-code rounded-md bg-lavender-light px-1.5 py-0.5 text-[0.65rem] font-bold text-heading">
                  PIN {table.session.joinPin}
                </span>
              ) : null}
            </div>
            <p className="text-secondary mt-1 inline-flex items-center gap-1.5 text-xs font-semibold">
              <UsersIcon className="h-3.5 w-3.5" />
              <span>
                {table.session
                  ? `${table.session.groupMembers.length}/${table.capacity} Pax`
                  : `${table.capacity} Pax`}
              </span>
            </p>
            <p className="mt-1.5">
              <span
                className={cn("badge gap-1 text-[0.6rem]", screenStyle.badgeClass)}
                title={
                  table.displayDevice
                    ? `Table screen paired ${new Date(table.displayDevice.pairedAt).toLocaleString()}, last seen ${new Date(table.displayDevice.lastSeenAt).toLocaleString()}`
                    : "No table screen is paired to this table"
                }
              >
                <TabletIcon className="h-3 w-3" />
                {screenStyle.label}
              </span>
            </p>
          </div>

          <span className={cn("badge", statusStyle.badgeClass)}>
            <span className={cn("status-dot", statusStyle.dotClass)} />
            {statusStyle.label}
          </span>
        </div>

        <div className="surface-muted mt-3.5 min-h-[3.25rem] rounded-xl px-3 py-2.5 text-xs">
          {table.session ? (
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <p className="text-heading inline-flex min-w-0 items-center gap-1.5 font-extrabold">
                  <UserIcon className="text-secondary h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{table.session.hostName}</span>
                </p>
                <span className="text-secondary shrink-0 text-[0.7rem] font-bold">
                  Round {table.session.currentRound}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-secondary font-semibold">
                  {table.status === "in-checkout" ? "Remaining due" : "Live bill"}
                </span>
                <span className="text-heading font-extrabold tabular-nums">
                  {formatLkr(table.status === "in-checkout" ? remainingTotal : sessionTotal)}
                </span>
              </div>
            </div>
          ) : table.upcomingReservation ? (
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-heading truncate font-extrabold">
                  {table.upcomingReservation.hostName}
                </span>
                <span className="badge badge-warning">{table.upcomingReservation.time}</span>
              </div>
              <p className="text-secondary text-[0.7rem] font-semibold">
                Reserved for {table.upcomingReservation.partySize} Pax · PIN{" "}
                <span className="font-mono-code text-heading">{table.upcomingReservation.joinPin}</span>
              </p>
            </div>
          ) : (
            <div className="flex h-full items-center justify-between gap-2 py-1">
              <span className="text-secondary font-semibold">
                {isInactive ? "Disabled from service" : table.status === "cleaning" ? "Being cleaned" : "Ready for guests"}
              </span>
              <span className="text-secondary text-[0.68rem] font-bold opacity-0 transition-opacity group-hover:opacity-100">
                Inspect →
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="mt-3.5 flex items-center gap-2">
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onViewQr(table);
          }}
          className="btn btn-outline btn-sm flex-1 justify-center gap-1.5"
        >
          <QrCodeIcon className="h-3.5 w-3.5" />
          <span>View QR</span>
        </button>
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onEdit(table);
          }}
          className="btn btn-secondary btn-sm flex-1 justify-center gap-1.5"
        >
          <EditIcon className="h-3.5 w-3.5" />
          <span>Edit Table</span>
        </button>
      </div>

      {table.displayDevice && onUnpairScreen ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onUnpairScreen(table);
          }}
          className="btn btn-ghost btn-sm mt-2 w-full justify-center gap-1.5"
        >
          <TabletIcon className="h-3.5 w-3.5" />
          <span>Unpair screen</span>
        </button>
      ) : null}
    </article>
  );
}
