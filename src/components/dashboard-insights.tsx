import Link from "next/link";
import { BugIcon, ChevronRightIcon } from "@/components/device-lab/icons";
import type { BugSummary } from "@/lib/bugs/store";
import type { AuditTrend } from "@/lib/reports/dashboard";
import { toolLink } from "@/lib/sites/normalize";

function hostOf(address: string): string {
  try {
    const url = new URL(address);
    return `${url.hostname.replace(/^www\./, "")}${url.pathname === "/" ? "" : url.pathname}`;
  } catch {
    return address;
  }
}

function tone(score: number): string {
  return score >= 90 ? "text-success" : score >= 50 ? "text-warning" : "text-danger";
}

/** A small line of the last few scores. It is decoration: the numbers beside it say the same thing. */
function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return <span aria-hidden="true" className="h-8 w-24 shrink-0" />;
  const width = 96;
  const height = 32;
  const points = values.map((value, index) => `${(index / (values.length - 1)) * width},${height - 3 - (Math.max(0, Math.min(100, value)) / 100) * (height - 6)}`);
  return (
    <svg aria-hidden="true" viewBox={`0 0 ${width} ${height}`} className="h-8 w-24 shrink-0 text-accent">
      <polyline points={points.join(" ")} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={points[points.length - 1].split(",")[0]} cy={points[points.length - 1].split(",")[1]} r="2.5" fill="currentColor" />
    </svg>
  );
}

function Delta({ delta }: { delta: number | null }) {
  if (delta === null) return <span className="text-xs text-muted">First audit</span>;
  if (delta === 0) return <span className="text-xs text-muted">No change</span>;
  return (
    <span className={`text-xs font-semibold ${delta > 0 ? "text-success" : "text-danger"}`}>
      {delta > 0 ? "▲" : "▼"} {Math.abs(delta)} since last audit
    </span>
  );
}

/** Each audited page with its newest overall score, the change since the audit before, and a short history. */
export function AuditTrends({ trends }: { trends: AuditTrend[] }) {
  return (
    <section aria-labelledby="score-trends" className="min-w-0 rounded-2xl border border-border bg-surface p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <h2 id="score-trends" className="text-lg font-semibold tracking-tight">
          Score trends
        </h2>
        <Link href="/optimize" className="inline-flex items-center gap-1 text-sm font-semibold text-accent">
          Run an audit
          <ChevronRightIcon className="h-4 w-4" />
        </Link>
      </div>
      {trends.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-border p-5 text-center text-sm text-muted">
          Audit a page more than once and its score history shows here, so you can see whether your fixes helped.
        </p>
      ) : (
        <ul className="mt-4 divide-y divide-border">
          {trends.map((trend) => (
            <li key={`${trend.target}|${trend.formFactor}`} className="flex items-center gap-4 py-3">
              <p className={`w-10 shrink-0 text-2xl font-bold tabular-nums ${tone(trend.latest)}`} aria-label={`Latest score ${trend.latest}`}>
                {trend.latest}
              </p>
              <div className="min-w-0 flex-1">
                <Link href={toolLink("optimize", trend.target)} title="Run this audit again" className="block truncate text-sm font-medium hover:text-accent">
                  {hostOf(trend.target)}
                </Link>
                <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted">
                  {trend.formFactor} · {trend.runs} {trend.runs === 1 ? "audit" : "audits"} · <Delta delta={trend.delta} />
                </p>
              </div>
              <Sparkline values={trend.history} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The newest open bugs saved from live sessions, with a link to the Bugs page. */
export function OpenBugs({ bugs }: { bugs: BugSummary[] }) {
  const open = bugs.filter((bug) => bug.status === "open");
  return (
    <section aria-labelledby="open-bugs" className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h2 id="open-bugs" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
          <BugIcon className="h-5 w-5 text-danger" />
          Open bugs
        </h2>
        <Link href="/bugs" className="inline-flex items-center gap-1 text-sm font-semibold text-accent">
          {open.length > 0 ? `All ${bugs.length}` : "Bugs"}
          <ChevronRightIcon className="h-4 w-4" />
        </Link>
      </div>
      {open.length === 0 ? (
        <p className="mt-3 text-sm text-muted">{bugs.length > 0 ? "Everything you saved is resolved." : "Capture a bug in a live session and keep it here."}</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {open.slice(0, 3).map((bug) => (
            <li key={bug.id} className="text-sm">
              <Link href="/bugs" className="block truncate font-medium hover:text-accent">
                {bug.title}
              </Link>
              <p className="truncate text-xs text-muted">
                {bug.deviceName} · {hostOf(bug.pageUrl)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
