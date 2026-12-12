// Requires an independent Verifier's recorded pass on the exact head commit before an
// automatic release (MOA SA-13). Same rule as rule 5 of MOA's tools/system-auto-merge.mjs.
//
//   node base/scripts/attestation_check.mjs <policy file on main> <head sha> <pull request author id>
//
// Environment: REPO (owner/name) and GH_TOKEN (needs statuses: read). Run from main's
// checkout: the policy is main's, never the pull request's.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const ATTESTATION_CONTEXT = 'moa/registered-verification';
export const ATTESTATION_FORMAT = /^workforce task [a-z0-9][a-z0-9-]{0,80}; evidence sha256 [0-9a-f]{64}$/;

// Reasons the statuses on the head commit do not amount to a valid attestation (empty = valid).
export function judgeAttestation({ statuses, policy, head, authorId }) {
  const mine = statuses.filter(status => status.context === ATTESTATION_CONTEXT).sort((a, b) => b.id - a.id);
  const attestors = policy.attestors;
  if (!Array.isArray(attestors) || !attestors.length || !attestors.every(id => Number.isInteger(id) && id > 0)) return ['the policy attestors must be a non-empty list of numeric user ids'];
  if (!mine.length) return [`no registered Verifier pass on ${head}`];
  const reasons = [];
  const foreign = mine.find(status => !attestors.includes(status.creator?.id));
  if (foreign) reasons.push(`a ${ATTESTATION_CONTEXT} status was set by ${foreign.creator?.login ?? 'an unknown user'} (id ${foreign.creator?.id}), who is not an attestor`);
  const latest = mine[0];
  if (latest.state !== 'success') reasons.push(`the latest ${ATTESTATION_CONTEXT} status is ${latest.state}, not success`);
  if (latest.creator?.id === authorId) reasons.push('the Verifier is the pull request author');
  if ((policy.authors || []).includes(latest.creator?.login)) reasons.push(`the Verifier ${latest.creator.login} is an automation author`);
  if (typeof latest.description !== 'string' || !ATTESTATION_FORMAT.test(latest.description)) reasons.push(`the ${ATTESTATION_CONTEXT} description is not in the attestation format`);
  return reasons;
}

async function allStatuses(repo, head, token) {
  const statuses = [];
  for (let page = 1; ; page++) {
    const response = await fetch(`https://api.github.com/repos/${repo}/commits/${head}/statuses?per_page=100&page=${page}`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' } });
    if (!response.ok) throw new Error(`reading statuses failed: HTTP ${response.status}`);
    const batch = await response.json();
    statuses.push(...batch);
    if (batch.length < 100) return statuses;
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [policyFile, head, authorId] = process.argv.slice(2);
  if (!/^[0-9a-f]{40}$/.test(head || '') || !/^\d+$/.test(authorId || '') || !process.env.REPO || !process.env.GH_TOKEN) {
    console.error('Usage: REPO=owner/name GH_TOKEN=... node attestation_check.mjs <policy file> <head sha> <pull request author id>');
    process.exit(2);
  }
  const reasons = judgeAttestation({ statuses: await allStatuses(process.env.REPO, head, process.env.GH_TOKEN), policy: JSON.parse(readFileSync(policyFile, 'utf8')), head, authorId: Number(authorId) });
  for (const reason of reasons) console.log('REFUSED: ' + reason);
  if (reasons.length) process.exit(1);
  console.log(`Registered Verifier pass found on ${head}`);
}
