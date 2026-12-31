/**
 * Who sold a converted lead, and when.
 *
 * Marking a lead "Sales Done" hands it to the admin, so the sale belongs to the agent who held it just before,
 * on the day of that hand-over.
 *
 * shortcut: the sale is worked out from the assignment history, so a lead sold twice counts once; store the seller on the lead if that matters
 *
 * @param {{id, assignee_id, assigned_by, assigned_at}[]} assignments every assignment of one lead
 * @param {Set<number>} agentIds all sales reps and retention agents
 * @param {Date} updatedAt when the lead was last changed
 * @returns {{agentId: number, date: Date} | null}
 */
const findSale = (assignments, agentIds, updatedAt) => {
  const rows = [...assignments].sort((a, b) => a.id - b.id);

  const handOvers = rows
    .map((row, i) => ({ agentId: rows[i - 1]?.assignee_id, by: row.assigned_by, to: row.assignee_id, date: row.assigned_at }))
    .filter((h) => agentIds.has(h.agentId) && !agentIds.has(h.to));

  // An agent can only give a lead away by finishing it, so that one is certain. Otherwise a manager or admin did it for them.
  const sale = handOvers.findLast((h) => h.by === h.agentId) || handOvers.at(-1);
  if (sale) return { agentId: sale.agentId, date: sale.date };

  // Bulk status changes used to leave the lead with the agent, without recording a date.
  const owner = rows.at(-1)?.assignee_id;
  return agentIds.has(owner) ? { agentId: owner, date: updatedAt } : null;
};

module.exports = { findSale };
