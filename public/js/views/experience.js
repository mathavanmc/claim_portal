export function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtTime(iso) {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return '';
  }
}

function journeyBadgeClass(state) {
  if (state === 'COMPLETED' || state === 'ACTIVE') return 'badge-emerald';
  if (state === 'PENDING') return 'badge-amber';
  if (state === 'NOT_BOOKED') return 'badge-slate';
  if (state === 'INFO_ONLY') return 'badge-blue';
  return 'badge-slate';
}

export function renderExperienceView(ctx) {
  const { authUser, snapshot, scenarios, profiles, voice, demoOtpCode, lastIdempotencyKey } = ctx;
  const isSpec = authUser?.role === 'SPECIALIST';
  const session = snapshot.session;
  const policy = snapshot.policyPublic;
  const activeClaim = snapshot.activeClaim;
  const uploads = snapshot.uploads || [];
  const handoff = snapshot.activeHandoff;
  const activeScenario = scenarios.find((s) => s.id === session.scenarioId) || scenarios[0];

  const correctedFields = new Set((session.corrections || []).map((c) => c.field));
  const f = session.fnol || {};

  const voiceStateLabel =
    voice.state === 'listening' ? 'Listening to your voice…' :
    voice.state === 'speaking' ? 'AI Assistant is speaking (press Interrupt / Esc anytime)' :
    snapshot.faults.asrDown ? 'ASR Speech Fault Active (Typed Fallback Ready)' :
    'Ready for Voice or Text Conversation';

  const journey = activeClaim ? activeClaim.journey : {
    intake: { state: 'PENDING', label: 'Awaiting Confirmation' },
    photos: { state: 'PENDING', label: 'Pending Claim Intake' },
    validation: { state: 'PENDING', label: 'Awaiting Photos' },
    appraisal: { state: 'NOT_BOOKED', label: 'Not Booked Until Confirmed' },
    repairRental: { state: 'INFO_ONLY', label: 'Info Only — Not Booked' },
    updates: { state: 'PENDING', label: 'Starts After FNOL' }
  };

  return `
    ${isSpec ? `
      <!-- Scenario Picker Strip (Specialist Only) -->
      <section class="scenario-strip" aria-label="Demo policy scenarios">
        ${scenarios.map((s) => `
          <button class="scenario-card ${session.scenarioId === s.id ? 'active' : ''}" data-action="select-scenario" data-scenario-id="${esc(s.id)}">
            <div class="scenario-top">
              <span class="badge badge-${esc(s.color)}">Scenario ${esc(s.code)} · ${esc(s.badge)}</span>
              <span class="mono" style="font-size:11px;color:var(--ink-muted)">${esc(s.policyId)}</span>
            </div>
            <div class="scenario-title">${esc(s.title)}</div>
            <div class="scenario-sub">${esc(s.subtitle)}</div>
          </button>
        `).join('')}
      </section>
    ` : ''}

    <div class="exp-grid">
      <!-- LEFT: Voice Stage + Transcript -->
      <div>
        <div class="voice-stage">
          <div class="voice-stage-top">
            <div class="voice-status">
              <span class="voice-dot ${voice.state === 'listening' ? 'listening' : voice.state === 'speaking' ? 'speaking' : snapshot.faults.asrDown ? 'error' : ''}"></span>
              <div>
                <div class="voice-state-label">${esc(voiceStateLabel)}</div>
                <div class="voice-state-sub">
                  Active Profile: <strong>${esc(policy?.policyId || session.policyId)}</strong>
                  · Intent: <strong>${esc(session.intent)}</strong>
                  ${voice.isSttSupported() ? ' · Chrome Web Speech API Ready' : ' · Speech API Unavailable (Text/Scenario Active)'}
                </div>
              </div>
            </div>
            <div style="display:flex;gap:6px;align-items:center">
              ${isSpec ? `
                <select class="input" id="policySwitchSelect" style="background:rgba(255,255,255,0.14);color:#fff;border-color:rgba(255,255,255,0.3);padding:5px 8px;font-size:12px" aria-label="Switch synthetic customer policy">
                  ${profiles.map((p) => `
                    <option value="${esc(p.policyId)}" style="color:#0f2342" ${p.policyId === session.policyId ? 'selected' : ''}>
                      ${esc(p.policyId)} — ${esc(p.name.replace(' (Synthetic)', ''))}
                    </option>
                  `).join('')}
                </select>
              ` : `
                <span class="badge badge-gold" style="padding:5px 10px">My Policy: ${esc(session.policyId)}</span>
              `}
            </div>
          </div>

          <canvas id="waveCanvas" aria-hidden="true"></canvas>

          <div class="voice-controls">
            <button class="btn btn-mic ${voice.state === 'listening' ? 'listening' : ''}" id="btnMic">
              ${voice.state === 'listening' ? '⏹ Stop Listening' : '🎤 Speak to AI'}
            </button>
            <button class="btn btn-interrupt" id="btnInterrupt" title="Stop AI speech immediately & flag next input as an interruption (Esc)">
              ✋ Interrupt / Barge-in
            </button>
            <button class="btn" id="btnRepeat">🔁 Repeat Last</button>
            <button class="btn" id="btnMute">${voice.muted ? '🔇 TTS Muted' : '🔊 Voice On'}</button>
            <button class="btn" id="btnExpCallCare" style="background:#059669;border-color:#34d399">📞 Call Care</button>
            <button class="btn btn-transfer" id="btnTransfer">👤 Transfer to Specialist</button>
          </div>
        </div>

        ${handoff ? `
          <div class="card" style="margin-bottom:14px;border-color:${handoff.status === 'CONNECTED' ? 'var(--emerald-border)' : 'var(--rose-border)'};background:${handoff.status === 'CONNECTED' ? 'var(--emerald-soft)' : 'var(--rose-soft)'}">
            <div class="card-body" style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
              <div>
                <div style="font-weight:700;color:${handoff.status === 'CONNECTED' ? 'var(--emerald)' : 'var(--rose)'}">
                  ${handoff.status === 'CONNECTED'
                    ? `✓ Connected to ${esc(handoff.assignedAgent)} (${esc(handoff.handoffId)})`
                    : `⏳ Transfer Pending — ${esc(handoff.handoffId)} (Specialist has NOT joined yet)`}
                </div>
                <div style="font-size:12px;color:var(--ink-secondary)">
                  Reason: <strong>${esc(handoff.reasonCode)}</strong> · Full summary, policy clauses &amp; transcript attached. Customer does not need to repeat details.
                </div>
              </div>
              ${isSpec ? `
                <button class="btn btn-sm ${handoff.status === 'CONNECTED' ? 'btn-emerald' : 'btn-danger'}" data-action="go-tab" data-tab="specialist">
                  Open Specialist Console →
                </button>
              ` : ''}
            </div>
          </div>
        ` : ''}

        <!-- Scripted Scenario Playhead -->
        ${activeScenario ? `
          <div class="playhead">
            <div class="playhead-label">
              <span>Quick Demo Steps — Scenario ${esc(activeScenario.code)}: ${esc(activeScenario.title)}</span>
              <span>Click any step or speak/type freely below</span>
            </div>
            <div class="playhead-steps">
              ${activeScenario.steps.map((st, idx) => `
                <button class="step-chip ${st.interrupt ? 'interrupt' : ''}" data-action="run-step" data-scenario-id="${esc(activeScenario.id)}" data-step-index="${idx}" title="${esc(st.hint || '')}">
                  ${st.interrupt ? '✋' : `${idx + 1}.`} ${esc(st.label)}
                </button>
              `).join('')}
            </div>
          </div>
        ` : ''}

        <!-- Live Transcript Card -->
        <section class="card" aria-label="Conversation transcript">
          <div class="card-header">
            <h2 class="card-title">Live Voice &amp; Policy Transcript</h2>
            <span class="badge badge-slate">${session.transcript.length} message(s)</span>
          </div>

          <div class="transcript-box" id="transcriptBox">
            ${session.transcript.map((m) => `
              <article class="msg ${m.role === 'user' ? 'msg-user' : 'msg-assistant'} ${m.interrupted ? 'interrupted' : ''}">
                <div class="msg-meta">
                  <span class="msg-role">${m.role === 'user' ? 'Customer' : 'ClaimVoice AI'}</span>
                  ${m.inputMode === 'voice' ? '<span class="badge badge-blue">Voice STT</span>' : ''}
                  ${m.interrupted ? '<span class="badge badge-amber">Barge-in Interruption</span>' : ''}
                  ${m.statusBadge ? `<span class="badge ${m.tag?.includes('FAIL') || m.tag?.includes('ERROR') || m.tag?.includes('HANDOFF') ? 'badge-rose' : m.tag?.includes('AMBIG') || m.tag?.includes('OTP') || m.tag?.includes('CORR') ? 'badge-amber' : 'badge-emerald'}">${esc(m.statusBadge)}</span>` : ''}
                  <span style="margin-left:auto">${fmtTime(m.timestamp)}</span>
                </div>
                <div class="msg-text">${esc(m.text)}</div>

                ${(m.corrections && m.corrections.length) ? `
                  <div>
                    ${m.corrections.map((c) => `
                      <span class="correction-pill">↻ Corrected <code>${esc(c.field)}</code>: ${esc(c.from)} → <strong>${esc(c.to)}</strong></span>
                    `).join('')}
                  </div>
                ` : ''}

                ${(m.evidence && m.evidence.length) ? `
                  <div class="evidence-group">
                    ${m.evidence.map((ev) => `
                      <div class="evidence-card ${ev.ambiguityRisk === 'HIGH' ? 'high-risk' : ''}">
                        <div class="evidence-head">
                          <span>📄 ${esc(ev.clauseId)} · ${esc(ev.title)}</span>
                          <span>
                            <span class="badge ${ev.ambiguityRisk === 'HIGH' ? 'badge-amber' : 'badge-indigo'}">
                              ${ev.ambiguityRisk === 'HIGH' ? 'High Ambiguity' : 'Grounded Excerpt'}
                            </span>
                            <span class="badge badge-slate">Score ${ev.score}</span>
                          </span>
                        </div>
                        <div style="font-size:11px;color:var(--ink-muted);margin-bottom:3px">${esc(ev.section)} · Policy Version ${esc(ev.version)}</div>
                        <div>${esc(ev.text)}</div>
                      </div>
                    `).join('')}
                  </div>
                ` : ''}
              </article>
            `).join('')}
          </div>

          ${(session.consent.status !== 'GRANTED' || !session.auth.otpVerified) ? `
            <div class="step1-gate-banner">
              <div>
                <strong>🔒 Step 1 Required Before Proceeding:</strong>
                <span>
                  Consent: <strong>${session.consent.status === 'GRANTED' ? '✓ Accepted' : esc(session.consent.status)}</strong> ·
                  OTP: <strong>${session.auth.otpVerified ? '✓ Verified' : 'Pending'}</strong>
                </span>
              </div>
              <button type="button" class="btn btn-sm btn-amber" id="btnJumpStep1">Complete Step 1 →</button>
            </div>
          ` : `
            <div class="step1-gate-banner done">
              <span>✓ <strong>Step 1 Complete</strong> — AI Notice acknowledged, Consent granted &amp; OTP verified. You may proceed.</span>
            </div>
          `}

          <form class="composer" id="chatForm">
            <input
              type="text"
              class="input"
              id="chatInput"
              placeholder="${voice.pendingInterruptFlag ? 'Interruption ready — type your correction…' : 'Speak or type naturally (e.g. \"Will insurance cover the bumper?\" or \"Connect me to a human\")'}"
              autocomplete="off"
            />
            <button type="submit" class="btn btn-primary">Send</button>
          </form>
        </section>
      </div>

      <!-- RIGHT RAIL -->
      <aside class="right-rail">
        <!-- 1. Identity & Consent Gate -->
        <section class="card" id="stepOnePanel">
          <div class="card-header">
            <h2 class="card-title">1. Identity, AI Notice &amp; Consent</h2>
            <span class="badge ${session.auth.otpVerified ? 'badge-emerald' : 'badge-amber'}">
              ${session.auth.otpVerified ? 'Verified' : 'Locked'}
            </span>
          </div>
          <div class="card-body">
            <div class="gate-box">
              <div class="gate-row">
                <strong style="font-size:12.5px">Consent Notice (DPDP Rules 2025 Aligned)</strong>
                <span class="badge ${session.consent.status === 'GRANTED' ? 'badge-emerald' : session.consent.status === 'DECLINED' ? 'badge-rose' : 'badge-slate'}">
                  ${esc(session.consent.status)}
                </span>
              </div>
              <div class="gate-desc">
                Assistant identified itself as AI. Allow simulated voice transcription &amp; session processing?
              </div>
              <div style="display:flex;gap:6px">
                <button class="btn btn-sm ${session.consent.status === 'GRANTED' ? 'btn-emerald' : ''}" data-action="set-consent" data-decision="GRANTED">✓ Accept Consent</button>
                <button class="btn btn-sm ${session.consent.status === 'DECLINED' ? 'btn-danger' : ''}" data-action="set-consent" data-decision="DECLINED">✕ Decline</button>
              </div>
            </div>

            <div class="gate-box">
              <div class="gate-row">
                <strong style="font-size:12.5px">Step-up OTP Verification</strong>
                <span class="mono" style="font-size:11px;color:var(--ink-muted)">${esc(policy?.phoneMasked || '')}</span>
              </div>
              <div class="gate-desc">
                Required before revealing deductibles, add-ons, exclusions, or claim history (server enforces <code>403 OTP_REQUIRED</code>).
              </div>
              <div class="otp-row">
                <button class="btn btn-sm btn-primary" id="btnSendOtp">Send OTP</button>
                <input class="input" id="otpInput" maxlength="4" placeholder="4-digit" value="${esc(demoOtpCode || '')}" aria-label="Enter 4-digit OTP" />
                <button class="btn btn-sm btn-emerald" id="btnVerifyOtp" ${session.auth.otpVerified ? 'disabled' : ''}>Verify</button>
              </div>
              ${demoOtpCode && !session.auth.otpVerified ? `
                <div class="sms-preview">
                  [SIMULATED SMS INBOX] Demo OTP for ${esc(policy?.policyId)}: <strong>${esc(demoOtpCode)}</strong>
                </div>
              ` : ''}
            </div>

            ${policy?.unlocked ? `
              <div style="margin-top:8px;padding:9px 10px;border-radius:8px;background:var(--emerald-soft);border:1px solid var(--emerald-border);font-size:12px">
                <div style="font-weight:700;color:var(--emerald);margin-bottom:3px">Unlocked Policy Snapshot · ${esc(policy.policyId)} (${esc(policy.policyVersion)})</div>
                <div><strong>${esc(policy.customerName)}</strong> · ${esc(policy.vehicle)}</div>
                <div style="margin-top:3px">
                  Deductible: <strong>₹${policy.structured.compulsoryDeductible.toLocaleString('en-IN')} compulsory</strong>${policy.structured.voluntaryDeductible ? ` + ₹${policy.structured.voluntaryDeductible.toLocaleString('en-IN')} voluntary` : ''}
                  · Engine Protect: <strong>${policy.structured.addons.find((a) => a.code === 'ENGINE_PROTECT')?.active ? 'Active' : 'NOT Active'}</strong>
                </div>
                <div style="margin-top:2px">Claim History: <strong>${policy.claimHistory.length ? policy.claimHistory.map((c) => `${esc(c.claimId)} (${esc(c.status)})`).join(', ') : 'No prior claims'}</strong></div>
              </div>
            ` : `
              <div style="margin-top:8px;font-size:11.5px;color:var(--ink-muted)">
                🔒 Policy-specific deductibles, add-ons, and claim history are masked until OTP verification succeeds.
              </div>
            `}
          </div>
        </section>

        <!-- 2. Live FNOL Intake Record -->
        <section class="card">
          <div class="card-header">
            <h2 class="card-title">2. FNOL Claim Intake Record</h2>
            <span class="badge ${activeClaim ? 'badge-emerald' : 'badge-slate'}">
              ${activeClaim ? esc(activeClaim.claimId) : 'Draft'}
            </span>
          </div>
          <div class="card-body">
            <div class="kv-grid">
              <div class="kv-label">Policy ID</div>
              <div class="kv-val mono">${esc(f.policyId || session.policyId)}</div>

              <div class="kv-label">Incident Date</div>
              <div class="kv-val ${!f.incidentDate ? 'empty' : ''} ${correctedFields.has('incidentDate') ? 'corrected' : ''}">
                ${esc(f.incidentDate || 'Not captured yet')}
              </div>

              <div class="kv-label">Incident Time</div>
              <div class="kv-val ${!f.incidentTime ? 'empty' : ''} ${correctedFields.has('incidentTime') ? 'corrected' : ''}">
                ${esc(f.incidentTime || 'Not captured yet')} ${correctedFields.has('incidentTime') ? ' (corrected)' : ''}
              </div>

              <div class="kv-label">Location</div>
              <div class="kv-val ${!f.location ? 'empty' : ''} ${correctedFields.has('location') ? 'corrected' : ''}">
                ${esc(f.location || 'Not captured yet')}
              </div>

              <div class="kv-label">Incident Type</div>
              <div class="kv-val ${!f.incidentType ? 'empty' : ''}">${esc(f.incidentType || 'Not captured yet')}</div>

              <div class="kv-label">Damage Parts</div>
              <div class="kv-val ${!(f.vehicleDamage && f.vehicleDamage.length) ? 'empty' : ''}">
                ${f.vehicleDamage && f.vehicleDamage.length ? esc(f.vehicleDamage.join(', ')) : 'Not captured yet'}
              </div>

              <div class="kv-label">Injuries</div>
              <div class="kv-val ${f.injuriesReported === null ? 'empty' : ''}">
                ${f.injuriesReported === null ? 'Pending safety check' : (f.injuriesReported ? '⚠️ Yes (Emergency Guidance)' : 'No injuries reported')}
              </div>

              <div class="kv-label">3rd Party</div>
              <div class="kv-val ${f.thirdPartyInvolved === null ? 'empty' : ''}">
                ${f.thirdPartyInvolved === null ? 'To be confirmed' : (f.thirdPartyInvolved ? 'Yes' : 'No')}
              </div>

              <div class="kv-label">Water Risk</div>
              <div class="kv-val">
                ${f.waterIngressSuspected ? '<span class="badge badge-amber">Suspected — Review Clause</span>' : 'None reported'}
              </div>
            </div>

            <div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:12px">
              <button class="btn btn-sm btn-primary" id="btnSubmitFnol">
                ${activeClaim ? 'Submit Again (Test Idempotency)' : 'Submit FNOL Intake API'}
              </button>
              ${lastIdempotencyKey ? `<span class="mono" style="font-size:10.5px;color:var(--ink-muted);align-self:center">Key: ${esc(lastIdempotencyKey.slice(0, 22))}…</span>` : ''}
            </div>
          </div>
        </section>

        <!-- 3. Connected Customer Journey -->
        <section class="card">
          <div class="card-header">
            <h2 class="card-title">3. Connected Claim Journey</h2>
            <span class="badge badge-sim">Simulated Status</span>
          </div>
          <div class="card-body">
            <div class="journey-list">
              <div class="journey-item">
                <div>
                  <div class="journey-name">Claim Intake (FNOL)</div>
                  <div class="journey-note">${esc(journey.intake.label)}</div>
                </div>
                <span class="badge ${journeyBadgeClass(journey.intake.state)}">${esc(journey.intake.state)}</span>
              </div>

              <div class="journey-item">
                <div>
                  <div class="journey-name">Photo Submission</div>
                  <div class="journey-note">${esc(journey.photos.label)}</div>
                </div>
                <span class="badge ${journeyBadgeClass(journey.photos.state)}">${esc(journey.photos.state)}</span>
              </div>

              <div class="journey-item">
                <div>
                  <div class="journey-name">Photo Validation</div>
                  <div class="journey-note">${esc(journey.validation.label)}</div>
                </div>
                <span class="badge ${journeyBadgeClass(journey.validation.state)}">${esc(journey.validation.state)}</span>
              </div>

              <div class="journey-item">
                <div>
                  <div class="journey-name">Appraisal / Inspection</div>
                  <div class="journey-note">${esc(journey.appraisal.label)}</div>
                </div>
                <span class="badge ${journeyBadgeClass(journey.appraisal.state)}">NOT BOOKED</span>
              </div>

              <div class="journey-item">
                <div>
                  <div class="journey-name">Repair &amp; Rental Network</div>
                  <div class="journey-note">${esc(journey.repairRental.label)}</div>
                </div>
                <span class="badge ${journeyBadgeClass(journey.repairRental.state)}">INFO ONLY</span>
              </div>
            </div>

            ${activeClaim ? `
              <div class="upload-sim">
                <div style="font-size:12px;font-weight:700;color:var(--ink)">Simulated Secure Photo Upload (${esc(activeClaim.claimId)})</div>
                <div style="font-size:11px;color:var(--ink-muted)">Test valid vehicle photos or an unsupported file format (or toggle Upload Fault in D2).</div>
                <div class="upload-actions">
                  <button class="btn btn-sm btn-emerald" id="btnUploadValid">+ Upload 2 Valid JPGs</button>
                  <button class="btn btn-sm" id="btnUploadBad">+ Test Bad File (.exe)</button>
                </div>
                ${uploads.map((u) => `
                  <div class="uploaded-file">
                    <span>${esc(u.name)} <span style="color:var(--ink-muted)">(${esc(u.view)})</span></span>
                    <span class="badge ${u.status === 'VALIDATED_SIMULATED' ? 'badge-emerald' : 'badge-amber'}">
                      ${u.status === 'VALIDATED_SIMULATED' ? 'Validated' : 'Flagged'}
                    </span>
                  </div>
                `).join('')}
              </div>
            ` : `
              <div style="margin-top:10px;font-size:11.5px;color:var(--ink-muted)">
                Register FNOL claim intake first to enable the simulated photo upload link and live validation tracker.
              </div>
            `}
          </div>
        </section>
      </aside>
    </div>
  `;
}
