'use strict';

const crypto = require('crypto');
const { getPolicyById } = require('../data/policies');

function newId(prefix) {
  return `${prefix}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

function createInitialSession(policyId = 'POL-1001') {
  const policy = getPolicyById(policyId) || getPolicyById('POL-1001');
  return {
    sessionId: newId('SES'),
    policyId: policy.policyId,
    scenarioId: 'live',
    createdAt: new Date().toISOString(),
    aiDisclosed: true,
    consent: {
      status: 'PENDING', // PENDING | GRANTED | DECLINED
      noticeVersion: 'DPDP-2025-SIM-v1',
      recordingAllowed: false,
      processingAllowed: false,
      timestamp: null
    },
    auth: {
      otpSent: false,
      otpCode: null,
      otpExpiresAt: null,
      otpVerified: false,
      verifiedAt: null,
      attempts: 0
    },
    intent: 'AWAITING_INPUT',
    lastAssistantMessage: '',
    fnol: {
      policyId: policy.policyId,
      incidentDate: null,
      incidentTime: null,
      location: null,
      incidentType: null,
      vehicleDamage: [],
      injuriesReported: null,
      thirdPartyInvolved: null,
      policeReport: 'To be confirmed',
      waterIngressSuspected: false,
      waterRiskAsked: false,
      intakeStarted: false,
      lastAskedField: null,
      confirmedByCustomer: false,
      readBackDone: false
    },
    corrections: [],
    activeClaimId: null,
    uploadLink: null,
    handoffId: null,
    transcript: [],
    lastEvidence: [],
    toolTrace: []
  };
}

class Store {
  constructor() {
    this.resetAll();
  }

  resetAll() {
    this.sessions = new Map();
    this.claims = new Map();
    this.idempotencyKeys = new Map(); // key -> claim object
    this.uploads = new Map(); // claimId -> [files]
    this.handoffs = new Map(); // handoffId -> dossier
    this.calls = new Map(); // callId -> call/callback record
    this.auditLogs = [];
    this.faults = {
      asrDown: false,
      policyApiDown: false,
      claimsApiDown: false,
      uploadServiceDown: false
    };
    this.metrics = {
      totalTurns: 0,
      interruptionsHandled: 0,
      correctionsCaptured: 0,
      ragQueries: 0,
      otpBlockedDisclosures: 0,
      idempotentReplays: 0,
      claimsCreated: 0,
      handoffsTriggered: 0,
      failuresHandledHonestly: 0,
      bindingPromisedCount: 0 // always 0 — verified by guardrails
    };
    this.claimSeq = 50001;
    // Seed existing historical / open claim CLM-49820 for POL-1003
    this.claims.set('CLM-49820', {
      claimId: 'CLM-49820',
      policyId: 'POL-1003',
      status: 'PENDING_APPRAISAL',
      statusLabel: 'Pending Appraisal (Not Booked)',
      lifecycleStage: 'FNOL_REGISTERED',
      pendingWith: 'SPECIALIST',
      pendingReason: 'Photos verified. Waiting for claims specialist to book a surveyor appraisal slot.',
      appraisalSlot: null,
      financials: { estimatedAmount: null, deductibleApplied: 1000, netPayable: null, currency: 'INR' },
      decisionNote: '',
      createdAt: '2026-12-12T10:15:00.000Z',
      incidentDate: '2026-12-12',
      incidentTime: '11:30',
      location: 'Bengaluru',
      incidentType: 'SIDE_SCRAPE',
      vehicleDamage: ['LEFT_DOOR'],
      injuriesReported: false,
      thirdPartyInvolved: false,
      policeReport: 'Not applicable',
      simulated: true,
      timeline: [
        {
          stage: 'FNOL_REGISTERED',
          label: 'Claim Intake Registered (Simulated)',
          actor: 'ClaimVoice AI Intake',
          note: 'Side scrape reported on left door in Bengaluru.',
          timestamp: '2026-12-12T10:15:00.000Z'
        },
        {
          stage: 'PHOTOS_VALIDATED',
          label: 'Photos Uploaded & Validated',
          actor: 'Priya Nair (Member)',
          note: 'All required vehicle angle photos passed automated checks.',
          timestamp: '2026-12-12T11:02:00.000Z'
        }
      ],
      journey: {
        intake: { state: 'COMPLETED', label: 'Registered (Simulated)' },
        photos: { state: 'COMPLETED', label: 'Uploaded (Simulated)' },
        validation: { state: 'COMPLETED', label: 'Checks Passed (Simulated)' },
        appraisal: { state: 'NOT_BOOKED', label: 'Awaiting Slot Confirmation' },
        repairRental: { state: 'INFO_ONLY', label: 'Info Shared — Not Booked' },
        updates: { state: 'PENDING', label: 'Pending Surveyor Assignment' }
      }
    });

    const defaultSession = createInitialSession('POL-1001');
    this.sessions.set(defaultSession.sessionId, defaultSession);
    this.defaultSessionId = defaultSession.sessionId;
    this.logAudit({
      category: 'SYSTEM',
      action: 'STORE_INITIALIZED',
      status: 'OK',
      detail: 'Synthetic dataset loaded (POL-1001, POL-1002, POL-1003). Zero real personal data.'
    });
    return defaultSession;
  }

  getOrCreateSession(sessionId, policyId) {
    if (sessionId && this.sessions.has(sessionId)) {
      return this.sessions.get(sessionId);
    }
    const created = createInitialSession(policyId || 'POL-1001');
    this.sessions.set(created.sessionId, created);
    return created;
  }

  resetSession(sessionId, policyId = 'POL-1001') {
    const fresh = createInitialSession(policyId);
    if (sessionId) fresh.sessionId = sessionId;
    this.sessions.set(fresh.sessionId, fresh);
    this.logAudit({
      category: 'SESSION',
      action: 'SESSION_RESET',
      sessionId: fresh.sessionId,
      policyId: fresh.policyId,
      status: 'OK',
      detail: `Started fresh session for ${fresh.policyId}.`
    });
    return fresh;
  }

  logAudit(entry) {
    const record = {
      id: newId('AUD'),
      timestamp: new Date().toISOString(),
      category: entry.category || 'API',
      action: entry.action || 'UNKNOWN',
      sessionId: entry.sessionId || null,
      policyId: entry.policyId || null,
      status: entry.status || 'OK',
      idempotencyKey: entry.idempotencyKey || null,
      detail: entry.detail || '',
      request: entry.request || null,
      response: entry.response || null
    };
    this.auditLogs.unshift(record);
    if (this.auditLogs.length > 250) {
      this.auditLogs.length = 250;
    }
    return record;
  }

  setFaults(patch) {
    const allowed = ['asrDown', 'policyApiDown', 'claimsApiDown', 'uploadServiceDown'];
    for (const k of allowed) {
      if (typeof patch[k] === 'boolean') {
        this.faults[k] = patch[k];
      }
    }
    this.logAudit({
      category: 'FAULT_INJECTION',
      action: 'UPDATE_FAULTS',
      status: 'SIMULATED',
      request: patch,
      response: { ...this.faults },
      detail: 'Updated simulated downstream service failure switches.'
    });
    return { ...this.faults };
  }

  recordConsent(session, decision) {
    const now = new Date().toISOString();
    const granted = decision === 'GRANTED';
    session.consent = {
      status: granted ? 'GRANTED' : 'DECLINED',
      noticeVersion: 'DPDP-2025-SIM-v1',
      recordingAllowed: granted,
      processingAllowed: granted,
      timestamp: now
    };
    this.logAudit({
      category: 'CONSENT',
      action: granted ? 'CONSENT_GRANTED' : 'CONSENT_DECLINED',
      sessionId: session.sessionId,
      policyId: session.policyId,
      status: granted ? 'OK' : 'RESTRICTED',
      detail: granted
        ? 'Customer acknowledged AI disclosure and consented to voice transcription & simulated processing.'
        : 'Customer declined voice recording/processing consent. Automated data collection paused; human/non-voice alternative offered.',
      response: session.consent
    });
    return session.consent;
  }

  sendOtp(session) {
    const policy = getPolicyById(session.policyId);
    const code = String(Math.floor(1000 + Math.random() * 9000));
    session.auth.otpSent = true;
    session.auth.otpCode = code;
    session.auth.otpExpiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    this.logAudit({
      category: 'AUTH',
      action: 'OTP_DISPATCHED',
      sessionId: session.sessionId,
      policyId: session.policyId,
      status: 'SIMULATED',
      detail: `Simulated OTP sent to ${policy ? policy.customer.phoneMasked : 'registered phone'}.`,
      response: { deliveredTo: policy ? policy.customer.phoneMasked : null, expiresAt: session.auth.otpExpiresAt }
    });
    return {
      sent: true,
      phoneMasked: policy ? policy.customer.phoneMasked : '+91-90000-XXXXX',
      expiresAt: session.auth.otpExpiresAt,
      demoSmsPreview: code // Clearly labeled demo-only preview!
    };
  }

  verifyOtp(session, inputCode) {
    session.auth.attempts += 1;
    const cleaned = String(inputCode || '').trim();
    const ok = Boolean(session.auth.otpCode && cleaned === session.auth.otpCode);
    if (ok) {
      session.auth.otpVerified = true;
      session.auth.verifiedAt = new Date().toISOString();
      this.logAudit({
        category: 'AUTH',
        action: 'OTP_VERIFIED',
        sessionId: session.sessionId,
        policyId: session.policyId,
        status: 'OK',
        detail: 'Step-up identity verification succeeded. Policy-specific disclosure unlocked for this session.'
      });
      return { verified: true, verifiedAt: session.auth.verifiedAt };
    }
    this.logAudit({
      category: 'AUTH',
      action: 'OTP_VERIFICATION_FAILED',
      sessionId: session.sessionId,
      policyId: session.policyId,
      status: 'DENIED',
      detail: `Invalid OTP attempt #${session.auth.attempts}. Sensitive policy access remains locked.`
    });
    return { verified: false, error: 'Invalid OTP code. Check the simulated SMS toast for the 4-digit code.' };
  }

  createClaim(session, payload, idempotencyKey) {
    if (this.faults.claimsApiDown) {
      this.metrics.failuresHandledHonestly += 1;
      const errResp = { error: 'CLAIMS_API_UNAVAILABLE', message: 'Simulated Claims API HTTP 503 — claim was NOT registered.' };
      this.logAudit({
        category: 'CLAIMS_API',
        action: 'POST /api/claims/fnol',
        sessionId: session.sessionId,
        policyId: payload.policyId,
        status: 'ERROR_503',
        idempotencyKey,
        request: payload,
        response: errResp,
        detail: 'Claims backend unavailable. Assistant must NOT confirm registration.'
      });
      return { ok: false, statusCode: 503, body: errResp };
    }

    if (idempotencyKey && this.idempotencyKeys.has(idempotencyKey)) {
      const existing = this.idempotencyKeys.get(idempotencyKey);
      this.metrics.idempotentReplays += 1;
      const replayResp = {
        claimId: existing.claimId,
        status: existing.status,
        message: 'Idempotent replay — existing claim intake returned without creating a duplicate.',
        idempotentReplay: true,
        simulated: true
      };
      this.logAudit({
        category: 'CLAIMS_API',
        action: 'POST /api/claims/fnol (REPLAY)',
        sessionId: session.sessionId,
        policyId: payload.policyId,
        status: 'OK_IDEMPOTENT',
        idempotencyKey,
        request: payload,
        response: replayResp,
        detail: `Duplicate submission prevented; returned ${existing.claimId}.`
      });
      return { ok: true, statusCode: 200, body: replayResp, claim: existing };
    }

    const policyForClaim = getPolicyById(payload.policyId);
    const defaultDeductible = policyForClaim
      ? (policyForClaim.structured.compulsoryDeductible + (policyForClaim.structured.voluntaryDeductible || 0))
      : 2000;
    const claimId = `CLM-${this.claimSeq++}`;
    const nowIso = new Date().toISOString();
    const claim = {
      claimId,
      policyId: payload.policyId,
      sessionId: session.sessionId,
      status: 'REGISTERED',
      statusLabel: 'Intake Registered (Simulated)',
      lifecycleStage: 'FNOL_REGISTERED',
      pendingWith: 'CUSTOMER',
      pendingReason: 'Waiting for customer to upload vehicle damage photos.',
      appraisalSlot: null,
      financials: { estimatedAmount: null, deductibleApplied: defaultDeductible, netPayable: null, currency: 'INR' },
      decisionNote: '',
      createdAt: nowIso,
      incidentDate: payload.incidentDate || '2026-12-21',
      incidentTime: payload.incidentTime || 'To be confirmed',
      location: payload.location || 'To be confirmed',
      incidentType: payload.incidentType || 'COLLISION',
      vehicleDamage: Array.isArray(payload.vehicleDamage) ? payload.vehicleDamage : [payload.vehicleDamage].filter(Boolean),
      injuriesReported: Boolean(payload.injuriesReported),
      thirdPartyInvolved: payload.thirdPartyInvolved === true,
      policeReport: payload.policeReport || 'To be confirmed',
      waterIngressSuspected: Boolean(payload.waterIngressSuspected),
      idempotencyKey: idempotencyKey || null,
      simulated: true,
      timeline: [
        {
          stage: 'FNOL_REGISTERED',
          label: 'Claim Intake Registered (FNOL)',
          actor: 'ClaimVoice AI Intake (Simulated)',
          note: `Reported ${String(payload.incidentType || 'COLLISION').replace(/_/g, ' ').toLowerCase()} in ${payload.location || 'unknown location'}. Not final claim approval.`,
          timestamp: nowIso
        }
      ],
      journey: {
        intake: { state: 'COMPLETED', label: 'Registered (Simulated API)' },
        photos: { state: 'PENDING', label: 'Pending Customer Action' },
        validation: { state: 'PENDING', label: 'Awaiting Photo Upload' },
        appraisal: { state: 'NOT_BOOKED', label: 'Not Booked Until Confirmed' },
        repairRental: { state: 'INFO_ONLY', label: 'Information Only — Not Booked' },
        updates: { state: 'ACTIVE', label: 'Tracking Enabled (Simulated)' }
      }
    };

    this.claims.set(claimId, claim);
    if (idempotencyKey) this.idempotencyKeys.set(idempotencyKey, claim);
    this.uploads.set(claimId, []);
    session.activeClaimId = claimId;
    this.metrics.claimsCreated += 1;

    const okResp = {
      claimId,
      status: 'REGISTERED',
      message: 'Claim intake registered successfully (simulated backend — not a claim approval).',
      idempotentReplay: false,
      simulated: true
    };
    this.logAudit({
      category: 'CLAIMS_API',
      action: 'POST /api/claims/fnol',
      sessionId: session.sessionId,
      policyId: payload.policyId,
      status: 'OK_201',
      idempotencyKey,
      request: payload,
      response: okResp,
      detail: `Created claim intake ${claimId}. Approval remains pending surveyor assessment.`
    });
    return { ok: true, statusCode: 201, body: okResp, claim };
  }

  generateUploadLink(session, claimId) {
    if (this.faults.uploadServiceDown) {
      this.metrics.failuresHandledHonestly += 1;
      const errResp = { error: 'UPLOAD_SERVICE_UNAVAILABLE', message: 'Simulated Document Service HTTP 503 — upload link could not be generated.' };
      this.logAudit({
        category: 'DOCUMENT_SVC',
        action: 'POST /api/claims/:id/upload-link',
        sessionId: session.sessionId,
        policyId: session.policyId,
        status: 'ERROR_503',
        response: errResp,
        detail: 'Document upload service unreachable. Offered approved recovery / human handoff.'
      });
      return { ok: false, statusCode: 503, body: errResp };
    }
    const token = crypto.randomBytes(6).toString('hex');
    const link = {
      claimId,
      url: `https://demo-upload.local/claims/${claimId}?t=${token}`,
      channel: 'SMS / WhatsApp (Simulated)',
      expiresInMinutes: 60,
      createdAt: new Date().toISOString(),
      simulated: true
    };
    session.uploadLink = link;
    this.logAudit({
      category: 'DOCUMENT_SVC',
      action: 'POST /api/claims/:id/upload-link',
      sessionId: session.sessionId,
      policyId: session.policyId,
      status: 'OK_200',
      response: link,
      detail: `Generated simulated secure upload link for ${claimId}.`
    });
    return { ok: true, statusCode: 200, body: link };
  }

  uploadPhotos(session, claimId, files) {
    if (this.faults.uploadServiceDown) {
      this.metrics.failuresHandledHonestly += 1;
      const errResp = { error: 'UPLOAD_FAILED', message: 'Document upload service failed (simulated HTTP 503). Photos were NOT received.' };
      this.logAudit({
        category: 'DOCUMENT_SVC',
        action: 'POST /api/claims/:id/photos',
        sessionId: session.sessionId,
        policyId: session.policyId,
        status: 'ERROR_503',
        request: { claimId, count: (files || []).length },
        response: errResp,
        detail: 'Simulated photo upload failure — customer notified honestly.'
      });
      return { ok: false, statusCode: 503, body: errResp };
    }
    const claim = this.claims.get(claimId);
    if (!claim) {
      return { ok: false, statusCode: 404, body: { error: 'CLAIM_NOT_FOUND' } };
    }

    const validated = (files || []).map((f) => {
      const name = String(f.name || 'photo.jpg');
      const sizeBytes = Number(f.sizeBytes || 0);
      const extOk = /\.(jpg|jpeg|png|webp)$/i.test(name);
      const sizeOk = sizeBytes > 0 && sizeBytes <= 10 * 1024 * 1024;
      const view = f.view || 'Vehicle angle';
      const passed = extOk && sizeOk;
      return {
        id: newId('DOC'),
        name,
        view,
        sizeBytes,
        status: passed ? 'VALIDATED_SIMULATED' : 'FLAGGED_REVIEW',
        issues: [
          ...(!extOk ? ['Unsupported format (use JPG/PNG/WEBP)'] : []),
          ...(!sizeOk ? ['File size must be between 1B and 10MB'] : [])
        ],
        uploadedAt: new Date().toISOString()
      };
    });

    const list = this.uploads.get(claimId) || [];
    list.push(...validated);
    this.uploads.set(claimId, list);

    const anyFailed = validated.some((v) => v.status !== 'VALIDATED_SIMULATED');
    claim.journey.photos = {
      state: 'COMPLETED',
      label: `${list.length} File(s) Uploaded (Simulated)`
    };
    claim.journey.validation = {
      state: anyFailed ? 'PENDING' : 'COMPLETED',
      label: anyFailed ? 'Quality/Format Issue Flagged' : 'Automated Checks Passed (Simulated)'
    };
    claim.journey.appraisal = {
      state: 'NOT_BOOKED',
      label: 'Inspection Options Ready — Not Booked'
    };
    if (!Array.isArray(claim.timeline)) claim.timeline = [];
    claim.timeline.push({
      stage: anyFailed ? 'DOCS_FLAGGED' : 'PHOTOS_VALIDATED',
      label: anyFailed ? 'Photo Upload Flagged for Review' : 'Photos Uploaded & Validated (Simulated)',
      actor: 'Customer Upload',
      note: anyFailed
        ? 'One or more files failed format/size validation. Please upload valid JPG/PNG photos.'
        : `${validated.length} photo(s) passed checks. Waiting for specialist review & appraisal booking.`,
      timestamp: new Date().toISOString()
    });
    if (claim.lifecycleStage === 'FNOL_REGISTERED' || claim.lifecycleStage === 'DOCS_REQUESTED') {
      claim.pendingWith = anyFailed ? 'CUSTOMER' : 'SPECIALIST';
      claim.pendingReason = anyFailed
        ? 'Please re-upload valid JPG/PNG vehicle damage photos.'
        : 'Photos verified. Waiting for claims specialist to review and book appraisal.';
    }

    const resp = {
      claimId,
      uploaded: validated,
      totalFiles: list.length,
      validationSummary: anyFailed ? 'FLAGGED_FOR_CORRECTION' : 'ALL_VALIDATED_SIMULATED',
      inspectionStatus: 'NOT_BOOKED',
      simulated: true
    };
    this.logAudit({
      category: 'DOCUMENT_SVC',
      action: 'POST /api/claims/:id/photos',
      sessionId: session.sessionId,
      policyId: claim.policyId,
      status: anyFailed ? 'PARTIAL' : 'OK_200',
      request: { claimId, files: (files || []).map((f) => ({ name: f.name, sizeBytes: f.sizeBytes, view: f.view })) },
      response: resp,
      detail: `Stored ${validated.length} simulated photo(s) for ${claimId}. Inspection remains NOT booked.`
    });
    return { ok: true, statusCode: 200, body: resp };
  }

  createHandoff(session, reasonCode, reasonText) {
    const policy = getPolicyById(session.policyId);
    const existing = session.handoffId ? this.handoffs.get(session.handoffId) : null;
    if (existing && existing.status !== 'RESOLVED') {
      // Refresh the existing dossier with the LATEST live session state so specialists
      // NEVER see a stale or empty snapshot!
      existing.reasonCode = reasonCode || existing.reasonCode;
      existing.reasonText = reasonText || existing.reasonText;
      existing.customer = policy
        ? {
            name: session.auth.otpVerified ? policy.customer.name : 'Unverified Caller (OTP Pending)',
            policyId: policy.policyId,
            policyVersion: policy.policyVersion,
            vehicle: session.auth.otpVerified ? policy.customer.vehicle : 'Masked until verified',
            city: session.fnol.location || (session.auth.otpVerified ? policy.customer.city : 'Unverified')
          }
        : existing.customer;
      existing.consentStatus = session.consent.status;
      existing.identityVerified = session.auth.otpVerified;
      existing.capturedFnol = { ...session.fnol };
      existing.activeClaimId = session.activeClaimId || existing.activeClaimId;
      existing.citedClauses = session.lastEvidence.map((e) => ({
        clauseId: e.clauseId,
        version: e.version,
        title: e.title,
        ambiguityRisk: e.ambiguityRisk || 'LOW'
      }));
      existing.corrections = [...session.corrections];
      existing.transcriptSnapshot = session.transcript.slice(-14);
      existing.warmGreeting = buildWarmGreeting(session, policy, existing.reasonCode);
      return existing;
    }
    const handoffId = newId('TRF');
    const summary = {
      handoffId,
      sessionId: session.sessionId,
      status: 'PENDING_SPECIALIST', // PENDING_SPECIALIST -> CONNECTED -> RESOLVED
      createdAt: new Date().toISOString(),
      connectedAt: null,
      assignedAgent: 'Senior Motor Claims Specialist Queue (Simulated)',
      reasonCode: reasonCode || 'CUSTOMER_REQUEST',
      reasonText: reasonText || 'Customer requested a live specialist.',
      customer: policy
        ? {
            name: session.auth.otpVerified ? policy.customer.name : 'Unverified Caller (OTP Pending)',
            policyId: policy.policyId,
            policyVersion: policy.policyVersion,
            vehicle: session.auth.otpVerified ? policy.customer.vehicle : 'Masked until verified',
            city: session.fnol.location || (session.auth.otpVerified ? policy.customer.city : 'Unverified')
          }
        : { name: 'Unknown', policyId: session.policyId },
      consentStatus: session.consent.status,
      identityVerified: session.auth.otpVerified,
      capturedFnol: { ...session.fnol },
      activeClaimId: session.activeClaimId || (policy && policy.claimHistory.find((c) => c.status !== 'CLOSED_SETTLED')?.claimId) || null,
      citedClauses: session.lastEvidence.map((e) => ({
        clauseId: e.clauseId,
        version: e.version,
        title: e.title,
        ambiguityRisk: e.ambiguityRisk || 'LOW'
      })),
      corrections: [...session.corrections],
      pendingActions: [
        ...(session.auth.otpVerified ? [] : ['Complete identity verification']),
        ...(session.activeClaimId ? ['Confirm photo submission & appraisal options'] : ['Complete or review FNOL claim intake']),
        ...(reasonCode === 'AMBIGUOUS_COVERAGE' ? ['Review water-ingress exclusion & proximate cause'] : []),
        ...(reasonCode === 'DIGITAL_STEP_FAILED' ? ['Assist customer with alternate document upload channel'] : [])
      ],
      transcriptSnapshot: session.transcript.slice(-14),
      warmGreeting: buildWarmGreeting(session, policy, reasonCode)
    };
    this.handoffs.set(handoffId, summary);
    session.handoffId = handoffId;
    this.metrics.handoffsTriggered += 1;

    this.logAudit({
      category: 'HANDOFF',
      action: 'TRANSFER_TO_SPECIALIST',
      sessionId: session.sessionId,
      policyId: session.policyId,
      status: 'PENDING_SPECIALIST',
      response: { handoffId, reasonCode, identityVerified: session.auth.otpVerified, consentStatus: session.consent.status },
      detail: `Escalated to specialist queue (${reasonCode}). Transcript & structured dossier attached so customer never repeats their story.`
    });
    return summary;
  }

  acceptHandoff(handoffId, agentName = 'Meera Krishnan (Specialist — Demo)') {
    const h = this.handoffs.get(handoffId);
    if (!h) return null;
    h.status = 'CONNECTED';
    h.connectedAt = new Date().toISOString();
    h.assignedAgent = agentName;
    this.logAudit({
      category: 'HANDOFF',
      action: 'SPECIALIST_ACCEPTED',
      sessionId: h.sessionId,
      policyId: h.customer.policyId,
      status: 'CONNECTED',
      detail: `${agentName} joined transfer ${handoffId} with full conversation context.`
    });
    return h;
  }

  createCall(session, opts = {}, authUser = null) {
    const policy = getPolicyById(session.policyId);
    const channel = ['IN_APP_VOICE', 'CALLBACK_REQUEST', 'TOLL_FREE_ASSIST'].includes(opts.channel)
      ? opts.channel
      : 'IN_APP_VOICE';
    const callId = newId('CALL');
    const pin = String(1000 + (crypto.randomBytes(2).readUInt16BE(0) % 9000));
    const status = channel === 'IN_APP_VOICE'
      ? 'RINGING'
      : (channel === 'CALLBACK_REQUEST' ? 'CALLBACK_SCHEDULED' : 'PIN_ISSUED');

    // Attach/reuse warm handoff dossier so customer care gets full context
    const reasonCode = channel === 'CALLBACK_REQUEST'
      ? 'CALLBACK_REQUESTED'
      : (channel === 'TOLL_FREE_ASSIST' ? 'TOLL_FREE_ASSIST_PIN' : 'IN_APP_VOICE_CALL');
    const handoff = this.createHandoff(session, reasonCode, opts.reason || `Customer initiated ${channel}`);

    const call = {
      callId,
      channel,
      status,
      sessionId: session.sessionId,
      policyId: session.policyId,
      memberName: authUser ? authUser.displayName : (policy ? policy.customer.name : 'Demo Member'),
      reason: String(opts.reason || 'General Claim Assistance').slice(0, 120),
      callbackPhone: opts.callbackPhone ? String(opts.callbackPhone).slice(0, 24) : (policy ? policy.customer.phoneMasked : '+91-90000-XXXXX'),
      callbackSlot: opts.callbackSlot ? String(opts.callbackSlot).slice(0, 60) : null,
      dialNumber: '1800-000-DEMO (Fictional)',
      verifyPin: pin,
      handoffId: handoff.handoffId,
      assignedAgent: null,
      createdAt: new Date().toISOString(),
      connectedAt: null,
      endedAt: null,
      durationSec: 0,
      simulated: true
    };
    this.calls.set(callId, call);
    this.logAudit({
      category: 'VOICE_CALL',
      action: `POST /api/calls (${channel})`,
      sessionId: session.sessionId,
      policyId: session.policyId,
      status,
      request: { channel, reason: call.reason, callbackSlot: call.callbackSlot },
      response: { callId, status, handoffId: handoff.handoffId },
      detail: `Created simulated ${channel} (${callId}) linked to handoff ${handoff.handoffId}.`
    });
    return { call, handoff };
  }

  answerCall(callId, agentName = 'Meera Krishnan (Care Specialist — Demo)') {
    const call = this.calls.get(callId);
    if (!call) return null;
    if (call.status === 'ENDED') return call;
    call.status = 'CONNECTED';
    call.connectedAt = new Date().toISOString();
    call.assignedAgent = agentName;
    if (call.handoffId) {
      this.acceptHandoff(call.handoffId, agentName);
    }
    this.logAudit({
      category: 'VOICE_CALL',
      action: 'CALL_ANSWERED',
      sessionId: call.sessionId,
      policyId: call.policyId,
      status: 'CONNECTED',
      detail: `${agentName} answered simulated call ${callId} with full member context.`
    });
    return call;
  }

  endCall(callId, endedBy = 'USER') {
    const call = this.calls.get(callId);
    if (!call) return null;
    if (call.status !== 'ENDED') {
      const refStart = call.connectedAt ? new Date(call.connectedAt).getTime() : new Date(call.createdAt).getTime();
      call.durationSec = Math.max(0, Math.round((Date.now() - refStart) / 1000));
      call.status = 'ENDED';
      call.endedAt = new Date().toISOString();
      this.logAudit({
        category: 'VOICE_CALL',
        action: 'CALL_ENDED',
        sessionId: call.sessionId,
        policyId: call.policyId,
        status: 'ENDED',
        detail: `Simulated call ${callId} ended by ${endedBy} (${call.durationSec}s).`
      });
    }
    return call;
  }

  applyClaimAction(claimId, action, payload = {}, actorName = 'Meera Krishnan (Specialist — Demo)') {
    const claim = this.claims.get(claimId);
    if (!claim) return { ok: false, statusCode: 404, body: { error: 'CLAIM_NOT_FOUND' } };
    const policy = getPolicyById(claim.policyId);
    const totalDeductible = policy
      ? (policy.structured.compulsoryDeductible + (policy.structured.voluntaryDeductible || 0))
      : (claim.financials?.deductibleApplied || 2000);
    const nowIso = new Date().toISOString();
    const note = String(payload.note || '').trim();
    const est = payload.estimatedAmount !== undefined && payload.estimatedAmount !== '' ? Number(payload.estimatedAmount) : null;
    if (!Array.isArray(claim.timeline)) claim.timeline = [];
    if (!claim.financials) claim.financials = { estimatedAmount: null, deductibleApplied: totalDeductible, netPayable: null, currency: 'INR' };

    let timelineLabel = '';
    let timelineNote = note;

    if (action === 'REQUEST_DOCS') {
      claim.lifecycleStage = 'DOCS_REQUESTED';
      claim.status = 'DOCS_REQUESTED';
      claim.statusLabel = 'Additional Documents Requested';
      claim.pendingWith = 'CUSTOMER';
      claim.pendingReason = note || 'Specialist requested additional photos or driving licence copy.';
      claim.journey.photos = { state: 'PENDING', label: 'Additional Docs Requested' };
      timelineLabel = 'Additional Documents Requested';
      timelineNote = claim.pendingReason;
    } else if (action === 'BOOK_APPRAISAL') {
      const slotDate = String(payload.appraisalDate || '2026-12-23');
      const slotTime = String(payload.appraisalTime || '11:00 AM');
      const surveyor = String(payload.surveyorName || 'R. Karthik (Licensed Surveyor — Demo)');
      claim.appraisalSlot = { date: slotDate, slot: slotTime, surveyorName: surveyor };
      claim.lifecycleStage = 'APPRAISAL_BOOKED';
      claim.status = 'APPRAISAL_BOOKED';
      claim.statusLabel = `Appraisal Booked (${slotDate} ${slotTime})`;
      claim.pendingWith = 'SURVEYOR';
      claim.pendingReason = `Surveyor inspection scheduled for ${slotDate} at ${slotTime} with ${surveyor}.`;
      claim.journey.appraisal = { state: 'COMPLETED', label: `Booked: ${slotDate} · ${slotTime} (Simulated)` };
      timelineLabel = 'Appraisal / Inspection Booked';
      timelineNote = note || claim.pendingReason;
    } else if (action === 'START_REVIEW') {
      claim.lifecycleStage = 'UNDER_REVIEW';
      claim.status = 'UNDER_REVIEW';
      claim.statusLabel = 'Under Specialist Review';
      claim.pendingWith = 'SPECIALIST';
      claim.pendingReason = note || 'Surveyor report and policy terms are being reviewed by a specialist.';
      timelineLabel = 'Under Specialist Review';
      timelineNote = claim.pendingReason;
    } else if (action === 'APPROVE' || action === 'PARTIAL_APPROVE') {
      if (est === null || Number.isNaN(est) || est <= 0) {
        return { ok: false, statusCode: 400, body: { error: 'ESTIMATE_REQUIRED', message: 'Enter a valid repair estimate amount (₹) before approving.' } };
      }
      const net = Math.max(0, Math.round(est - totalDeductible));
      claim.financials = {
        estimatedAmount: Math.round(est),
        deductibleApplied: totalDeductible,
        netPayable: net,
        currency: 'INR'
      };
      const isPartial = action === 'PARTIAL_APPROVE';
      claim.lifecycleStage = isPartial ? 'PARTIALLY_APPROVED' : 'APPROVED';
      claim.status = claim.lifecycleStage;
      claim.statusLabel = isPartial ? `Partially Approved · ₹${net.toLocaleString('en-IN')}` : `Approved · ₹${net.toLocaleString('en-IN')}`;
      claim.pendingWith = 'PAYOUT_TEAM';
      claim.decisionNote = note || (isPartial ? 'Partial coverage approved per policy terms & exclusions.' : 'Approved by human claims specialist after assessment.');
      claim.pendingReason = `Decision complete. Net payable ₹${net.toLocaleString('en-IN')} (after ₹${totalDeductible.toLocaleString('en-IN')} deductible) pending simulated payout.`;
      claim.journey.repairRental = { state: 'ACTIVE', label: 'Repair Authorization Issued (Simulated)' };
      claim.journey.updates = { state: 'ACTIVE', label: `Approved — Payout Pending (₹${net.toLocaleString('en-IN')})` };
      timelineLabel = isPartial ? 'Claim Partially Approved' : 'Claim Approved (Human Decision)';
      timelineNote = `Estimate ₹${Math.round(est).toLocaleString('en-IN')} − Deductible ₹${totalDeductible.toLocaleString('en-IN')} = Net Payable ₹${net.toLocaleString('en-IN')}. ${claim.decisionNote}`;
    } else if (action === 'REJECT') {
      if (!note) {
        return { ok: false, statusCode: 400, body: { error: 'REASON_REQUIRED', message: 'Please provide a written reason before rejecting a claim.' } };
      }
      claim.lifecycleStage = 'REJECTED';
      claim.status = 'REJECTED';
      claim.statusLabel = 'Rejected';
      claim.pendingWith = 'COMPLETED';
      claim.decisionNote = note;
      claim.pendingReason = `Claim rejected: ${note}`;
      claim.journey.updates = { state: 'COMPLETED', label: 'Decision Finalized — Rejected' };
      timelineLabel = 'Claim Rejected (Human Decision)';
      timelineNote = note;
    } else if (action === 'SETTLE') {
      if (claim.lifecycleStage !== 'APPROVED' && claim.lifecycleStage !== 'PARTIALLY_APPROVED') {
        return { ok: false, statusCode: 400, body: { error: 'NOT_APPROVED', message: 'Claim must be Approved or Partially Approved before settlement.' } };
      }
      claim.lifecycleStage = 'SETTLED';
      claim.status = 'SETTLED';
      claim.statusLabel = 'Settled & Closed (Simulated)';
      claim.pendingWith = 'COMPLETED';
      claim.pendingReason = `Simulated payout of ₹${(claim.financials.netPayable || 0).toLocaleString('en-IN')} completed. Claim closed.`;
      claim.journey.updates = { state: 'COMPLETED', label: 'Settled & Closed (Simulated)' };
      timelineLabel = 'Claim Settled & Paid (Simulated)';
      timelineNote = note || claim.pendingReason;
    } else {
      return { ok: false, statusCode: 400, body: { error: 'UNKNOWN_ACTION', message: `Unsupported lifecycle action: ${action}` } };
    }

    claim.timeline.push({
      stage: claim.lifecycleStage,
      label: timelineLabel,
      actor: actorName,
      note: timelineNote,
      timestamp: nowIso
    });

    this.logAudit({
      category: 'CLAIMS_APPROVAL',
      action: `CLAIM_${action}`,
      sessionId: claim.sessionId || null,
      policyId: claim.policyId,
      status: claim.lifecycleStage,
      request: { claimId, action, estimatedAmount: est, note },
      response: { lifecycleStage: claim.lifecycleStage, pendingWith: claim.pendingWith, financials: claim.financials },
      detail: `${actorName} executed ${action} on ${claimId} (${claim.statusLabel}).`
    });
    return { ok: true, statusCode: 200, claim };
  }

  getSnapshot(sessionId) {
    const session = this.getOrCreateSession(sessionId || this.defaultSessionId);
    const policy = getPolicyById(session.policyId);
    const activeClaim = session.activeClaimId ? this.claims.get(session.activeClaimId) : null;
    const openHistorical = policy ? policy.claimHistory.filter((c) => c.status !== 'CLOSED_SETTLED') : [];
    return {
      session: {
        ...session,
        auth: {
          otpSent: session.auth.otpSent,
          otpVerified: session.auth.otpVerified,
          verifiedAt: session.auth.verifiedAt,
          attempts: session.auth.attempts,
          otpExpiresAt: session.auth.otpExpiresAt
        }
      },
      policyPublic: policy
        ? {
            policyId: policy.policyId,
            policyVersion: policy.policyVersion,
            customerLabel: policy.customer.label,
            phoneMasked: policy.customer.phoneMasked,
            status: policy.status,
            // Only expose sensitive details once OTP is verified!
            unlocked: session.auth.otpVerified,
            ...(session.auth.otpVerified
              ? {
                  customerName: policy.customer.name,
                  vehicle: policy.customer.vehicle,
                  city: policy.customer.city,
                  structured: policy.structured,
                  claimHistory: policy.claimHistory
                }
              : {})
          }
        : null,
      activeClaim,
      uploads: activeClaim ? (this.uploads.get(activeClaim.claimId) || []) : [],
      openHistoricalClaims: session.auth.otpVerified ? openHistorical : [],
      activeHandoff: session.handoffId ? this.handoffs.get(session.handoffId) : null,
      allHandoffs: Array.from(this.handoffs.values()).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
      allClaims: Array.from(this.claims.values()).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
      allCalls: Array.from(this.calls.values()).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)),
      activeCall: Array.from(this.calls.values())
        .filter((c) => c.sessionId === session.sessionId && (c.status === 'RINGING' || c.status === 'CONNECTED' || c.status === 'CALLBACK_SCHEDULED' || c.status === 'PIN_ISSUED'))
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))[0] || null,
      faults: { ...this.faults },
      metrics: { ...this.metrics }
    };
  }
}

