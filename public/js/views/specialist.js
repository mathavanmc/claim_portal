import { esc } from './experience.js';

function fmtTimeShort(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return iso;
  }
}

function initials(name) {
  const clean = String(name || 'M').replace(/\s*\(.*?\)\s*/g, '').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return clean.slice(0, 2).toUpperCase() || 'CU';
}

function humanizeReason(code) {
  const map = {
    EXPLICIT_CUSTOMER_REQUEST: 'Customer requested live specialist',
    AMBIGUOUS_COVERAGE: 'Ambiguous coverage / water risk',
    DIGITAL_STEP_FAILED: 'Photo upload / digital failure',
    IN_APP_VOICE_CALL: 'In-app live voice call',
    CALLBACK_REQUESTED: 'Scheduled callback requested',
    TOLL_FREE_ASSIST_PIN: 'Toll-free dial PIN issued'
  };
  return map[code] || String(code || 'Support request').replace(/_/g, ' ').toLowerCase();
}

function humanizeVal(v, fallback = '—') {
  if (v === null || v === undefined || v === '') return fallback;
  return String(v).replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, (m) => m.toUpperCase());
}

export function renderSpecialistView(ctx) {
  const {
    snapshot,
    selectedHandoffId,
    specSubTab = 'overview',
    specQueueFilter = 'ALL',
    specNotes = {}
  } = ctx;

  const allHandoffs = snapshot.allHandoffs || [];
  const calls = (snapshot.allCalls || []).filter((c) => c.status !== 'ENDED');

  const handoffs = allHandoffs.filter((h) => {
    if (specQueueFilter === 'PENDING') return h.status !== 'CONNECTED';
    if (specQueueFilter === 'CONNECTED') return h.status === 'CONNECTED';
    return true;
  });

  const active =
    handoffs.find((h) => h.handoffId === selectedHandoffId) ||
    allHandoffs.find((h) => h.handoffId === selectedHandoffId) ||
    handoffs[0] ||
    allHandoffs[0] ||
    null;

  const pendingCount = allHandoffs.filter((h) => h.status !== 'CONNECTED').length;
  const connectedCount = allHandoffs.filter((h) => h.status === 'CONNECTED').length;

  const fnol = active?.capturedFnol || {};
  const damageList = Array.isArray(fnol.vehicleDamage) && fnol.vehicleDamage.length
    ? fnol.vehicleDamage.map((d) => humanizeVal(d)).join(', ')
    : 'Not captured';

  const noteText = active ? (specNotes[active.handoffId] || '') : '';

  return `
    <!-- Workbench Header -->
    <div class="spec-head-bar">
      <div>
        <h1 style="margin:0;font-size:20px;color:#0b2240">Claims Specialist Workbench</h1>
        <div style="font-size:12.5px;color:var(--ink-muted)">
          Live calls, warm handoff dossiers, and captured FNOL summaries — so members never repeat their story.
        </div>
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <span class="badge ${calls.length ? 'badge-amber' : 'badge-slate'}">📞 ${calls.length} Active Call(s)</span>
        <span class="badge ${pendingCount ? 'badge-rose' : 'badge-emerald'}">⏳ ${pendingCount} Pending</span>
        <button class="btn btn-sm" data-action="go-tab" data-tab="customers">Customer Directory →</button>
      </div>
    </div>

    <!-- Live Incoming Calls & Callbacks Strip -->
    ${calls.length > 0 ? `
      <section class="card" style="margin-bottom:14px;border-color:#059669">
        <div class="card-header" style="background:linear-gradient(90deg,#ecfdf5,#f8fafc)">
          <h2 class="card-title" style="color:#065f46">📞 Live In-App Calls &amp; Callbacks</h2>
          <span class="badge badge-emerald">${calls.length} active</span>
        </div>
        <div class="card-body" style="display:flex;flex-direction:column;gap:8px">
          ${calls.map((c) => `
            <div class="call-queue-card ${c.status === 'RINGING' ? 'ringing' : ''}" style="margin:0">
              <div style="display:flex;align-items:center;gap:12px">
                <div class="crm-avatar ${c.status === 'RINGING' ? 'ringing' : 'emerald'}">${esc(initials(c.memberName))}</div>
                <div>
                  <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap">
                    <strong style="font-size:13.5px">${esc(c.memberName)}</strong>
                    <span class="badge ${c.status === 'CONNECTED' ? 'badge-emerald' : c.status === 'RINGING' ? 'badge-amber' : 'badge-blue'}">${esc(c.status)}</span>
                    <span class="mono" style="font-size:11px;color:var(--ink-muted)">${esc(c.callId)} · ${esc(c.policyId)}</span>
                  </div>
                  <div style="font-size:12px;color:var(--ink-secondary)">
                    ${esc(c.reason)}
                    ${c.callbackSlot ? ` · Slot: <strong>${esc(c.callbackSlot)}</strong>` : ''}
                    ${c.verifyPin ? ` · PIN: <code class="mono">${esc(c.verifyPin)}</code>` : ''}
                  </div>
                </div>
              </div>
              <div style="display:flex;gap:7px">
                ${c.status === 'RINGING' || c.status === 'CALLBACK_SCHEDULED' || c.status === 'PIN_ISSUED' ? `
                  <button class="btn btn-sm btn-emerald" data-action="answer-call" data-call-id="${esc(c.callId)}">
                    📞 ${c.status === 'RINGING' ? 'Answer Call' : 'Connect Now'}
                  </button>
                ` : ''}
                <button class="btn btn-sm btn-danger" data-action="end-call" data-call-id="${esc(c.callId)}">End Call</button>
              </div>
            </div>
          `).join('')}
        </div>
      </section>
    ` : ''}

    ${allHandoffs.length === 0 ? `
      <div class="card">
        <div class="empty-state">
          <div style="font-size:32px;margin-bottom:8px">🎧</div>
          <div style="font-weight:700;font-size:15px;color:var(--ink);margin-bottom:4px">No Active Transfers Right Now</div>
          <div style="font-size:12.5px;margin-bottom:14px">
            Waiting for a customer call or escalation from the Customer Portal. Incoming requests appear here live with zero page refresh.
          </div>
          <button class="btn btn-primary" data-action="go-tab" data-tab="customers">Browse Customer Directory →</button>
        </div>
      </div>
    ` : `
      <div class="crm-layout">
        <!-- LEFT: Filterable Transfer Queue -->
        <aside class="card crm-queue-card">
          <div class="card-header">
            <h2 class="card-title">Handoff Queue</h2>
            <span class="badge badge-slate">${allHandoffs.length}</span>
          </div>
          <div class="queue-filters">
            <button class="q-chip ${specQueueFilter === 'ALL' ? 'active' : ''}" data-action="set-queue-filter" data-filter="ALL">All (${allHandoffs.length})</button>
            <button class="q-chip ${specQueueFilter === 'PENDING' ? 'active' : ''}" data-action="set-queue-filter" data-filter="PENDING">Pending (${pendingCount})</button>
            <button class="q-chip ${specQueueFilter === 'CONNECTED' ? 'active' : ''}" data-action="set-queue-filter" data-filter="CONNECTED">Active (${connectedCount})</button>
          </div>
          <div class="queue-scroll">
            ${handoffs.length === 0 ? `
              <div style="padding:20px;text-align:center;font-size:12px;color:var(--ink-muted)">No items match this filter.</div>
            ` : handoffs.map((h) => `
              <button type="button" class="crm-q-item ${active && active.handoffId === h.handoffId ? 'active' : ''}" data-action="select-handoff" data-handoff-id="${esc(h.handoffId)}">
                <div class="crm-avatar sm ${h.status === 'CONNECTED' ? 'emerald' : 'rose'}">${esc(initials(h.customer?.name))}</div>
                <div style="flex:1;min-width:0;text-align:left">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:4px">
                    <span class="crm-q-name">${esc(String(h.customer?.name || 'Member').replace(/\s*\(Synthetic\)/, ''))}</span>
                    <span class="crm-q-time">${fmtTimeShort(h.createdAt)}</span>
                  </div>
                  <div class="crm-q-sub">${esc(h.customer?.policyId || '—')}${h.activeClaimId ? ` · ${esc(h.activeClaimId)}` : ''}</div>
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;margin-top:4px">
                    <span class="crm-q-reason">${esc(humanizeReason(h.reasonCode))}</span>
                    <span class="badge ${h.status === 'CONNECTED' ? 'badge-emerald' : 'badge-rose'}" style="font-size:10px;padding:1px 6px">
                      ${h.status === 'CONNECTED' ? 'Connected' : 'Pending'}
                    </span>
                  </div>
                </div>
              </button>
            `).join('')}
          </div>
        </aside>

        <!-- RIGHT: Case Workspace -->
        ${active ? `
          <section class="card crm-workspace">
            <!-- Case Header -->
            <div class="crm-case-head">
              <div style="display:flex;align-items:center;gap:12px;min-width:0">
                <div class="crm-avatar lg ${active.status === 'CONNECTED' ? 'emerald' : 'navy'}">${esc(initials(active.customer?.name))}</div>
                <div style="min-width:0">
                  <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                    <h2 style="margin:0;font-size:17px;color:#0b2240">${esc(String(active.customer?.name || 'Unverified Member').replace(/\s*\(Synthetic\)/, ''))}</h2>
                    <span class="badge badge-blue mono">${esc(active.customer?.policyId || '—')}</span>
                    ${active.activeClaimId ? `<span class="badge badge-indigo mono">${esc(active.activeClaimId)}</span>` : ''}
                  </div>
                  <div style="font-size:12px;color:var(--ink-muted);margin-top:2px">
                    Case <code class="mono">${esc(active.handoffId)}</code> · ${esc(active.customer?.policyVersion || '')} · ${esc(humanizeReason(active.reasonCode))}
                  </div>
                </div>
              </div>

              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
                <span class="badge ${active.status === 'CONNECTED' ? 'badge-emerald' : 'badge-rose'}" style="padding:5px 10px">
                  ${active.status === 'CONNECTED' ? '✓ Connected to Specialist' : '⏳ Pending — Not Joined'}
                </span>
                ${active.status !== 'CONNECTED' ? `
                  <button class="btn btn-sm btn-emerald" data-action="accept-handoff" data-handoff-id="${esc(active.handoffId)}">
                    ✓ Accept &amp; Join Call
                  </button>
                ` : ''}
              </div>
            </div>

            <!-- Verification & Compliance Status Pills -->
            <div class="crm-trust-strip">
              <span class="trust-pill ${active.identityVerified ? 'ok' : 'warn'}">
                ${active.identityVerified ? '✓ Identity (OTP) Verified' : '⚠ Identity Pending OTP'}
              </span>
              <span class="trust-pill ${active.consentStatus === 'GRANTED' ? 'ok' : 'warn'}">
                ${active.consentStatus === 'GRANTED' ? '✓ Consent Granted' : `⚠ Consent: ${esc(active.consentStatus)}`}
              </span>
              <span class="trust-pill info">
                🎧 ${esc(active.assignedAgent)}
              </span>
            </div>

            <!-- Warm Greeting Script Card -->
            <div class="crm-greeting-box">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px">
                <span class="warm-script-title" style="margin:0">Recommended Opening (Zero Repetition)</span>
                <button type="button" class="btn btn-sm" style="padding:3px 8px;font-size:11px" data-action="copy-greeting" data-greeting="${esc(active.warmGreeting)}">📋 Copy</button>
              </div>
              <div style="font-size:13px;color:var(--ink);line-height:1.45">"${esc(active.warmGreeting)}"</div>
            </div>

            <!-- Case Workspace Sub-Tabs -->
            <div class="crm-subtabs" role="tablist">
              <button type="button" class="crm-subtab ${specSubTab === 'overview' ? 'active' : ''}" data-action="set-spec-tab" data-subtab="overview">
                Overview &amp; FNOL
              </button>
              <button type="button" class="crm-subtab ${specSubTab === 'transcript' ? 'active' : ''}" data-action="set-spec-tab" data-subtab="transcript">
                Transcript (${(active.transcriptSnapshot || []).length})
              </button>
              <button type="button" class="crm-subtab ${specSubTab === 'notes' ? 'active' : ''}" data-action="set-spec-tab" data-subtab="notes">
                Corrections &amp; Notes (${(active.corrections || []).length})
              </button>
            </div>

            <!-- Sub-Tab Content -->
            <div class="crm-subbody">
              ${specSubTab === 'overview' ? `
                <div style="font-size:11.5px;font-weight:700;color:var(--ink-muted);text-transform:uppercase;letter-spacing:0.04em;margin-bottom:8px">
                  Captured Incident Summary (FNOL)
                </div>
                <div class="fnol-summary-grid">
                  <div class="fnol-tile">
                    <div class="fnol-tile-label">Incident Date</div>
                    <div class="fnol-tile-val">${esc(fnol.incidentDate || 'Not captured')}</div>
                  </div>
                  <div class="fnol-tile">
                    <div class="fnol-tile-label">Incident Time</div>
                    <div class="fnol-tile-val">${esc(fnol.incidentTime || 'Not captured')}</div>
                  </div>
                  <div class="fnol-tile">
                    <div class="fnol-tile-label">Location</div>
                    <div class="fnol-tile-val">${esc(fnol.location || 'Not captured')}</div>
                  </div>
                  <div class="fnol-tile">
                    <div class="fnol-tile-label">Incident Type</div>
                    <div class="fnol-tile-val">${esc(fnol.incidentType ? humanizeVal(fnol.incidentType) : 'Not captured')}</div>
                  </div>
                  <div class="fnol-tile">
                    <div class="fnol-tile-label">Damaged Parts</div>
                    <div class="fnol-tile-val">${esc(damageList)}</div>
                  </div>
                  <div class="fnol-tile">
                    <div class="fnol-tile-label">Injuries</div>
                    <div class="fnol-tile-val ${fnol.injuriesReported === true ? 'warn' : ''}">
                      ${fnol.injuriesReported === null || fnol.injuriesReported === undefined ? 'Pending' : (fnol.injuriesReported ? '⚠ Yes — Reported' : '✓ None Reported')}
                    </div>
                  </div>
                  <div class="fnol-tile">
                    <div class="fnol-tile-label">3rd Party</div>
                    <div class="fnol-tile-val">
                      ${fnol.thirdPartyInvolved === null || fnol.thirdPartyInvolved === undefined ? 'Pending' : (fnol.thirdPartyInvolved ? 'Yes' : 'No')}
                    </div>
                  </div>
                  <div class="fnol-tile">
                    <div class="fnol-tile-label">Water / Flood Risk</div>
                    <div class="fnol-tile-val ${fnol.waterIngressSuspected ? 'warn' : ''}">
                      ${fnol.waterIngressSuspected ? '⚠ Suspected' : 'None Reported'}
                    </div>
                  </div>
                </div>

                <div class="evidence-grid" style="margin-top:16px;margin-bottom:0">
                  <div class="crm-info-panel">
                    <div class="crm-panel-title">✓ Recommended Next Actions</div>
                    <ul class="crm-action-list">
                      ${(active.pendingActions || []).map((a) => `<li>${esc(a)}</li>`).join('') || '<li>Review customer request and confirm next step</li>'}
                    </ul>
                  </div>

                  <div class="crm-info-panel">
                    <div class="crm-panel-title">📄 Policy Clauses Cited by AI</div>
                    ${(active.citedClauses && active.citedClauses.length) ? active.citedClauses.map((c) => `
                      <div class="crm-clause-row">
                        <div>
                          <strong class="mono">${esc(c.clauseId)}</strong> · ${esc(c.title)}
                        </div>
                        <span class="badge ${c.ambiguityRisk === 'HIGH' ? 'badge-amber' : 'badge-indigo'}">${esc(c.ambiguityRisk)}</span>
                      </div>
                    `).join('') : '<div style="font-size:12px;color:var(--ink-muted)">No policy clauses were retrieved before handoff.</div>'}
                  </div>
                </div>
              ` : ''}

              ${specSubTab === 'transcript' ? `
                <div class="crm-chat-stream">
                  ${(active.transcriptSnapshot || []).length === 0 ? `
                    <div style="text-align:center;color:var(--ink-muted);padding:20px;font-size:12.5px">No conversation turns recorded yet.</div>
                  ` : (active.transcriptSnapshot || []).map((m) => `
                    <div class="crm-bubble ${m.role === 'user' ? 'customer' : 'ai'}">
                      <div class="crm-bubble-meta">
                        <strong>${m.role === 'user' ? 'Customer' : 'ClaimVoice AI'}</strong>
                        ${m.interrupted ? '<span class="badge badge-amber" style="font-size:10px;padding:1px 5px">Interrupted</span>' : ''}
                        <span>${fmtTimeShort(m.timestamp)}</span>
                      </div>
                      <div class="crm-bubble-text">${esc(m.text)}</div>
                    </div>
                  `).join('')}
                </div>
              ` : ''}

              ${specSubTab === 'notes' ? `
                <div style="margin-bottom:14px">
                  <div class="crm-panel-title" style="margin-bottom:6px">↻ Field Corrections Made by Customer</div>
                  ${(active.corrections && active.corrections.length) ? active.corrections.map((c) => `
                    <div class="correction-pill" style="display:flex;margin-bottom:5px">
                      Corrected <code>${esc(c.field)}</code>: ${esc(c.from)} → <strong>${esc(c.to)}</strong>
                      <span style="margin-left:auto;font-weight:400">${fmtTimeShort(c.timestamp)}</span>
                    </div>
                  `).join('') : '<div style="font-size:12.5px;color:var(--ink-muted)">No corrections recorded during the AI conversation.</div>'}
                </div>

                <div>
                  <label for="specNotesInput" class="crm-panel-title" style="display:block;margin-bottom:6px">📝 Specialist Call Notes (Session)</label>
                  <textarea id="specNotesInput" class="input" rows="4" style="width:100%;resize:vertical" placeholder="Write call notes, inspection follow-ups, or promised callback details…">${esc(noteText)}</textarea>
                  <div style="font-size:11px;color:var(--ink-muted);margin-top:4px">Notes stay attached to <code>${esc(active.handoffId)}</code> in your active browser session.</div>
                </div>
              ` : ''}
            </div>
          </section>
        ` : ''}
      </div>
    `}
  `;
}
