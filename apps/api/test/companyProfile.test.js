const test = require('node:test');
const assert = require('node:assert/strict');
const { parseCompanySize, parseLinkedInCompany, parseGenericLinkedIn } = require('../src/lib/companyProfile');

const url = 'https://www.linkedin.com/company/x';
const fromText = (content) => parseGenericLinkedIn({ title: 'X | LinkedIn', url, content }).employees;

test('headcounts written the European way are read whole (Eni, 2026-12-30)', () => {
  assert.equal(fromText('Eni is an integrated energy company, founded in 1953, with 31.376 employees in 69 countries.'), 31376);
  assert.equal(fromText('a group with 31 376 employees'), 31376);
  assert.equal(fromText('a group with 31’376 employees'), 31376);
  assert.equal(fromText('a group with 1.250.000 employees'), 1250000);
});

test('the usual ways are read as before', () => {
  assert.equal(fromText('We have 31,376 employees'), 31376);
  assert.equal(fromText('We have 376 employees'), 376);
  assert.equal(fromText('We have 4500 employees'), 4500);
  assert.equal(fromText('201-500 employees'), 500);
  assert.equal(fromText('Founded in 1953. 200 employees'), 200);
  assert.equal(fromText('In 2019 500 employees joined'), 500);
  assert.equal(fromText('A company in Texas'), null);
});

test('company size and "Employees - Now" read both styles', () => {
  assert.deepEqual(parseCompanySize('Company size: 51-200 employees'), { employees: 126, range: '51–200' });
  assert.deepEqual(parseCompanySize('Company size: 10,001+ employees'), { employees: 10001, range: '10,001+' });
  assert.equal(parseCompanySize('Company size: 1.001-5.000 employees').employees, 3001);
  assert.equal(parseLinkedInCompany({ url, content: 'Employees - Now: 31.376' }).employees, 31376);
  assert.equal(parseLinkedInCompany({ url, content: 'Employees - Now: 1,204' }).employees, 1204);
});
