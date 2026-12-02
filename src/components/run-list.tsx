import Link from "next/link";
import { isCancelled } from "@/lib/cancel";
import { formatDateTime } from "@/lib/format";
import { runTitle } from "@/lib/trends/report";
import type { Run } from "@/lib/types";
import { StatusTag } from "./ui";

export function RunList({ runs, empty }: { runs: readonly Run[]; empty: string }) {
  if (!runs.length) return <p className="text-muted">{empty}</p>;
  return (
    <ul className="divide-y divide-line border-y border-line">
      {runs.map((r) => (
        <li key={r.id}>
          <Link
            href={`/runs/${r.id}`}
            className="grid grid-cols-[1fr_auto] items-baseline gap-x-6 gap-y-1 py-3 transition-colors hover:bg-surface sm:grid-cols-[1fr_8rem_9rem] sm:px-2"
          >
            <span className="truncate text-[1.05rem] font-medium">
              {runTitle(r)}
            </span>
            <StatusTag status={r.status} cancelled={isCancelled(r)} />
            <span className="col-span-2 text-sm text-muted sm:col-span-1 sm:text-right">{formatDateTime(r.createdAt)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
