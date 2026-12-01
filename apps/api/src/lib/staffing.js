// IT Staffing leads: companies hiring IT people on contract (they need
// contractors, which Amzur's IT Staffing supplies). Judged on the job title,
// so "government contractor" or "permanent contract" in the job text doesn't
// count. CommonJS so scripts and tests can use it.

const CONTRACT_ROLE_TITLE =
  /\b(contract|contractor|contract[- ]to[- ]hire|c2h|fixed[- ]term|temporary|temp|freelance|consultant \(contract\))\b/i;
// Not a contract IT role even though the title says "contract".
const NOT_CONTRACT_ROLE =
  /\b(contract (manager|management|administrator|specialist|analyst|negotiator|attorney|lawyer|counsel)|contracts? (officer|lead)|government contractor|permanent contract|student worker|intern(ship)?)\b/i;

/** True when a job title is an IT role offered on contract / contract-to-hire. */
function isContractRole(title) {
  const value = String(title || '');
  return CONTRACT_ROLE_TITLE.test(value) && !NOT_CONTRACT_ROLE.test(value);
}

module.exports = { isContractRole, CONTRACT_ROLE_TITLE };