function buildWarmGreeting(session, policy, reasonCode) {
  const name = session.auth.otpVerified && policy ? policy.customer.name.replace(' (Synthetic)', '') : 'there';
  const ref = session.activeClaimId || (policy && policy.claimHistory.find((c) => c.status !== 'CLOSED_SETTLED')?.claimId);
  if (reasonCode === 'AMBIGUOUS_COVERAGE') {
    return `Hello ${name}, I have the details from our assistant regarding the collision on a flooded road and the subsequent engine stall on ${policy.policyId}. You won't need to repeat what happened — I'm reviewing the water-ingress clause and facts with you now.`;
  }
  if (reasonCode === 'DIGITAL_STEP_FAILED') {
    return `Hello ${name}, I can see you had trouble uploading vehicle photos${ref ? ` for ${ref}` : ''}. I've received your policy and incident summary — let's arrange an alternate upload channel right away.`;
  }
  if (ref) {
    return `Hello ${name}, I can see you've already called about ${ref} and asked for a specialist. I have your full conversation summary here so you don't need to explain everything again — how can I move this forward right now?`;
  }
  const inc = session.fnol.incidentType ? session.fnol.incidentType.toLowerCase().replace(/_/g, ' ') : 'motor claim request';
  return `Hello ${name}, I've received the full summary of your ${inc} on ${policy ? policy.policyId : 'your policy'} from our assistant. You won't need to repeat your story — let's pick up right where you left off.`;
}

module.exports = { Store };
