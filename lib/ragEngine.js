'use strict';

const { getPolicyById } = require('../data/policies');

const STOP_WORDS = new Set([
  'the', 'is', 'at', 'which', 'on', 'and', 'a', 'an', 'my', 'to', 'of', 'in', 'for', 'it', 'that',
  'this', 'with', 'be', 'will', 'was', 'were', 'are', 'i', 'me', 'do', 'does', 'did', 'can', 'if',
  'so', 'or', 'as', 'from', 'but', 'about', 'into', 'your', 'our', 'has', 'have', 'had', 'what', 'how'
]);

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9₹]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOP_WORDS.has(w));
}

function stemLight(word) {
  return word.replace(/(ing|ed|es|s)$/, '');
}

/**
 * Hybrid retrieval engine combining keyword-list hits, term-overlap TF weighting,
 * and semantic synonym boosting over versioned policy wording clauses.
 */
const SYNONYM_GROUPS = [
  ['cover', 'covered', 'coverage', 'indemnify', 'payable', 'pay', 'reimburse', 'repair', 'entire', 'full'],
  ['deductible', 'excess', 'copay', 'share', 'pocket', '2000', '1000', '3000'],
  ['flood', 'flooded', 'water', 'waterlogged', 'rain', 'submerged', 'hydrostatic', 'ingress', 'engine', 'stall', 'stopped'],
  ['bumper', 'rear', 'collision', 'accident', 'hit', 'impact', 'crash', 'scrape'],
  ['photo', 'photos', 'picture', 'image', 'upload', 'document', 'documents', 'submit', 'checklist'],
  ['rental', 'courtesy', 'taxi', 'cab', 'replacement', 'garage', 'workshop'],
  ['status', 'open', 'existing', 'claim', 'appraisal', 'inspection', 'update', 'manager', 'previous', 'history']
];

function expandTokens(tokens) {
  const expanded = new Set(tokens);
  const stems = tokens.map(stemLight);
  for (const t of [...tokens, ...stems]) {
    for (const grp of SYNONYM_GROUPS) {
      if (grp.includes(t)) {
        for (const syn of grp) expanded.add(syn);
      }
    }
  }
  return expanded;
}

function retrievePolicyEvidence(policyId, query, topK = 3) {
  const policy = getPolicyById(policyId);
  if (!policy) {
    return { ok: false, error: 'POLICY_NOT_FOUND', results: [], ambiguityDetected: false };
  }

  const rawTokens = tokenize(query);
  const expanded = expandTokens(rawTokens);

  const scored = policy.clauses.map((clause) => {
    const clauseTextTokens = new Set(tokenize(`${clause.title} ${clause.section} ${clause.text}`));
    const kwSet = new Set(clause.keywords.map((k) => k.toLowerCase()));

    let score = 0;
    const matchedTerms = [];

    for (const t of rawTokens) {
      const st = stemLight(t);
      if (kwSet.has(t) || kwSet.has(st)) {
        score += 3.0;
        matchedTerms.push(t);
      } else if (clauseTextTokens.has(t) || clauseTextTokens.has(st)) {
        score += 1.6;
        matchedTerms.push(t);
      }
    }

    for (const syn of expanded) {
      if (!rawTokens.includes(syn) && (kwSet.has(syn) || clauseTextTokens.has(syn))) {
        score += 0.65;
      }
    }

    // Slight boost for HIGH ambiguity clauses when query touches flood/engine
    if (clause.ambiguityRisk === 'HIGH' && (expanded.has('water') || expanded.has('flood') || expanded.has('engine'))) {
      score += 1.5;
    }

    return {
      clauseId: clause.clauseId,
      policyId: policy.policyId,
      version: clause.version,
      section: clause.section,
      title: clause.title,
      text: clause.text,
      ambiguityRisk: clause.ambiguityRisk || 'LOW',
      score: Number(score.toFixed(2)),
      matchedTerms: Array.from(new Set(matchedTerms))
    };
  });

  const sorted = scored
    .filter((c) => c.score > 0.6)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  const ambiguityDetected = sorted.some((c) => c.ambiguityRisk === 'HIGH');
  const engineAddon = policy.structured.addons.find((a) => a.code === 'ENGINE_PROTECT');
  const waterQuery = /(flood|water|submerg|hydrostatic|engine\s+(stop|stall|fail|damage|dead))/i.test(query || '');

  return {
    ok: true,
    policyId: policy.policyId,
    policyVersion: policy.policyVersion,
    query,
    results: sorted,
    ambiguityDetected: ambiguityDetected || (waterQuery && !(engineAddon && engineAddon.active)),
    structuredSnapshot: {
      compulsoryDeductible: policy.structured.compulsoryDeductible,
      voluntaryDeductible: policy.structured.voluntaryDeductible,
      engineProtectActive: Boolean(engineAddon && engineAddon.active),
      zeroDepActive: Boolean(policy.structured.addons.find((a) => a.code === 'ZERO_DEP' && a.active)),
      rentalCoverActive: Boolean(policy.structured.addons.find((a) => a.code === 'RENTAL_COURTESY' && a.active)),
      requiredPhotos: policy.structured.requiredPhotos
    }
  };
}

module.exports = { retrievePolicyEvidence };
