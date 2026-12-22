import { esc } from './experience.js';

function fmtDateTime(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return iso;
  }
}

function pendingBadgeMeta(pendingWith, stage) {
  if (stage === 'REJECTED') return { label: 'Decision Complete — Rejected', cls: 'badge-rose', icon: '✕' };
  if (stage === 'SETTLED') return { label: 'Closed — Settled & Paid', cls: 'badge-emerald', icon: '✓' };
  if (pendingWith === 'CUSTOMER') return { label: 'Pending with You (Customer)', cls: 'badge-amber', icon: '⏳' };
  if (pendingWith === 'SURVEYOR') return { label: 'Pending with Surveyor (Appraisal)', cls: 'badge-indigo', icon: '📅' };
  if (pendingWith === 'PAYOUT_TEAM') return { label: 'Approved — Pending Payout', cls: 'badge-emerald', icon: '💰' };
  if (pendingWith === 'SPECIALIST') return { label: 'Pending with Claims Specialist', cls: 'badge-blue', icon: '🔍' };
  return { label: 'In Progress', cls: 'badge-slate', icon: '•' };
}

function buildSteps(claim) {
  const s = claim.lifecycleStage || 'FNOL_REGISTERED';
  const photosDone = claim.journey?.photos?.state === 'COMPLETED';
  const docsRequested = s === 'DOCS_REQUESTED';
  const appraisalBooked = ['APPRAISAL_BOOKED', 'UNDER_REVIEW', 'APPROVED', 'PARTIALLY_APPROVED', 'REJECTED', 'SETTLED'].includes(s);
  const underReview = ['UNDER_REVIEW', 'APPROVED', 'PARTIALLY_APPROVED', 'REJECTED', 'SETTLED'].includes(s);
  const decided = ['APPROVED', 'PARTIALLY_APPROVED', 'REJECTED', 'SETTLED'].includes(s);
  const rejected = s === 'REJECTED';
  const settled = s === 'SETTLED';

  return [
    { label: '1. FNOL Filed', state: 'done', sub: 'Registered' },
    { label: '2. Photos & Docs', state: docsRequested ? 'warn' : (photosDone ? 'done' : 'current'), sub: docsRequested ? 'Docs needed' : (photosDone ? 'Validated' : 'Pending you') },
    { label: '3. Appraisal', state: appraisalBooked ? 'done' : (photosDone ? 'current' : 'todo'), sub: claim.appraisalSlot ? `${claim.appraisalSlot.date}` : 'Not booked' },
    { label: '4. Review', state: decided ? 'done' : (underReview ? 'current' : 'todo'), sub: underReview ? 'Specialist' : 'Upcoming' },
    { label: '5. Decision', state: rejected ? 'rejected' : (decided ? 'done' : 'todo'), sub: rejected ? 'Rejected' : (s === 'PARTIALLY_APPROVED' ? 'Partial' : (decided ? 'Approved' : 'Pending')) },
    { label: '6. Settlement', state: rejected ? 'skipped' : (settled ? 'done' : (decided ? 'current' : 'todo')), sub: rejected ? 'Closed' : (settled ? 'Paid' : (decided ? 'Payout queue' : 'Upcoming')) }
  ];
}

