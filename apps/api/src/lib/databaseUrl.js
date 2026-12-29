// Which database the app uses. SUPABASE_DATABASE_URL wins because Vercel's Prisma
// integration owns DATABASE_URL there and doesn't let it be edited.
function databaseUrl(env = process.env) {
  return (env.SUPABASE_DATABASE_URL || '').trim() || env.DATABASE_URL;
}

// Supabase's port 6543 shares connections between requests, which suits the app but not
// "prisma migrate". Releases use port 5432 on the same address, which keeps one connection.
function sessionDatabaseUrl(value) {
  let url;
  try { url = new URL(value); } catch { return value; }
  if (!url.hostname.endsWith('.pooler.supabase.com') || url.port !== '6543') return value;
  url.port = '5432';
  url.searchParams.delete('pgbouncer');
  return url.toString();
}

module.exports = { databaseUrl, sessionDatabaseUrl };
