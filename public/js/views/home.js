import { esc } from './experience.js';

export function renderHomeView(ctx) {
  const { authUser, snapshot, scenarios } = ctx;
  const isSpec = authUser?.role === 'SPECIALIST';
  const session = snapshot.session;
  const policy = snapshot.policyPublic;
  const activeClaim = snapshot.activeClaim;
  const openHandoffs = (snapshot.allHandoffs || []).filter((h) => h.status !== 'CONNECTED').length;
  const firstName = authUser ? authUser.displayName.replace(' (Synthetic)', '').replace(' (Demo Specialist)', '') : 'Member';

  const dedText = policy?.unlocked
    ? `₹${policy.structured.compulsoryDeductible.toLocaleString('en-IN')}`
    : 'OTP Locked';

  const openClaimCount = (activeClaim ? 1 : 0) + (snapshot.openHistoricalClaims?.length || 0);

  return `
    <!-- USAA Claims Hero Banner -->
    <section class="usaa-hero">
      <div class="usaa-hero-left">
        <div class="usaa-hero-eyebrow">
          <span class="usaa-hero-shield" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
            </svg>
          </span>
          USAA Claims Center <span class="badge badge-gold">Simulated Demo Portal</span>
        </div>
        <h1 class="usaa-hero-title">Welcome back, ${esc(firstName)}</h1>
        <p class="usaa-hero-sub">
          Report an auto accident naturally with our <strong>Voice-Native AI Assistant</strong>, review policy-grounded coverage details, track connected next steps, chat with <strong>Support Bot</strong>, or transfer directly to a live claims specialist.
        </p>
        <div class="usaa-hero-actions">
          <button class="btn btn-gold" data-action="go-tab" data-tab="experience">
            🎤 Start Voice Claim (FNOL)
          </button>
          <button class="btn btn-hero-outline" id="btnHomeCallCare">
            📞 Call Customer Care
          </button>
          <button class="btn btn-hero-outline" id="btnHomeOpenBot">
            💬 Support Chatbot
          </button>
          ${isSpec ? `
            <button class="btn btn-hero-outline" data-action="go-tab" data-tab="specialist">
              👤 Specialist Console ${openHandoffs ? `(${openHandoffs} pending)` : ''}
            </button>
          ` : ''}
        </div>
      </div>

      <div class="usaa-hero-card">
        <div class="hero-card-label">Signed-In Demo Profile</div>
        <div class="hero-card-name">${esc(authUser?.displayName || 'Demo Member')}</div>
        <div class="hero-card-meta">${esc(authUser?.roleLabel || 'Member')}</div>
        <div class="hero-card-divider"></div>
        <div class="hero-card-kv">
          <span>Active Policy</span>
          <strong class="mono">${esc(session.policyId)}</strong>
        </div>
        <div class="hero-card-kv">
          <span>Identity Check</span>
          <strong>${session.auth.otpVerified ? '✓ OTP Verified' : '🔒 OTP Pending'}</strong>
        </div>
        <div class="hero-card-kv">
          <span>Consent Status</span>
          <strong>${esc(session.consent.status)}</strong>
        </div>
      </div>
    </section>

    <!-- KPI Summary Strip -->
    <section class="home-kpi-grid" aria-label="Account summary metrics">
      <div class="kpi-card">
        <div class="kpi-label">Active Auto Policy</div>
        <div class="kpi-val mono">${esc(session.policyId)}</div>
        <div class="kpi-sub">${esc(policy?.policyVersion || 'ACTIVE')} · ${esc(policy?.status || 'ACTIVE')}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Active / Open Claims</div>
        <div class="kpi-val">${openClaimCount}</div>
        <div class="kpi-sub">${activeClaim ? `Latest: ${esc(activeClaim.claimId)} (Simulated)` : 'No FNOL submitted this session'}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Compulsory Deductible</div>
        <div class="kpi-val">${esc(dedText)}</div>
        <div class="kpi-sub">${policy?.unlocked ? 'Unlocked via OTP' : 'Verify OTP in Voice Claims to reveal'}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">24/7 Support &amp; Handoff</div>
        <div class="kpi-val" style="color:var(--emerald)">Online</div>
        <div class="kpi-sub">AI Support Bot + Warm Specialist Transfer</div>
      </div>
    </section>

    <!-- Quick Action Cards -->
    <section class="home-section">
      <div class="section-head">
        <h2>USAA Claims Quick Actions</h2>
        <span style="font-size:12px;color:var(--ink-muted)">Choose how you want to manage your auto claim</span>
      </div>
      <div class="quick-grid" style="${isSpec ? '' : 'grid-template-columns:repeat(3, minmax(0, 1fr))'}">
        <button class="quick-card" data-action="go-tab" data-tab="experience">
          <div class="quick-icon" style="background:#eff6ff;color:#1d4ed8">🎤</div>
          <div class="quick-title">File a Voice Claim (FNOL)</div>
          <div class="quick-desc">Speak naturally, interrupt or correct details anytime, and register a simulated claim intake for your policy ${esc(session.policyId)}.</div>
          <div class="quick-link">Launch Voice Claims →</div>
        </button>

        ${isSpec ? `
          <button class="quick-card" data-action="go-tab" data-tab="evidence">
            <div class="quick-icon" style="background:#eef2ff;color:#4338ca">📄</div>
            <div class="quick-title">Policy Coverage &amp; RAG Brief</div>
            <div class="quick-desc">Inspect grounded policy excerpts, deductibles, water-ingress exclusions, failure injection tests, and full audit logs.</div>
            <div class="quick-link">Open Evidence &amp; Controls →</div>
          </button>

          <button class="quick-card" data-action="go-tab" data-tab="specialist">
            <div class="quick-icon" style="background:#fff1f2;color:#be123c">👤</div>
            <div class="quick-title">Live Claims Specialist</div>
            <div class="quick-desc">Review warm handoff dossiers with verified context, cited clauses, and transcript summary — zero repetition.</div>
            <div class="quick-link">Open Specialist Console →</div>
          </button>
        ` : `
          <button class="quick-card" id="btnQuickCallCare">
            <div class="quick-icon" style="background:#ecfdf5;color:#059669">📞</div>
            <div class="quick-title">Call Customer Care</div>
            <div class="quick-desc">Start an in-app voice call, schedule a callback, or get a pre-verified toll-free PIN with zero repetition.</div>
            <div class="quick-link">Choose Call Option →</div>
          </button>
        `}

        <button class="quick-card" id="btnQuickOpenBot">
          <div class="quick-icon" style="background:#ecfdf5;color:#059669">💬</div>
          <div class="quick-title">Support Chatbot</div>
          <div class="quick-desc">Ask quick questions about claim status, photo checklist, deductibles, garages, or request a specialist.</div>
          <div class="quick-link">Chat Now →</div>
        </button>
      </div>
    </section>

    <!-- Bottom Grid: Active Claim Snapshot & Demo Scenarios -->
    <div class="home-bottom-grid">
      <section class="card">
        <div class="card-header">
          <h2 class="card-title">How USAA Auto Claims Works</h2>
          <span class="badge badge-sim">Simulated Workflow</span>
        </div>
        <div class="card-body">
          <div class="process-steps">
            <div class="proc-step">
              <div class="proc-num">1</div>
              <div>
                <div class="proc-title">Safety, Consent &amp; OTP Verification</div>
                <div class="proc-desc">Assistant confirms everyone is safe, records DPDP-aligned consent, and verifies identity before showing policy data.</div>
              </div>
            </div>
            <div class="proc-step">
              <div class="proc-num">2</div>
              <div>
                <div class="proc-title">Natural Voice FNOL Intake</div>
                <div class="proc-desc">Report collision details naturally with barge-in corrections, read-back confirmation, and idempotent API submission.</div>
              </div>
            </div>
            <div class="proc-step">
              <div class="proc-num">3</div>
              <div>
                <div class="proc-title">Photo Submission &amp; Honest Status</div>
                <div class="proc-desc">Consolidated checklist with simulated uploads. Appraisal, repair, and rental remain clearly marked <em>Not Booked</em> until confirmed.</div>
              </div>
            </div>
            <div class="proc-step">
              <div class="proc-num">4</div>
              <div>
                <div class="proc-title">Seamless Specialist Transfer</div>
                <div class="proc-desc">Explicit human request, ambiguous coverage, or upload failure triggers warm handoff with full summary and clauses.</div>
              </div>
            </div>
          </div>
        </div>
      </section>

      ${isSpec ? `
        <section class="card">
          <div class="card-header">
            <h2 class="card-title">Jump Into a Demo Scenario</h2>
            <span class="badge badge-blue">4 Scenarios</span>
          </div>
          <div class="card-body" style="display:flex;flex-direction:column;gap:8px">
            ${scenarios.map((s) => `
              <button class="home-scenario-row" data-action="select-scenario-and-go" data-scenario-id="${esc(s.id)}">
                <div>
                  <div style="display:flex;align-items:center;gap:6px;margin-bottom:2px">
                    <span class="badge badge-${esc(s.color)}">Scenario ${esc(s.code)}</span>
                    <strong style="font-size:13px">${esc(s.title)}</strong>
                  </div>
                  <div style="font-size:11.5px;color:var(--ink-muted)">${esc(s.subtitle)}</div>
                </div>
                <span class="mono" style="font-size:11px;color:var(--accent);font-weight:700;white-space:nowrap">${esc(s.policyId)} →</span>
              </button>
            `).join('')}
          </div>
        </section>
      ` : `
        <section class="card">
          <div class="card-header">
            <h2 class="card-title">Your Policy &amp; Claims Summary</h2>
            <span class="badge ${policy?.unlocked ? 'badge-emerald' : 'badge-amber'}">${policy?.unlocked ? 'OTP Verified' : 'Details Locked'}</span>
          </div>
          <div class="card-body">
            <div class="kv-grid" style="margin-bottom:12px">
              <div class="kv-label">Member</div>
              <div class="kv-val">${esc(authUser?.displayName || 'Member')}</div>
              <div class="kv-label">Your Policy</div>
              <div class="kv-val mono">${esc(session.policyId)} (${esc(policy?.policyVersion || 'ACTIVE')})</div>
              <div class="kv-label">Status</div>
              <div class="kv-val"><span class="badge badge-emerald">${esc(policy?.status || 'ACTIVE')}</span></div>
              <div class="kv-label">Vehicle</div>
              <div class="kv-val">${policy?.unlocked ? esc(policy.vehicle) : '🔒 Verify OTP in Voice Claims to reveal'}</div>
              <div class="kv-label">Deductible</div>
              <div class="kv-val">${policy?.unlocked ? `₹${policy.structured.compulsoryDeductible.toLocaleString('en-IN')} compulsory` : '🔒 Verify OTP in Voice Claims to reveal'}</div>
              <div class="kv-label">Current Claim</div>
              <div class="kv-val mono">${activeClaim ? esc(`${activeClaim.claimId} (${activeClaim.statusLabel})`) : (snapshot.openHistoricalClaims?.length ? esc(`${snapshot.openHistoricalClaims[0].claimId} (${snapshot.openHistoricalClaims[0].status})`) : (policy?.unlocked ? 'No active claims' : '🔒 Locked until OTP verified'))}</div>
            </div>
            ${snapshot.activeHandoff ? `
              <div style="padding:9px 11px;border-radius:8px;background:${snapshot.activeHandoff.status === 'CONNECTED' ? 'var(--emerald-soft)' : 'var(--amber-soft)'};border:1px solid ${snapshot.activeHandoff.status === 'CONNECTED' ? 'var(--emerald-border)' : 'var(--amber-border)'};font-size:12px;margin-bottom:10px">
                <strong>Specialist Transfer ${esc(snapshot.activeHandoff.handoffId)}:</strong>
                ${snapshot.activeHandoff.status === 'CONNECTED' ? `Connected to ${esc(snapshot.activeHandoff.assignedAgent)}` : 'Pending — a live specialist will join shortly.'}
              </div>
            ` : ''}
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button class="btn btn-primary btn-sm" data-action="go-tab" data-tab="experience">Open Voice Claims for ${esc(session.policyId)} →</button>
              <button class="btn btn-sm" data-action="go-tab" data-tab="tracking">Track My Claims →</button>
            </div>
          </div>
        </section>
      `}
    </div>
  `;
}
