// Leads the team marked "Not relevant" on the dashboard (workflow status
// not_relevant, with a reason). The deploy cleanup scripts keep them, so they
// stay in the "Not relevant" list and its reasons stay in the search
// performance counts instead of being deleted (user, 2026-12-05). They are
// already left out of every other list.
function markedNotRelevant(lead) {
  return lead?.signals?.workflow?.status === 'not_relevant';
}

module.exports = { markedNotRelevant };
