import { esc } from './experience.js';

function fmtTime(iso) {
  if (!iso) return '—';
  try { return new Date(iso).toLocaleString(); } catch { return iso; }
}

export function renderSpecialistView(ctx) {
  const { snapshot, selectedHandoffId } = ctx;
  const handoffs = snapshot.allHandoffs || [];
  const calls = (snapshot.allCalls || []).filter((c) => c.status !== 'ENDED');
  const active = handoffs.find((h) => h.handoffId === selectedHandoffId) || snapshot.activeHandoff || handoffs[0] || null;

  return `
    <div style="margin-bottom:14px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px">
      <div>
        <h1 style="margin:0;font-size:19px">Human Claims Specialist Console</h1>
        <div style="font-size:12.5px;color:var(--ink-muted)">
          Warm handoff queue showing verified identity, consent status, cited clauses, and structured summary — so customers never repeat their story.
        </div>
      </div>
      <button class="btn btn-sm" data-action="go-tab" data-tab="experience">← Back to Voice Claims (D1)</button>
    </div>

    ${calls.length > 0 ? `
      <section class="card" style="margin-bottom:14px">
        <div class="card-header">
          <h2 class="card-title">📞 Live In-App Calls &amp; Scheduled Callbacks</h2>
          <span class="badge badge-emerald">${calls.length} active</span>
        </div>
        <div class="card-body">
          ${calls.map((c) => `
            <div class="call-queue-card ${c.status === 'RINGING' ? 'ringing' : ''}">
              <div>
                <div style="display:flex;align-items:center;gap:7px;margin-bottom:3px">
                  <span class="mono" style="font-weight:800">${esc(c.callId)}</span>
                  <span class="badge ${c.status === 'CONNECTED' ? 'badge-emerald' : c.status === 'RINGING' ? 'badge-amber' : 'badge-blue'}">${esc(c.status)}</span>
                  <span class="badge badge-slate">${esc(c.channel)}</span>
                </div>
                <div style="font-size:12.5px">
                  <strong>${esc(c.memberName)}</strong> · Policy <code class="mono">${esc(c.policyId)}</code> · Reason: ${esc(c.reason)}
                </div>
                <div style="font-size:11.5px;color:var(--ink-muted)">
                  ${c.callbackSlot ? `Slot: ${esc(c.callbackSlot)} · Phone: ${esc(c.callbackPhone)} · ` : ''}
                  PIN: <code class="mono">${esc(c.verifyPin)}</code> · Linked Handoff: <code class="mono">${esc(c.handoffId || '—')}</code>
                </div>
              </div>
              <div style="display:flex;gap:7px">
                ${c.status === 'RINGING' || c.status === 'CALLBACK_SCHEDULED' || c.status === 'PIN_ISSUED' ? `
                  <button class="btn btn-sm btn-emerald" data-action="answer-call" data-call-id="${esc(c.callId)}">
                    📞 ${c.status === 'RINGING' ? 'Answer Call' : 'Connect Now'}
                  </button>
                ` : ''}
                <button class="btn btn-sm btn-danger" data-action="end-call" data-call-id="${esc(c.callId)}">End</button>
              </div>
            </div>
          `).join('')}
        </div>
      </section>
    ` : ''}

    ${handoffs.length === 0 ? `
      <div class="card">
        <div class="empty-state">
          <div style="font-size:28px;margin-bottom:8px">🎧</div>
          <div style="font-weight:700;color:var(--ink);margin-bottom:4px">No Active Specialist Transfers Yet</div>
          <div style="font-size:12.5px;margin-bottom:14px">
            Trigger a transfer from <strong>02.D1 Voice Claims</strong> by running <strong>Scenario C (Specialist Request)</strong>, asking for a human, or escalating Scenario B's water-ingress ambiguity.
          </div>
          <button class="btn btn-primary" data-action="select-scenario-and-go" data-scenario-id="scenario-c">Launch Scenario C (Specialist Request)</button>
        </div>
      </div>
    ` : `
      <div class="spec-grid">
        <!-- Queue -->
        <section class="card">
          <div class="card-header">
            <h2 class="card-title">Transfer Queue</h2>
            <span class="badge badge-slate">${handoffs.length} total</span>
          </div>
          <div>
            ${handoffs.map((h) => `
              <div class="queue-item ${active && active.handoffId === h.handoffId ? 'active' : ''}" data-action="select-handoff" data-handoff-id="${esc(h.handoffId)}">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
                  <span class="mono" style="font-weight:700;font-size:12.5px">${esc(h.handoffId)}</span>
                  <span class="badge ${h.status === 'CONNECTED' ? 'badge-emerald' : 'badge-rose'}">
                    ${h.status === 'CONNECTED' ? 'Connected' : 'Pending'}
                  </span>
                </div>
                <div style="font-weight:600;font-size:12.5px">${esc(h.customer?.policyId || '—')} · ${esc(h.reasonCode)}</div>
                <div style="font-size:11.5px;color:var(--ink-muted)">${fmtTime(h.createdAt)}</div>
              </div>
            `).join('')}
          </div>
        </section>

        <!-- Selected Dossier -->
        ${active ? `
          <div style="display:flex;flex-direction:column;gap:14px">
            <section class="card">
              <div class="card-header">
                <h2 class="card-title">Handoff Dossier · <span class="mono">${esc(active.handoffId)}</span></h2>
                <div style="display:flex;gap:8px;align-items:center">
                  <span class="badge ${active.status === 'CONNECTED' ? 'badge-emerald' : 'badge-rose'}">
                    ${active.status === 'CONNECTED' ? 'CONNECTED TO SPECIALIST' : 'TRANSFER PENDING (NOT JOINED)'}
                  </span>
                  ${active.status !== 'CONNECTED' ? `
                    <button class="btn btn-sm btn-emerald" data-action="accept-handoff" data-handoff-id="${esc(active.handoffId)}">
                      ✓ Accept Transfer &amp; Join Call
                    </button>
                  ` : ''}
                </div>
              </div>
              <div class="card-body">
                <div class="warm-script">
                  <div class="warm-script-title">Recommended Warm Greeting (Zero Repetition)</div>
                  <div style="font-size:13.5px;color:var(--ink)">"${esc(active.warmGreeting)}"</div>
                </div>

                <div class="evidence-grid" style="margin-bottom:0">
                  <div>
                    <h3 style="margin:0 0 8px;font-size:13px">Customer &amp; Compliance Context</h3>
                    <div class="kv-grid">
                      <div class="kv-label">Customer</div>
                      <div class="kv-val">${esc(active.customer?.name || '—')}</div>
                      <div class="kv-label">Policy</div>
                      <div class="kv-val mono">${esc(active.customer?.policyId || '—')} (${esc(active.customer?.policyVersion || '')})</div>
                      <div class="kv-label">Identity (OTP)</div>
                      <div class="kv-val"><span class="badge ${active.identityVerified ? 'badge-emerald' : 'badge-amber'}">${active.identityVerified ? 'Verified' : 'Unverified — Verify First'}</span></div>
                      <div class="kv-label">Consent</div>
                      <div class="kv-val"><span class="badge ${active.consentStatus === 'GRANTED' ? 'badge-emerald' : 'badge-amber'}">${esc(active.consentStatus)}</span></div>
                      <div class="kv-label">Active Claim</div>
                      <div class="kv-val mono">${esc(active.activeClaimId || 'None yet')}</div>
                      <div class="kv-label">Transfer Reason</div>
                      <div class="kv-val">${esc(active.reasonCode)}</div>
                      <div class="kv-label">Assigned To</div>
                      <div class="kv-val">${esc(active.assignedAgent)}</div>
                    </div>
                  </div>

                  <div>
                    <h3 style="margin:0 0 8px;font-size:13px">Pending Actions &amp; Cited Clauses</h3>
                    <ul style="margin:0 0 10px;padding-left:18px;font-size:12.5px">
                      ${(active.pendingActions || []).map((a) => `<li>${esc(a)}</li>`).join('') || '<li>Review customer request</li>'}
                    </ul>
                    <div style="font-size:12px;font-weight:700;margin-bottom:5px">Policy Clauses Cited by AI:</div>
                    ${(active.citedClauses && active.citedClauses.length) ? active.citedClauses.map((c) => `
                      <div style="padding:5px 8px;margin-bottom:4px;border:1px solid var(--border);border-radius:6px;background:var(--surface-alt);font-size:11.5px">
                        <strong class="mono">${esc(c.clauseId)}</strong> · ${esc(c.title)}
                        <span class="badge ${c.ambiguityRisk === 'HIGH' ? 'badge-amber' : 'badge-indigo'}" style="margin-left:4px">${esc(c.ambiguityRisk)}</span>
                      </div>
                    `).join('') : '<div style="font-size:12px;color:var(--ink-muted)">No policy clauses retrieved before handoff.</div>'}
                  </div>
                </div>
              </div>
            </section>

            <section class="card">
              <div class="card-header">
                <h2 class="card-title">Captured Transcript Snapshot</h2>
                <span class="badge badge-slate">${(active.transcriptSnapshot || []).length} turn(s)</span>
              </div>
              <div class="card-body" style="display:flex;flex-direction:column;gap:8px;max-height:340px;overflow-y:auto">
                ${(active.transcriptSnapshot || []).map((m) => `
                  <div style="padding:8px 10px;border-radius:8px;background:${m.role === 'user' ? '#eff6ff' : 'var(--surface-alt)'};border:1px solid var(--border);font-size:12.5px">
                    <div style="font-weight:700;font-size:11px;color:var(--ink-muted);margin-bottom:2px">${m.role === 'user' ? 'CUSTOMER' : 'AI ASSISTANT'}</div>
                    <div>${esc(m.text)}</div>
                  </div>
                `).join('')}
              </div>
            </section>
          </div>
        ` : ''}
      </div>
    `}
  `;
}
