// Company behind a website visitor's network (ipapi.is response -> organisation).
const test = require('node:test');
const assert = require('node:assert/strict');
const { organisationOf, isIdentified, clientIp, isPrivateIp, lookupOrganisation } = require('../src/lib/visitorCompany');

test('a business network names the company', () => {
  const org = organisationOf({ company: { name: 'Acme Logistics Inc', domain: 'www.acmelogistics.com', type: 'business' }, asn: { org: 'Comcast', type: 'isp' } });
  assert.deepEqual(org, { orgName: 'Acme Logistics Inc', orgDomain: 'acmelogistics.com', orgType: 'business' });
  assert.equal(isIdentified(org.orgType), true);
  assert.equal(isIdentified(organisationOf({ company: { name: 'State University', domain: 'su.edu', type: 'education' } }).orgType), true);
});

test('home broadband, mobile, VPN and cloud hosts are not companies', () => {
  assert.equal(organisationOf({ company: { name: 'Comcast Cable', domain: 'comcast.net', type: 'isp' } }).orgType, 'isp');
  assert.equal(organisationOf({ is_mobile: true, company: { name: 'T-Mobile', type: 'isp' } }).orgType, 'mobile');
  assert.equal(organisationOf({ is_vpn: true, company: { name: 'Acme', type: 'business' } }).orgType, 'vpn');
  assert.equal(organisationOf({ is_datacenter: true, company: { name: 'Amazon', type: 'hosting' } }).orgType, 'hosting');
  for (const type of ['isp', 'mobile', 'vpn', 'hosting', 'unknown', 'internal']) assert.equal(isIdentified(type), false);
});

test("Amzur's own network is internal", () => {
  assert.equal(organisationOf({ company: { name: 'Amzur Technologies', domain: 'amzur.com', type: 'business' } }).orgType, 'internal');
});

test('the anonymous (no key) response shape is handled', () => {
  assert.deepEqual(organisationOf({ company: 'Microsoft Corporation', asn: 'AS8068 Microsoft Corporation' }), { orgName: null, orgDomain: null, orgType: 'unknown' });
});

test('IP comes from the hosting headers; private addresses are skipped', async () => {
  assert.equal(clientIp({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' }), '203.0.113.7');
  assert.equal(clientIp({ 'x-real-ip': '198.51.100.2', 'x-forwarded-for': '203.0.113.7' }), '198.51.100.2');
  assert.equal(clientIp({}), null);
  assert.equal(isPrivateIp('192.168.1.4'), true);
  assert.equal(isPrivateIp('172.20.0.1'), true);
  assert.equal(isPrivateIp('8.8.8.8'), false);
  // No key configured: no lookup at all.
  const saved = process.env.IPAPI_KEY;
  delete process.env.IPAPI_KEY;
  assert.equal(await lookupOrganisation('8.8.8.8'), null);
  if (saved) process.env.IPAPI_KEY = saved;
});

test('a company with no website keeps none, rather than the carrier\'s', () => {
  const org = organisationOf({ company: { name: 'Pax 8', type: 'business' }, asn: { org: 'Zayo Bandwidth', domain: 'zayo.com', type: 'isp' } });
  assert.deepEqual(org, { orgName: 'Pax 8', orgDomain: null, orgType: 'business' });
  // With no company record, the network's own name and website go together.
  assert.deepEqual(organisationOf({ asn: { org: 'Acme Corp', domain: 'acme.com', type: 'business' } }), { orgName: 'Acme Corp', orgDomain: 'acme.com', orgType: 'business' });
});

test('security gateways, internet providers and shared offices are not the visitor\'s company', () => {
  const type = (name) => organisationOf({ company: { name, domain: 'x.com', type: 'business' } }).orgType;
  for (const name of ['Zscaler Chennai', 'Netskope Inc.', 'Palo Alto Networks, Inc']) assert.equal(type(name), 'vpn', name);
  for (const name of ['Pamoja Fiber', 'TATASKYBB', 'AntarikshCommununicationsPvtLtd', 'CORPORACION VISUAL NUEVA ESPARTA (UNICABLE) C.A.', 'Customers', 'Enterprise allocation', 'WEWORK COMPANIES', '21 Pennsylvania Plaza Tenant LLC'])
    assert.equal(type(name), 'isp', name);
  assert.equal(organisationOf({ company: { name: 'SRIDEVI DIGITAL MEDIA', domain: 'sdvcomm.in', type: 'business' } }).orgType, 'isp');
  for (const name of ['Aviation RE LLC', 'Applicable Solutions Inc', 'Acme Fiberglass Co', 'Vail Systems Inc.']) assert.equal(type(name), 'business', name);
});
