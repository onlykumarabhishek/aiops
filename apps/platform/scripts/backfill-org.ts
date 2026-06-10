/**
 * Backfill orgId on existing rows from each row's owning user's org.
 *
 * Run once after `prisma db push` adds the orgId columns:
 *   npx tsx scripts/backfill-org.ts
 *
 * Idempotent: only updates rows where orgId is still empty.
 */
import { prisma } from "../lib/db";

const TENANT_MODELS = [
  "cloudAccount", "alertWebhook", "healingRule", "auditLog", "remediationEvent",
  "incident", "budgetAlert", "driftRecord", "apiToken", "chatMessage",
  "cloudMaturityAssessment", "schedulerJob", "securityFinding", "costRecommendation",
  "infraApproval", "agentRun", "tcoProduct", "tcoScenario",
] as const;

async function main() {
  const users = await prisma.user.findMany({ select: { id: true, org: true } });
  const byUser = new Map(users.map((u: { id: string; org: string }) => [u.id, u.org]));
  console.log(`Backfilling orgId for ${users.length} users across ${TENANT_MODELS.length} models...`);

  let total = 0;
  for (const model of TENANT_MODELS) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const delegate = (prisma as any)[model];
    if (!delegate?.updateMany) { console.warn(`  skip ${model} (no delegate)`); continue; }
    let updated = 0;
    for (const [userId, org] of byUser.entries()) {
      if (!org) continue;
      const res = await delegate.updateMany({ where: { userId, orgId: "" }, data: { orgId: org } });
      updated += res.count ?? 0;
    }
    total += updated;
    console.log(`  ${model}: ${updated} rows`);
  }
  console.log(`Done. ${total} rows backfilled.`);
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
