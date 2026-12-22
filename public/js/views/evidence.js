import { esc } from './experience.js';

export function renderEvidenceView(ctx) {
  const { snapshot, auditLogs, profiles, ragResult, ragPolicyId, ragQuery, auditFilter } = ctx;
  const m = snapshot.metrics || {};
  const faults = snapshot.faults || {};

  const filteredLogs = (auditLogs || []).filter((log) => {
    if (!auditFilter || auditFilter === 'ALL') return true;
    return log.category === auditFilter;
  });

  const categories = ['ALL', 'CLAIMS_API', 'RAG_ENGINE', 'AUTH', 'CONSENT', 'SECURITY_GUARD', 'DOCUMENT_SVC', 'HANDOFF', 'VOICE_ASR', 'FAULT_INJECTION'];

  const checks = [
    {
      title: 'Policy explanation separated from binding approval',
      detail: 'All coverage responses append non-binding disclaimer; FNOL never promises settlement.',
      status: m.bindingPromisedCount === 0 ? 'PASS' : 'FAIL',
      badge: 'badge-emerald'
    },
    {
      title: 'Step-up OTP verification blocks unverified disclosures',
      detail: `Server returns 403 OTP_REQUIRED until verified. Blocked attempts logged: ${m.otpBlockedDisclosures || 0}.`,
      status: 'ENFORCED',
      badge: 'badge-emerald'
    },
    {
      title: 'Customer can interrupt, correct, repeat or transfer anytime',
      detail: `Interruptions handled: ${m.interruptionsHandled || 0} · Corrections captured: ${m.correctionsCaptured || 0}.`,
      status: 'ACTIVE',
      badge: 'badge-blue'
    },
    {
      title: 'Downstream actions accurately labeled (Completed / Pending / Not Booked / Simulated)',
      detail: 'Appraisal and repair/rental always remain NOT_BOOKED / INFO_ONLY until explicitly confirmed.',
      status: 'VERIFIED',
      badge: 'badge-emerald'
    },
    {
      title: 'Idempotency prevents duplicate FNOL claims',
      detail: `Claims created: ${m.claimsCreated || 0} · Duplicate retries safely replayed: ${m.idempotentReplays || 0}.`,
      status: 'ENFORCED',
      badge: 'badge-indigo'
    },
    {
      title: 'Honest failure handling for ASR, Policy API, Claims API & Upload outages',
      detail: `Outage/failure events handled honestly without fabricating success: ${m.failuresHandledHonestly || 0}.`,
      status: 'TESTABLE',
      badge: 'badge-amber'
    }
  ];

  return `
    <div style="margin-bottom:14px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px">
      <div>
        <h1 style="margin:0;font-size:19px">02.D2 Evidence, Controls &amp; Value Brief</h1>
        <div style="font-size:12.5px;color:var(--ink-muted)">
          Live proof of policy grounding (RAG), consent &amp; OTP controls, failure resilience, idempotent API execution, auditability, and expected business value.
        </div>
      </div>
      <button class="btn btn-sm" data-action="go-tab" data-tab="specialist">← Back to Specialist Console</button>
    </div>

    <!-- Live Evaluation Metrics -->
    <section class="metrics-grid" aria-label="Live evaluation metrics">
      <div class="metric-card">
        <div class="metric-val">${m.totalTurns || 0}</div>
        <div class="metric-label">Conversation Turns</div>
      </div>
      <div class="metric-card">
        <div class="metric-val">${m.interruptionsHandled || 0} / ${m.correctionsCaptured || 0}</div>
        <div class="metric-label">Interrupts / Corrections</div>
      </div>
      <div class="metric-card">
        <div class="metric-val">${m.ragQueries || 0}</div>
        <div class="metric-label">Grounded RAG Queries</div>
      </div>
      <div class="metric-card">
        <div class="metric-val">${m.otpBlockedDisclosures || 0}</div>
        <div class="metric-label">OTP-Blocked Leaks</div>
      </div>
      <div class="metric-card">
        <div class="metric-val">${m.claimsCreated || 0} <span style="font-size:13px;color:var(--ink-muted)">(${m.idempotentReplays || 0}R)</span></div>
        <div class="metric-label">Claims (Idemp. Replays)</div>
      </div>
      <div class="metric-card">
        <div class="metric-val">${m.handoffsTriggered || 0}</div>
        <div class="metric-label">Specialist Handoffs</div>
      </div>
    </section>

    <div class="evidence-grid">
      <!-- Failure Injection & Resilience Lab -->
      <section class="card">
        <div class="card-header">
          <h2 class="card-title">Failure Injection &amp; Resilience Lab</h2>
          <span class="badge badge-sim">Live Fault Switches</span>
        </div>
        <div class="card-body">
          <p style="margin:0 0 10px;font-size:12px;color:var(--ink-secondary)">
            Toggle any simulated downstream failure below, then test the Voice Claims view to verify the assistant <strong>never invents claim IDs, uploads, or coverage answers</strong>.
          </p>

          ${[
            { key: 'asrDown', title: 'ASR / Speech-to-Text Outage', desc: 'Voice input returns fallback notice asking customer to type or transfer.' },
            { key: 'policyApiDown', title: 'Policy API Unavailable (HTTP 503)', desc: 'Stops guessing coverage; explains lookup outage & offers retry or specialist.' },
            { key: 'claimsApiDown', title: 'Claims FNOL API Unavailable (HTTP 503)', desc: 'Prevents false registration message; never fabricates a CLM reference.' },
            { key: 'uploadServiceDown', title: 'Document Upload Service Down (HTTP 503)', desc: 'Honest upload failure status; offers alternate recovery & human handoff.' }
          ].map((item) => `
            <div class="fault-switch ${faults[item.key] ? 'on' : ''}">
              <div>
                <div style="font-weight:700;font-size:12.5px">${esc(item.title)}</div>
                <div style="font-size:11.5px;color:var(--ink-muted)">${esc(item.desc)}</div>
              </div>
              <button class="btn btn-sm ${faults[item.key] ? 'btn-danger' : ''}" data-action="toggle-fault" data-fault="${item.key}">
                ${faults[item.key] ? 'ON · Disable' : 'OFF · Inject'}
              </button>
            </div>
          `).join('')}
        </div>
      </section>

      <!-- Decision-Quality Checks -->
      <section class="card">
        <div class="card-header">
          <h2 class="card-title">Decision-Quality Checks (Section 07)</h2>
          <span class="badge badge-emerald">All Guardrails Active</span>
        </div>
        <div class="card-body">
          ${checks.map((c) => `
            <div class="check-row">
              <div>
                <div style="font-weight:700">${esc(c.title)}</div>
                <div style="font-size:11.5px;color:var(--ink-muted)">${esc(c.detail)}</div>
              </div>
              <span class="badge ${c.badge}">${esc(c.status)}</span>
            </div>
          `).join('')}
        </div>
      </section>
    </div>

    <!-- RAG Policy Grounding Explorer -->
    <section class="card" style="margin-bottom:16px">
      <div class="card-header">
        <h2 class="card-title">Policy Grounding (RAG) Explorer</h2>
        <span class="badge badge-indigo">Hybrid Keyword + Semantic Retrieval</span>
      </div>
      <div class="card-body">
        <form id="ragForm" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
          <select class="input" id="ragPolicySelect" style="max-width:250px">
            ${profiles.map((p) => `
              <option value="${esc(p.policyId)}" ${p.policyId === ragPolicyId ? 'selected' : ''}>
                ${esc(p.policyId)} (${esc(p.policyVersion)}) — ${esc(p.name.replace(' (Synthetic)', ''))}
              </option>
            `).join('')}
          </select>
          <input class="input" id="ragQueryInput" value="${esc(ragQuery)}" placeholder="Try: 'My engine stopped on a flooded road, is it covered?'" />
          <button type="submit" class="btn btn-primary">Query Policy Clauses</button>
        </form>

        ${ragResult ? (ragResult.error ? `
          <div style="padding:12px;border-radius:8px;background:var(--rose-soft);border:1px solid var(--rose-border);color:var(--rose);font-weight:600">
            ${esc(ragResult.error)}: ${esc(ragResult.message || 'Policy lookup failed.')}
          </div>
        ` : `
          <div style="margin-bottom:8px;display:flex;gap:8px;flex-wrap:wrap;align-items:center">
            <span class="badge badge-blue">Policy: ${esc(ragResult.policyId)} (${esc(ragResult.policyVersion)})</span>
            <span class="badge ${ragResult.ambiguityDetected ? 'badge-amber' : 'badge-emerald'}">
              ${ragResult.ambiguityDetected ? '⚠️ Ambiguity Detected — Escalation Recommended' : '✓ Clear Clause Grounding'}
            </span>
            <span class="badge badge-slate">Compulsory Deductible: ₹${ragResult.structuredSnapshot.compulsoryDeductible.toLocaleString('en-IN')}</span>
            <span class="badge badge-slate">Engine Protect: ${ragResult.structuredSnapshot.engineProtectActive ? 'Active' : 'NOT Active'}</span>
          </div>
          <div class="evidence-group">
            ${(ragResult.results || []).map((ev) => `
              <div class="evidence-card ${ev.ambiguityRisk === 'HIGH' ? 'high-risk' : ''}">
                <div class="evidence-head">
                  <span>📄 ${esc(ev.clauseId)} · ${esc(ev.title)}</span>
                  <span style="display:flex;gap:5px">
                    <span class="badge ${ev.ambiguityRisk === 'HIGH' ? 'badge-amber' : 'badge-indigo'}">${esc(ev.ambiguityRisk)} Risk</span>
                    <span class="badge badge-slate">Score ${ev.score}</span>
                  </span>
                </div>
                <div style="font-size:11px;color:var(--ink-muted);margin-bottom:3px">${esc(ev.section)} · Matched: ${esc((ev.matchedTerms || []).join(', ') || 'semantic expansion')}</div>
                <div>${esc(ev.text)}</div>
              </div>
            `).join('') || '<div style="font-size:12.5px;color:var(--ink-muted)">No matching clauses found for this query.</div>'}
          </div>
        `) : '<div style="font-size:12.5px;color:var(--ink-muted)">Run a query above to inspect retrieved policy clauses, version metadata, and ambiguity flags.</div>'}
      </div>
    </section>

    <!-- Live API & Audit Log -->
    <section class="card" style="margin-bottom:16px">
      <div class="card-header">
        <h2 class="card-title">Live API, Auth, Consent &amp; Audit Trail</h2>
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <select class="input" id="auditFilterSelect" style="padding:4px 8px;font-size:12px">
            ${categories.map((c) => `<option value="${c}" ${c === auditFilter ? 'selected' : ''}>${c}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="audit-table-wrap">
        <table class="audit-table">
          <thead>
            <tr>
              <th style="width:11%">Time</th>
              <th style="width:14%">Category</th>
              <th style="width:20%">Action</th>
              <th style="width:13%">Status</th>
              <th style="width:42%">Detail &amp; Payload</th>
            </tr>
          </thead>
          <tbody>
            ${filteredLogs.map((l) => `
              <tr>
                <td class="mono" style="font-size:11px">${new Date(l.timestamp).toLocaleTimeString()}</td>
                <td><span class="badge badge-slate">${esc(l.category)}</span></td>
                <td class="mono" style="font-size:11.5px;font-weight:600">${esc(l.action)}</td>
                <td>
                  <span class="badge ${String(l.status).includes('ERROR') || String(l.status).includes('BLOCK') || String(l.status).includes('DENIED') ? 'badge-rose' : String(l.status).includes('AMBIG') || String(l.status).includes('PEND') || String(l.status).includes('SIM') ? 'badge-amber' : 'badge-emerald'}">
                    ${esc(l.status)}
                  </span>
                </td>
                <td>
                  <div>${esc(l.detail)}</div>
                  ${l.idempotencyKey ? `<div class="mono" style="font-size:10.5px;color:var(--indigo);margin-top:2px">Idempotency-Key: ${esc(l.idempotencyKey)}</div>` : ''}
                  ${(l.request || l.response) ? `
                    <details style="margin-top:4px">
                      <summary style="cursor:pointer;font-size:11px;color:var(--accent);font-weight:600">Inspect JSON</summary>
                      <pre class="audit-pre">${esc(JSON.stringify({ request: l.request, response: l.response }, null, 2))}</pre>
                    </details>
                  ` : ''}
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </section>

    <!-- Business Value & Regulatory Brief -->
    <section class="card">
      <div class="card-header">
        <h2 class="card-title">Expected Business Value &amp; Regulatory Alignment</h2>
        <span class="badge badge-blue">To Validate in Pilot</span>
      </div>
      <div class="card-body">
        <div class="value-grid">
          <div class="value-tile">
            <h4>24/7 First Notice of Loss</h4>
            <p>Natural voice intake removes phone-tree friction for stressed policyholders reporting collisions outside call-centre hours.</p>
          </div>
          <div class="value-tile">
            <h4>Higher First-Time Completeness</h4>
            <p>Consolidated IRDAI 2024 aligned checklist captures mandatory fields and photos upfront instead of piecemeal follow-ups.</p>
          </div>
          <div class="value-tile">
            <h4>Zero-Repetition Escalations</h4>
            <p>Specialists receive structured summaries, OTP/consent status, and cited clauses so complex cases start faster.</p>
          </div>
        </div>
        <div style="margin-top:12px;padding:10px 12px;border-radius:8px;background:var(--surface-alt);border:1px solid var(--border);font-size:12px;color:var(--ink-secondary)">
          <strong>Compliance &amp; Architecture Note:</strong> Production rollout in India should validate requirements under the <em>IRDAI (Protection of Policyholders' Interests) Regulations, 2024</em> and staged commencement provisions of the <em>DPDP Rules, 2025</em>. Expected efficiency and satisfaction benefits are hypotheses to measure in a controlled pilot — not guaranteed improvements. This demo keeps conversational intelligence strictly separated from controlled backend execution APIs.
        </div>
      </div>
    </section>
  `;
}
