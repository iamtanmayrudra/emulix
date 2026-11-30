import type { JobStatus, TestJob } from "@/lib/mock-data";
import { normalizeSiteUrl } from "@/lib/sites/normalize";
import { listReports, type ReportEntry } from "./index";

/**
 * What the dashboard shows about the signed-in user's own work. It reads the same record as the Reports page, so the two
 * always agree. The example rows that the Reports page shows to someone with no history are never used here: a new account
 * sees an empty dashboard, not made-up jobs.
 */

/** The same format as the Reports page, so a job reads the same in both places. */
function formatWhen(iso: string): string {
  return `${iso.slice(0, 16).replace("T", " ")} UTC`;
}

function ownEntries(userId: string): ReportEntry[] {
  return listReports(userId).filter((entry) => !entry.sample);
}

/** The newest jobs, as the dashboard's timeline draws them. */
export function recentJobs(userId: string, limit = 4): TestJob[] {
  return ownEntries(userId)
    .slice(0, limit)
    .map((entry) => ({
      id: entry.id,
      type: entry.kind,
      target: entry.target,
      profile: entry.device,
      status: entry.status satisfies JobStatus,
      startedAt: formatWhen(entry.startedAt),
    }));
}

export type DashboardTotals = {
  /** Every job the user has run: website tests, live sessions and audits. */
  total: number;
  completed: number;
  /** Whole percent of jobs that completed. Zero when there are none. */
  successRate: number;
  /** Audits started in the current calendar month (UTC), which is the period the plan limits count. */
  auditsThisPeriod: number;
  /** APK tests started in the current calendar month (UTC). */
  apkUploadsThisPeriod: number;
};

export function dashboardTotals(userId: string, now: Date = new Date()): DashboardTotals {
  const entries = ownEntries(userId);
  const completed = entries.filter((entry) => entry.status === "completed").length;
  const month = now.toISOString().slice(0, 7);
  return {
    total: entries.length,
    completed,
    successRate: entries.length > 0 ? Math.round((completed / entries.length) * 100) : 0,
    auditsThisPeriod: entries.filter((entry) => entry.kind === "audit" && entry.startedAt.slice(0, 7) === month).length,
    // A test that could not start (the app would not install, or the server had no room) does not use up a test.
    apkUploadsThisPeriod: entries.filter((entry) => entry.kind === "apk" && entry.status !== "failed" && entry.startedAt.slice(0, 7) === month).length,
  };
}

export type AuditTrend = {
  /** The audited address. */
  target: string;
  /** Mobile or desktop: the same page scores differently on each, so they are tracked apart. */
  formFactor: "Mobile" | "Desktop";
  latest: number;
  /** The score before the latest one, or null for the first audit of this page. */
  previous: number | null;
  /** latest minus previous, or null for the first audit. */
  delta: number | null;
  /** Overall scores, oldest first, at most `HISTORY_LENGTH`. */
  history: number[];
  runs: number;
  lastRunAt: string;
};

const HISTORY_LENGTH = 8;

/**
 * How each audited page is scoring over time: the newest overall score, the change since the audit before it, and a short
 * history to draw. Only audits that finished with a result count, and one page on mobile and on desktop are two lines.
 * Pages are listed by when they were last audited, newest first.
 */
export function auditTrends(userId: string, limit = 4): AuditTrend[] {
  const groups = new Map<string, ReportEntry[]>();
  for (const entry of ownEntries(userId)) {
    if (entry.kind !== "audit" || entry.status !== "completed" || !entry.audit) continue;
    const key = `${normalizeSiteUrl(entry.target) ?? entry.target}|${entry.device}`;
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }

  const trends: AuditTrend[] = [];
  for (const runs of groups.values()) {
    // listReports is newest first, so reverse for the history and take the head for the latest.
    const oldestFirst = [...runs].reverse();
    const scores = oldestFirst.map((run) => run.audit!.overall);
    const latest = scores[scores.length - 1];
    const previous = scores.length > 1 ? scores[scores.length - 2] : null;
    trends.push({
      target: runs[0].target,
      formFactor: runs[0].device.startsWith("Desktop") ? "Desktop" : "Mobile",
      latest,
      previous,
      delta: previous === null ? null : latest - previous,
      history: scores.slice(-HISTORY_LENGTH),
      runs: runs.length,
      lastRunAt: runs[0].startedAt,
    });
  }
  return trends.sort((a, b) => b.lastRunAt.localeCompare(a.lastRunAt)).slice(0, limit);
}
