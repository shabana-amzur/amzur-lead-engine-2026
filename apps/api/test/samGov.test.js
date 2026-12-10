// SAM.gov feed (user, 2026-12-10): which federal notices are opportunities.
const test = require('node:test');
const assert = require('node:assert/strict');
const { skipReason, toResult, agencyName } = require('../src/lib/samGov');

const future = new Date(Date.now() + 10 * 86400000).toISOString();
const notice = (over = {}) => ({
  noticeId: 'abc',
  title: 'Pharmacy Patient Workflow Tracking System',
  type: 'Solicitation',
  active: 'Yes',
  naicsCode: '541512',
  classificationCode: '7E20',
  typeOfSetAside: 'SBA',
  typeOfSetAsideDescription: 'Small Business Set Aside - Total',
  fullParentPathName: 'HEALTH AND HUMAN SERVICES, DEPARTMENT OF.INDIAN HEALTH SERVICE.ALBUQUERQUE AREA',
  placeOfPerformance: { city: { name: 'GALLUP' }, state: { code: 'NM' }, country: { code: 'USA' } },
  responseDeadLine: future,
  postedDate: '2026-12-09',
  uiLink: 'https://sam.gov/opp/abc/view',
  ...over,
});

test('SAM.gov: open IT solicitations Amzur can bid are kept (2026-12-10)', () => {
  assert.equal(skipReason(notice()), null);
  assert.equal(skipReason(notice({ type: 'Combined Synopsis/Solicitation', naicsCode: '541519', classificationCode: 'AJ11', typeOfSetAside: 'NONE' })), null);
  assert.equal(skipReason(notice({ naicsCode: '513210', classificationCode: 'DA10' })), null);
});

test('SAM.gov: RFIs, resale, defence, telecoms, closed set-asides and past deadlines are skipped', () => {
  assert.match(skipReason(notice({ type: 'Sources Sought' })), /not an open call/);
  assert.match(skipReason(notice({ type: 'Presolicitation' })), /not an open call/);
  assert.match(skipReason(notice({ title: 'Fire Eye Trellix Subscription Maintenance' })), /licence/);
  assert.match(skipReason(notice({ title: 'AutoDesk PDSU Navisworks Software Renewal' })), /licence/);
  assert.match(skipReason(notice({ fullParentPathName: 'DEPT OF DEFENSE.DEPT OF THE ARMY' })), /defence/);
  assert.match(skipReason(notice({ naicsCode: '517111', classificationCode: 'DG11' })), /telecoms/);
  assert.match(skipReason(notice({ classificationCode: 'DJ01' })), /security/);
  assert.match(skipReason(notice({ typeOfSetAside: 'SDVOSBC', typeOfSetAsideDescription: 'Service-Disabled Veteran-Owned Small Business Set-Aside' })), /set aside/);
  assert.match(skipReason(notice({ typeOfSetAside: '8A' })), /set aside/);
  assert.match(skipReason(notice({ naicsCode: '238220', classificationCode: 'J041', title: 'Chilled Water System Repairs' })), /not IT/);
  assert.match(skipReason(notice({ placeOfPerformance: { country: { code: 'SRB' } } })), /outside the USA/);
  assert.match(skipReason(notice({ responseDeadLine: '2026-01-01T00:00:00Z' })), /deadline/);
});

test('SAM.gov: buyer, location and facts for the lead', () => {
  assert.equal(agencyName('HEALTH AND HUMAN SERVICES, DEPARTMENT OF'), 'Department of Health and Human Services');
  const result = toResult(notice(), '<p>The Gallup Indian Medical Center needs a pharmacy workflow tracking system.</p>');
  assert.equal(result.buyer, 'Indian Health Service');
  assert.equal(result.location, 'Gallup, NM, USA');
  assert.equal(result.region, 'USA');
  assert.equal(result.provider, 'sam-gov');
  assert.match(result.requirement.summary, /pharmacy workflow tracking system/);
  assert.ok(result.requirement.facts.some((f) => f.label === 'Set-aside' && /Small Business/.test(f.value)));
});

test('SAM.gov: the service is named by the notice, else Application Development (not Cloud)', () => {
  assert.equal(toResult(notice(), 'Refer to the solicitation for details.').lob, 'Application Development');
  assert.equal(toResult(notice({ title: 'Cloud migration and managed services for the agency portal' }), null).lob, 'Cloud');
  assert.equal(toResult(notice({ title: 'NetSuite ERP implementation' }), null).lob, 'ERP');
});