export function renderTrackingView(ctx) {
  const { snapshot, authUser } = ctx;
  const claims = snapshot.allClaims || [];
  const policyId = snapshot.session?.policyId || authUser?.policyId;

  return `
    <div class="spec-head-bar">
      <div>
        <h1 style="margin:0;font-size:20px;color:#0b2240">Track My Claims · <span class="mono">${esc(policyId)}</span></h1>
        <div style="font-size:12.5px;color:var(--ink-muted)">
          Live status, exact owner of the next step ("Pending With"), approval breakdown, and complete timeline. Updates automatically in real time.
        </div>
      </div>
      <div style="display:flex;gap:8px;align-items:center">
        <span class="badge badge-emerald">● Live Updates Enabled</span>
        <button class="btn btn-sm btn-primary" data-action="go-tab" data-tab="experience">🎤 Voice Claims</button>
      </div>
    </div>

    ${claims.length === 0 ? `
      <div class="card">
        <div class="empty-state">
          <div style="font-size:32px;margin-bottom:8px">📋</div>
          <div style="font-weight:700;font-size:15px;color:var(--ink);margin-bottom:4px">No Claims Submitted Yet on ${esc(policyId)}</div>
          <div style="font-size:12.5px;margin-bottom:14px">
            Start a voice claim intake in <strong>Voice Claims</strong> to register your FNOL and track appraisal, specialist review, approval, and settlement here live.
          </div>
          <button class="btn btn-primary" data-action="go-tab" data-tab="experience">Start Voice Claim (FNOL) →</button>
        </div>
      </div>
    ` : `
      <div style="display:flex;flex-direction:column;gap:16px">
        ${claims.map((c) => {
          const pMeta = pendingBadgeMeta(c.pendingWith, c.lifecycleStage);
          const steps = buildSteps(c);
          const fin = c.financials || {};
          const timeline = [...(c.timeline || [])].reverse();
          return `
            <section class="card">
              <div class="card-header" style="flex-wrap:wrap;gap:10px">
                <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
                  <h2 class="card-title mono" style="font-size:16px">${esc(c.claimId)}</h2>
                  <span class="badge badge-blue">${esc(c.statusLabel || c.status)}</span>
                  <span class="badge badge-slate">${esc(String(c.incidentType || '').replace(/_/g, ' '))} · ${esc(c.location || '')}</span>
                </div>
                <span class="badge ${pMeta.cls}" style="padding:5px 11px;font-size:12px">
                  ${pMeta.icon} ${esc(pMeta.label)}
                </span>
              </div>

              <div class="card-body">
                <!-- Prominent "Where Is It Pending?" Banner -->
                <div class="pending-banner ${c.lifecycleStage === 'REJECTED' ? 'rejected' : (c.lifecycleStage === 'SETTLED' || c.lifecycleStage === 'APPROVED' || c.lifecycleStage === 'PARTIALLY_APPROVED' ? 'approved' : (c.pendingWith === 'CUSTOMER' ? 'customer' : ''))}">
                  <div>
                    <div style="font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.04em;opacity:0.8">Current Step &amp; Pending With</div>
                    <div style="font-size:14px;font-weight:700;margin-top:2px">${esc(c.pendingReason || 'Claim is being processed.')}</div>
                  </div>
                  ${c.pendingWith === 'CUSTOMER' ? `
                    <button class="btn btn-sm btn-amber" data-action="go-tab" data-tab="experience">Upload / Complete Action →</button>
                  ` : ''}
                </div>

                <!-- 6-Stage Horizontal Progress Stepper -->
                <div class="stepper-grid">
                  ${steps.map((st) => `
                    <div class="step-node ${st.state}">
                      <div class="step-circle">
                        ${st.state === 'done' ? '✓' : st.state === 'rejected' ? '✕' : st.state === 'warn' ? '!' : st.state === 'current' ? '●' : '○'}
                      </div>
                      <div class="step-name">${esc(st.label)}</div>
                      <div class="step-sub">${esc(st.sub)}</div>
                    </div>
                  `).join('')}
                </div>

                <div class="evidence-grid" style="margin-top:16px;margin-bottom:0">
                  <!-- Payout & Decision Summary -->
                  <div class="crm-info-panel">
                    <div class="crm-panel-title">💰 Decision &amp; Payout Breakdown</div>
                    ${fin.estimatedAmount !== null && fin.estimatedAmount !== undefined ? `
                      <div class="kv-grid">
                        <div class="kv-label">Repair Estimate</div>
                        <div class="kv-val">₹${Number(fin.estimatedAmount).toLocaleString('en-IN')}</div>
                        <div class="kv-label">Policy Deductible</div>
                        <div class="kv-val">− ₹${Number(fin.deductibleApplied || 0).toLocaleString('en-IN')}</div>
                        <div class="kv-label">Net Payable</div>
                        <div class="kv-val" style="font-size:15px;color:var(--emerald)">₹${Number(fin.netPayable || 0).toLocaleString('en-IN')} <span class="badge badge-sim">Simulated</span></div>
                      </div>
                    ` : `
                      <div style="font-size:12.5px;color:var(--ink-secondary)">
                        ${c.lifecycleStage === 'REJECTED'
                          ? `<strong style="color:var(--rose)">Claim Rejected:</strong> ${esc(c.decisionNote || c.pendingReason)}`
                          : `No final approval or payout decision yet. Policy deductible on record: <strong>₹${Number(fin.deductibleApplied || 0).toLocaleString('en-IN')}</strong>. Final payable amount is determined only after human specialist review.`}
                      </div>
                    `}
                    ${c.decisionNote && c.lifecycleStage !== 'REJECTED' ? `
                      <div style="margin-top:8px;font-size:12px;color:var(--ink-secondary)"><strong>Specialist Note:</strong> ${esc(c.decisionNote)}</div>
                    ` : ''}
                    ${c.appraisalSlot ? `
                      <div style="margin-top:8px;padding:7px 9px;border-radius:7px;background:var(--indigo-soft);border:1px solid var(--indigo-border);font-size:12px">
                        📅 <strong>Appraisal Booked:</strong> ${esc(c.appraisalSlot.date)} · ${esc(c.appraisalSlot.slot)} (${esc(c.appraisalSlot.surveyorName)})
                      </div>
                    ` : ''}
                  </div>

                  <!-- Live Activity Timeline -->
                  <div class="crm-info-panel">
                    <div class="crm-panel-title">🕒 Claim Activity Timeline</div>
                    <div class="track-timeline">
                      ${timeline.length === 0 ? `
                        <div style="font-size:12px;color:var(--ink-muted)">No activity entries yet.</div>
                      ` : timeline.map((ev) => `
                        <div class="tl-item">
                          <div class="tl-dot"></div>
                          <div>
                            <div style="font-weight:700;font-size:12px;color:var(--ink)">${esc(ev.label)}</div>
                            <div style="font-size:11.5px;color:var(--ink-secondary)">${esc(ev.note || '')}</div>
                            <div style="font-size:10.5px;color:var(--ink-muted)">${esc(ev.actor)} · ${fmtDateTime(ev.timestamp)}</div>
                          </div>
                        </div>
                      `).join('')}
                    </div>
                  </div>
                </div>
              </div>
            </section>
          `;
        }).join('')}
      </div>
    `}
  `;
}
