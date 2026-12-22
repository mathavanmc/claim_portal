import { esc } from './experience.js';

function fmtDateTime(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return iso;
  }
}

export function renderApprovalsView(ctx) {
  const { snapshot, selectedClaimId, claimFilter = 'ALL' } = ctx;
  const allClaims = snapshot.allClaims || [];

  const filtered = allClaims.filter((c) => {
    if (claimFilter === 'OPEN') return !['SETTLED', 'REJECTED'].includes(c.lifecycleStage);
    if (claimFilter === 'DECIDED') return ['APPROVED', 'PARTIALLY_APPROVED', 'SETTLED'].includes(c.lifecycleStage);
    if (claimFilter === 'REJECTED') return c.lifecycleStage === 'REJECTED';
    return true;
  });

  const active =
    filtered.find((c) => c.claimId === selectedClaimId) ||
    allClaims.find((c) => c.claimId === selectedClaimId) ||
    filtered[0] ||
    allClaims[0] ||
    null;

  const deductible = active?.financials?.deductibleApplied ?? 2000;
  const defaultEst = active?.financials?.estimatedAmount ?? 25000;
  const canSettle = active && ['APPROVED', 'PARTIALLY_APPROVED'].includes(active.lifecycleStage);

  return `
    <div class="spec-head-bar">
      <div>
        <h1 style="margin:0;font-size:20px;color:#0b2240">Claims Lifecycle &amp; Approval Workbench</h1>
        <div style="font-size:12.5px;color:var(--ink-muted)">
          Human-only controls to request documents, book appraisal, approve/partially approve/reject with deductible math, and settle claims. Updates push <strong>live to the Customer Portal</strong>.
        </div>
      </div>
      <span class="badge badge-indigo">Human Decision Only · AI Never Approves</span>
    </div>

    ${allClaims.length === 0 ? `
      <div class="card"><div class="empty-state">No claims in the system yet.</div></div>
    ` : `
      <div class="crm-layout">
        <!-- LEFT: Claims Queue -->
        <aside class="card crm-queue-card">
          <div class="card-header">
            <h2 class="card-title">All Claims</h2>
            <span class="badge badge-slate">${allClaims.length}</span>
          </div>
          <div class="queue-filters">
            <button class="q-chip ${claimFilter === 'ALL' ? 'active' : ''}" data-action="set-claim-filter" data-filter="ALL">All</button>
            <button class="q-chip ${claimFilter === 'OPEN' ? 'active' : ''}" data-action="set-claim-filter" data-filter="OPEN">Open</button>
            <button class="q-chip ${claimFilter === 'DECIDED' ? 'active' : ''}" data-action="set-claim-filter" data-filter="DECIDED">Approved</button>
          </div>
          <div class="queue-scroll">
            ${filtered.map((c) => `
              <button type="button" class="crm-q-item ${active && active.claimId === c.claimId ? 'active' : ''}" data-action="select-claim" data-claim-id="${esc(c.claimId)}">
                <div style="flex:1;min-width:0;text-align:left">
                  <div style="display:flex;justify-content:space-between;align-items:center">
                    <strong class="mono" style="font-size:13px">${esc(c.claimId)}</strong>
                    <span class="badge ${c.lifecycleStage === 'REJECTED' ? 'badge-rose' : (['APPROVED','PARTIALLY_APPROVED','SETTLED'].includes(c.lifecycleStage) ? 'badge-emerald' : 'badge-amber')}" style="font-size:10px;padding:1px 6px">
                      ${esc(c.pendingWith || 'OPEN')}
                    </span>
                  </div>
                  <div class="crm-q-sub">${esc(c.policyId)} · ${esc(c.location || '')}</div>
                  <div class="crm-q-reason" style="margin-top:2px">${esc(c.statusLabel || c.status)}</div>
                </div>
              </button>
            `).join('')}
          </div>
        </aside>

        <!-- RIGHT: Approval Control Panel -->
        ${active ? `
          <section class="card">
            <div class="crm-case-head">
              <div>
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                  <h2 class="mono" style="margin:0;font-size:18px;color:#0b2240">${esc(active.claimId)}</h2>
                  <span class="badge badge-blue mono">${esc(active.policyId)}</span>
                  <span class="badge ${active.lifecycleStage === 'REJECTED' ? 'badge-rose' : (['APPROVED','PARTIALLY_APPROVED','SETTLED'].includes(active.lifecycleStage) ? 'badge-emerald' : 'badge-amber')}">
                    ${esc(active.statusLabel || active.status)}
                  </span>
                </div>
                <div style="font-size:12px;color:var(--ink-muted);margin-top:3px">
                  Pending With: <strong>${esc(active.pendingWith)}</strong> — ${esc(active.pendingReason || '')}
                </div>
              </div>
              <span class="badge badge-sim">Simulated Backend</span>
            </div>

            <div class="card-body">
              <!-- Quick Incident Facts -->
              <div class="fnol-summary-grid" style="margin-bottom:14px">
                <div class="fnol-tile">
                  <div class="fnol-tile-label">Incident Type</div>
                  <div class="fnol-tile-val">${esc(String(active.incidentType || '').replace(/_/g, ' '))}</div>
                </div>
                <div class="fnol-tile">
                  <div class="fnol-tile-label">Date / Time</div>
                  <div class="fnol-tile-val">${esc(active.incidentDate)} · ${esc(active.incidentTime)}</div>
                </div>
                <div class="fnol-tile">
                  <div class="fnol-tile-label">Damaged Parts</div>
                  <div class="fnol-tile-val">${esc((active.vehicleDamage || []).join(', ') || '—')}</div>
                </div>
                <div class="fnol-tile">
                  <div class="fnol-tile-label">Policy Deductible</div>
                  <div class="fnol-tile-val">₹${Number(deductible).toLocaleString('en-IN')}</div>
                </div>
              </div>

              <!-- Workflow Action Controls -->
              <div class="evidence-grid" style="margin-bottom:14px">
                <!-- Left: Pre-Decision Steps -->
                <div class="crm-info-panel">
                  <div class="crm-panel-title">1. Pre-Decision Workflow Steps</div>
                  <div style="display:flex;flex-direction:column;gap:8px">
                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
                      <input type="date" id="apprDate" class="input" value="${esc(active.appraisalSlot?.date || '2026-12-23')}" style="font-size:12px;padding:6px 8px" />
                      <input type="text" id="apprTime" class="input" value="${esc(active.appraisalSlot?.slot || '11:00 AM')}" placeholder="11:00 AM" style="font-size:12px;padding:6px 8px" />
                    </div>
                    <input type="text" id="apprSurveyor" class="input" value="${esc(active.appraisalSlot?.surveyorName || 'R. Karthik (Surveyor — Demo)')}" style="font-size:12px;padding:6px 8px" />
                    <div style="display:flex;flex-wrap:wrap;gap:6px">
                      <button class="btn btn-sm btn-primary" data-claim-action="BOOK_APPRAISAL" data-claim-id="${esc(active.claimId)}">📅 Book Appraisal</button>
                      <button class="btn btn-sm" data-claim-action="REQUEST_DOCS" data-claim-id="${esc(active.claimId)}">📎 Request More Docs</button>
                      <button class="btn btn-sm" data-claim-action="START_REVIEW" data-claim-id="${esc(active.claimId)}">🔍 Mark Under Review</button>
                    </div>
                  </div>
                </div>

                <!-- Right: Human Approval / Rejection / Settlement -->
                <div class="crm-info-panel">
                  <div class="crm-panel-title">2. Human Decision &amp; Settlement</div>
                  <div style="display:flex;flex-direction:column;gap:8px">
                    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;align-items:end">
                      <div>
                        <label for="decEstimate" style="font-size:11px;font-weight:700;color:var(--ink-muted)">Repair Estimate (₹)</label>
                        <input type="number" id="decEstimate" class="input" value="${esc(defaultEst)}" min="1" style="width:100%;font-size:13px;padding:6px 8px" />
                      </div>
                      <div style="padding:7px 9px;border-radius:7px;background:var(--emerald-soft);border:1px solid var(--emerald-border);font-size:11.5px">
                        Net Payable Preview:<br/>
                        <strong id="netPayPreview" style="font-size:14px;color:var(--emerald)">₹${Math.max(0, Number(defaultEst) - Number(deductible)).toLocaleString('en-IN')}</strong>
                      </div>
                    </div>
                    <input type="text" id="decNote" class="input" placeholder="Decision note / reason (required for Reject)…" value="${esc(active.decisionNote || '')}" style="font-size:12px;padding:6px 8px" />
                    <div style="display:flex;flex-wrap:wrap;gap:6px">
                      <button class="btn btn-sm btn-emerald" data-claim-action="APPROVE" data-claim-id="${esc(active.claimId)}" data-deductible="${deductible}">✓ Approve</button>
                      <button class="btn btn-sm btn-amber" data-claim-action="PARTIAL_APPROVE" data-claim-id="${esc(active.claimId)}" data-deductible="${deductible}">◐ Partial Approve</button>
                      <button class="btn btn-sm btn-danger" data-claim-action="REJECT" data-claim-id="${esc(active.claimId)}">✕ Reject</button>
                      <button class="btn btn-sm btn-navy" data-claim-action="SETTLE" data-claim-id="${esc(active.claimId)}" ${canSettle ? '' : 'disabled'}>💰 Mark Settled</button>
                    </div>
                  </div>
                </div>
              </div>

              <!-- Full Timeline -->
              <div class="crm-info-panel">
                <div class="crm-panel-title">🕒 Complete Audit &amp; Tracking Timeline</div>
                <div class="track-timeline">
                  ${[...(active.timeline || [])].reverse().map((ev) => `
                    <div class="tl-item">
                      <div class="tl-dot"></div>
                      <div>
                        <div style="font-weight:700;font-size:12px">${esc(ev.label)}</div>
                        <div style="font-size:11.5px;color:var(--ink-secondary)">${esc(ev.note || '')}</div>
                        <div style="font-size:10.5px;color:var(--ink-muted)">${esc(ev.actor)} · ${fmtDateTime(ev.timestamp)}</div>
                      </div>
                    </div>
                  `).join('')}
                </div>
              </div>
            </div>
          </section>
        ` : ''}
      </div>
    `}
  `;
}
