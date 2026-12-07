// The publisher's own article for leads found through Google News, whose
// saved link is a news.google.com redirect (lib/newsArticle.js). Each lead
// is looked up once (signals.articleChecked), with one free Brave search.
const { PrismaClient } = require('@prisma/client');
const { resolveNewsLinks } = require('../src/lib/newsArticle');

const prisma = new PrismaClient();

resolveNewsLinks(prisma, { limit: Number(process.env.LIMIT || 25) })
  .then((result) => console.log(`News articles: ${result.found} found of ${result.checked} checked${result.waiting ? `, ${result.waiting} left for later` : ''}`))
  .catch((error) => {
    console.error('News article lookups failed:', error.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
