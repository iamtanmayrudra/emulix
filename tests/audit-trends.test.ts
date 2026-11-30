import { describe, expect, it } from "vitest";
import { createAuditJob } from "../src/lib/audit/jobs";
import type { AuditResult } from "../src/lib/audit/summary";
import { auditTrends } from "../src/lib/reports/dashboard";

let counter = 0;
const newUser = () => `trend-user-${(counter += 1)}-${Math.random().toString(36).slice(2, 8)}`;

function result(overall: number): AuditResult {
  return {
    requestedUrl: "https://8.8.8.8/",
    finalUrl: "https://8.8.8.8/",
    formFactor: "mobile",
    fetchedAt: "2026-10-30T10:00:00.000Z",
    // Four equal scores, so the overall average is exactly `overall`.
    scores: ["performance", "accessibility", "best-practices", "seo"].map((id) => ({ id, label: id, value: overall })),
    vitals: [],
    findings: [],
  };
}

/** createAuditJob stamps the real time, so each audit is given an explicit, increasing start time. */
async function audit(userId: string, url: string, overall: number, minute: number, formFactor: "mobile" | "desktop" = "mobile", status: "completed" | "failed" = "completed") {
  const job = await createAuditJob({ owner: `user:${userId}`, url, formFactor });
  job.createdAt = `2026-11-20T10:${String(minute).padStart(2, "0")}:00.000Z`;
  job.status = status;
  job.result = status === "completed" ? result(overall) : null;
  job.finishedAt = new Date(new Date(job.createdAt).getTime() + 30_000).toISOString();
}

describe("audit score trends", () => {
  it("is empty for someone who has not audited anything", () => {
    expect(auditTrends(newUser())).toEqual([]);
  });

  it("reports the latest score, the change since the audit before, and the history oldest first", async () => {
    const userId = newUser();
    await audit(userId, "https://8.8.8.8/", 60, 1);
    await audit(userId, "https://8.8.8.8/", 72, 2);
    await audit(userId, "https://8.8.8.8/", 90, 3);
    const [trend] = auditTrends(userId);
    expect(trend).toMatchObject({ latest: 90, previous: 72, delta: 18, history: [60, 72, 90], runs: 3, formFactor: "Mobile" });
  });

  it("marks a page audited once as having no previous score", async () => {
    const userId = newUser();
    await audit(userId, "https://8.8.8.8/", 55, 1);
    expect(auditTrends(userId)[0]).toMatchObject({ latest: 55, previous: null, delta: null, history: [55], runs: 1 });
  });

  it("tracks mobile and desktop separately, and ignores a fragment on the address", async () => {
    const userId = newUser();
    await audit(userId, "https://8.8.8.8/", 50, 1, "mobile");
    await audit(userId, "https://8.8.8.8/#pricing", 80, 2, "mobile");
    await audit(userId, "https://8.8.8.8/", 95, 3, "desktop");
    const trends = auditTrends(userId);
    expect(trends).toHaveLength(2);
    expect(trends[0]).toMatchObject({ formFactor: "Desktop", runs: 1 });
    expect(trends[1]).toMatchObject({ formFactor: "Mobile", runs: 2, delta: 30 });
  });

  it("leaves out audits that did not finish, and keeps users apart", async () => {
    const alice = newUser();
    await audit(alice, "https://8.8.8.8/", 70, 1);
    await audit(alice, "https://8.8.8.8/", 0, 2, "mobile", "failed");
    expect(auditTrends(alice)[0]).toMatchObject({ latest: 70, runs: 1 });
    expect(auditTrends(newUser())).toEqual([]);
  });

  it("limits how many pages it lists", async () => {
    const userId = newUser();
    for (let index = 0; index < 6; index += 1) await audit(userId, `https://8.8.8.${index}/`, 50 + index, index);
    expect(auditTrends(userId, 4)).toHaveLength(4);
  });
});
