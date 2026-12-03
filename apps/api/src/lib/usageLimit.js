// Hard caps on paid or rate-limited outside services (Brave Search, the
// ipapi.is IP lookup), counted in the database (SearchUsage) so every server
// instance shares one total. Each call is counted before it is made; when the
// cap for the period is used up, or the count can't be checked, the call is
// refused. CommonJS so plain-node scripts can require it too.

let usageDb = null;
function usageDatabase() {
  // Reuse the app's client when it exists (src/lib/prisma.ts); scripts get their own.
  if (!usageDb) usageDb = globalThis.prisma || new (require('@prisma/client').PrismaClient)();
  return usageDb;
}

/** "2026-12" (UTC month) or "2026-12-02" (UTC day). */
const periodKey = (per) => new Date().toISOString().slice(0, per === 'day' ? 10 : 7);

/**
 * Count one call to `service` in the current period.
 * @returns {Promise<boolean>} true when the call may go ahead.
 * @throws when the count can't be checked (callers treat that as "don't call").
 */
async function reserveUsage(service, limit, per = 'month') {
  const period = periodKey(per);
  const rows = await usageDatabase().$queryRaw`
    INSERT INTO "SearchUsage" ("provider", "month", "count", "updatedAt")
    SELECT ${service}, ${period}, 1, NOW() WHERE ${limit} > 0
    ON CONFLICT ("provider", "month") DO UPDATE
      SET "count" = "SearchUsage"."count" + 1, "updatedAt" = NOW()
      WHERE "SearchUsage"."count" < ${limit}
    RETURNING "count"`;
  return rows.length > 0;
}

/** Calls counted for `service` in the current period. */
async function usageCount(service, per = 'month') {
  const period = periodKey(per);
  const rows = await usageDatabase().$queryRaw`SELECT "count" FROM "SearchUsage" WHERE "provider" = ${service} AND "month" = ${period}`;
  return { period, used: rows.length ? rows[0].count : 0 };
}

/** Add `n` to the count for `service` in the current period (usage billed per item, e.g. Apify posts). */
async function addUsage(service, n, per = 'month') {
  const amount = Math.max(0, Math.round(Number(n) || 0));
  if (!amount) return;
  const period = periodKey(per);
  await usageDatabase().$executeRaw`
    INSERT INTO "SearchUsage" ("provider", "month", "count", "updatedAt")
    VALUES (${service}, ${period}, ${amount}, NOW())
    ON CONFLICT ("provider", "month") DO UPDATE
      SET "count" = "SearchUsage"."count" + ${amount}, "updatedAt" = NOW()`;
}

module.exports = { reserveUsage, usageCount, addUsage };
