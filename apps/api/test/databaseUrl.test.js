const test = require('node:test');
const assert = require('node:assert/strict');
const { databaseUrl, sessionDatabaseUrl } = require('../src/lib/databaseUrl');

test('the Supabase address wins; without it the usual one is used', () => {
  assert.equal(databaseUrl({ DATABASE_URL: 'old', SUPABASE_DATABASE_URL: ' new\n' }), 'new');
  assert.equal(databaseUrl({ DATABASE_URL: 'old', SUPABASE_DATABASE_URL: '' }), 'old');
  assert.equal(databaseUrl({ DATABASE_URL: 'old' }), 'old');
  assert.equal(databaseUrl({}), undefined);
});

test('releases use the Supabase port that keeps one connection', () => {
  assert.equal(
    sessionDatabaseUrl('postgresql://postgres.ref:p%40ss@aws-2-us-east-1.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=5'),
    'postgresql://postgres.ref:p%40ss@aws-2-us-east-1.pooler.supabase.com:5432/postgres?connection_limit=5',
  );
});

test('any other database address is left as it is', () => {
  for (const value of ['postgresql://u:p@localhost:5432/leads', 'postgres://u:p@db.prisma.io:5432/postgres?sslmode=require', undefined, '']) {
    assert.equal(sessionDatabaseUrl(value), value);
  }
});
