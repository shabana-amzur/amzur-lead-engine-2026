// Legacy systems a company runs, named in its job ads, posts or Apollo profile,
// each with the Amzur pitch (user, 2026-12-16: tech stack "by knowing this we
// can pitch them legacy modernization"). Used by lib/companyStack.js and
// lib/jobBoard.js (every posting on the company's board).
// CommonJS so scripts and tests can use it.

// Legacy systems, each with the Amzur pitch. Old ERPs and accounting tools are a
// move to NetSuite (Amzur's only ERP, 2026-12-14), the rest Legacy Modernization.
const MODERNIZE = 'Legacy Modernization';
const NETSUITE = 'Move to NetSuite';
const LEGACY = [
  ['Mainframe', /\bmainframes?\b|\bz\/os\b|\bcics\b/i, MODERNIZE],
  ['COBOL', /\bcobol\b/i, MODERNIZE],
  ['AS/400 (IBM i)', /\bas ?\/ ?400\b|\bas400\b|\biseries\b|\bibm i\b|\brpg ?(iv|le|400)\b/i, MODERNIZE],
  ['Visual Basic 6', /\bvb ?6\b|\bvisual basic 6\b/i, MODERNIZE],
  ['Classic ASP', /\bclassic asp\b/i, MODERNIZE],
  ['ASP.NET Web Forms', /\b(asp\.net )?web ?forms\b/i, MODERNIZE],
  ['.NET Framework', /\.net framework\b/i, MODERNIZE],
  ['Oracle Forms', /\boracle (forms|reports)\b/i, MODERNIZE],
  ['PowerBuilder', /\bpower ?builder\b/i, MODERNIZE],
  ['Delphi', /\b(borland|embarcadero) delphi\b|\bdelphi (developer|programming|application|code)\b/i, MODERNIZE],
  ['FoxPro', /\b(visual )?fox ?pro\b/i, MODERNIZE],
  ['Microsoft Access', /\b(ms|microsoft) access\b|\baccess databases?\b/i, MODERNIZE],
  ['Lotus Notes', /\blotus (notes|domino)\b|\bhcl domino\b/i, MODERNIZE],
  ['ColdFusion', /\bcold ?fusion\b/i, MODERNIZE],
  ['Silverlight', /\bsilverlight\b/i, MODERNIZE],
  ['Excel VBA / macros', /\bvba\b|\bexcel macros?\b/i, MODERNIZE],
  ['WebSphere / WebLogic', /\bweb ?sphere\b|\bweb ?logic\b/i, MODERNIZE],
  ['Struts / JSP', /\bstruts\b|\bjsp\b/i, MODERNIZE],
  ['AngularJS', /\bangular ?js\b|\bangular\.js\b|\bangular 1(\.x)?\b/i, MODERNIZE],
  ['Desktop / client-server apps', /\bwin ?forms\b|\bwindows forms\b|\bclient[- ]server\b/i, MODERNIZE],
  ['Old SharePoint', /\bsharepoint (2007|2010|2013)\b/i, MODERNIZE],
  ['Old Windows / SQL Server', /\bwindows server (2003|2008|2012)\b|\bsql server (2005|2008|2012)\b/i, MODERNIZE],
  ['QuickBooks', /\bquick ?books\b/i, NETSUITE],
  ['Dynamics GP', /\bdynamics gp\b|\bgreat plains\b/i, NETSUITE],
  ['Dynamics NAV', /\bdynamics nav\b|\bnavision\b/i, NETSUITE],
  ['Dynamics AX', /\bdynamics ax\b|\baxapta\b/i, NETSUITE],
  ['Sage 50 / 100 / 300', /\bsage (50|100|300|500|x3|mas)\b|\bmas ?(90|200|500)\b|\bpeachtree\b/i, NETSUITE],
  ['JD Edwards', /\bj\.? ?d\.? edwards\b|\bjde\b/i, NETSUITE],
  ['Oracle E-Business Suite', /\boracle (ebs|e-business suite)\b/i, NETSUITE],
  ['PeopleSoft', /\bpeoplesoft\b/i, NETSUITE],
  ['Epicor', /\bepicor\b/i, NETSUITE],
  ['Infor', /\binfor (syteline|m3|ln|cloudsuite|xa|visual)\b|\bsyteline\b/i, NETSUITE],
  ['JDA', /\bjda\b/i, NETSUITE],
];

/** The legacy systems a text names, in list order. */
function legacyIn(text) {
  const value = String(text || '');
  return LEGACY.filter(([, pattern]) => pattern.test(value)).map(([name]) => name);
}
const pitchOf = (name) => (LEGACY.find(([legacy]) => legacy === name) || [])[2] || MODERNIZE;


module.exports = { LEGACY, legacyIn, pitchOf, MODERNIZE, NETSUITE };
