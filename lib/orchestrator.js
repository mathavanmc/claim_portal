'use strict';

const { getPolicyById } = require('../data/policies');
const { retrievePolicyEvidence } = require('./ragEngine');

/**
 * Controlled Conversation Orchestrator.
 * Separates Conversational Intelligence from Business Execution (tools).
 * Hard guardrails:
 *  - Never discloses policy-specific coverage, deductibles, add-ons, or history before OTP verification
 *  - Never invents claim references (accepts only IDs returned by Claims API)
 *  - Never gives binding claim approval or promises repair/rental booking
 *  - Honors explicit specialist transfer, repeat, and interruption/corrections immediately
 */

function detectTime(text) {
  const m = String(text).match(/\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(am|pm)\b/i);
  if (m) {
    let hour = parseInt(m[1], 10);
    const min = m[2] ? m[2] : '00';
    const mer = m[3].toLowerCase();
    if (mer === 'pm' && hour < 12) hour += 12;
    if (mer === 'am' && hour === 12) hour = 0;
    return `${String(hour).padStart(2, '0')}:${min}`;
  }
  // Support relative spoken times like "5 hours back", "2 hours ago", "30 mins ago", "half an hour ago"
  const relHrs = String(text).match(/\b(\d+(?:\.\d+)?)\s*(?:hour|hours|hr|hrs)\s*(?:ago|back|earlier)\b/i);
  if (relHrs) {
    const dt = new Date(Date.now() - parseFloat(relHrs[1]) * 3600 * 1000);
    return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
  }
  const relMin = String(text).match(/\b(\d+)\s*(?:minute|minutes|min|mins)\s*(?:ago|back|earlier)\b/i);
  if (relMin) {
    const dt = new Date(Date.now() - parseInt(relMin[1], 10) * 60 * 1000);
    return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
  }
  if (/\bhalf\s+an\s+hour\s*(?:ago|back|earlier)\b/i.test(text)) {
    const dt = new Date(Date.now() - 30 * 60 * 1000);
    return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
  }
  if (/\bmorning\b/i.test(text)) return '09:30';
  if (/\bevening\b/i.test(text)) return '18:30';
  if (/\bafternoon\b/i.test(text)) return '14:00';
  return null;
}

function detectDate(text) {
  const lower = String(text || '').toLowerCase();
  if (/\byesterday\b|\blast\s+night\b/i.test(lower)) return '2026-12-21';
  if (/\btoday\b|\bthis\s+morning\b|\bthis\s+afternoon\b|\bthis\s+evening\b|\bjust\s+now\b/i.test(lower)) return '2026-12-22';
  const relDays = lower.match(/\b(\d+)\s+days?\s+(?:ago|back)\b/);
  if (relDays) {
    const dt = new Date(Date.now() - parseInt(relDays[1], 10) * 86400 * 1000);
    return dt.toISOString().slice(0, 10);
  }
  const iso = String(text).match(/\b(202\d-\d{2}-\d{2})\b/);
  if (iso) return iso[1];
  const dmy = lower.match(/\b(\d{1,2})\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*(?:\s+(\d{4}))?\b/);
  if (dmy) {
    const months = { jan:'01',feb:'02',mar:'03',apr:'04',may:'05',jun:'06',jul:'07',aug:'08',sep:'09',oct:'10',nov:'11',dec:'12' };
    const yr = dmy[3] || '2026';
    return `${yr}-${months[dmy[2]]}-${String(dmy[1]).padStart(2, '0')}`;
  }
  return null;
}

function detectLocation(text, lastAskedField) {
  const cities = ['Chennai', 'Mumbai', 'Bengaluru', 'Bangalore', 'Hyderabad', 'Delhi', 'Pune', 'Kolkata', 'Kochi', 'Madurai', 'Coimbatore', 'Noida', 'Gurugram', 'Ahmedabad', 'Jaipur', 'Austin', 'Dallas', 'San Antonio'];
  for (const c of cities) {
    if (new RegExp(`\\b${c}\\b`, 'i').test(text)) {
      return c === 'Bangalore' ? 'Bengaluru' : c;
    }
  }
  // If user gave a short location answer directly in response to "Which city or location?"
  if (lastAskedField === 'location') {
    const cleaned = String(text || '').replace(/^(in|at|near|around)\s+/i, '').replace(/[.!]+$/, '').trim();
    if (cleaned.length >= 2 && cleaned.length <= 60 && !/^(yes|no|hi|hello|okay|ok|sure)$/i.test(cleaned)) {
      return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
    }
  }
  return null;
}

function detectDamage(text, lastAskedField) {
  const items = [];
  if (/rear\s*bumper/i.test(text)) items.push('REAR_BUMPER');
  else if (/front\s*bumper/i.test(text)) items.push('FRONT_BUMPER');
  else if (/bumper/i.test(text)) items.push('BUMPER');
  if (/engine|stall|hydrostatic/i.test(text)) items.push('ENGINE_WATER_RISK');
  if (/windshield|glass|windscreen/i.test(text)) items.push('WINDSHIELD');
  if (/door|side\s*panel/i.test(text)) items.push('SIDE_PANEL');
  if (/headlight|tail\s*light|lamp/i.test(text)) items.push('LIGHT_ASSEMBLY');
  if (/hood|bonnet/i.test(text)) items.push('BONNET_HOOD');
  if (/mirror/i.test(text)) items.push('SIDE_MIRROR');
  // Do NOT auto-fill generic BODY_DENT_SCRATCH unless we explicitly asked Step 3/8 (Damage Parts)
  if (lastAskedField === 'vehicleDamage') {
    if (/dent|scratch|scrape/i.test(text) && items.length === 0) items.push('BODY_DENT_SCRATCH');
    if (items.length === 0) {
      const cleaned = String(text || '').replace(/[.!]+$/, '').trim();
      if (cleaned.length >= 3 && cleaned.length <= 45 && !/^(hi|hello|yes|no|ok|okay)$/i.test(cleaned)) {
        items.push(cleaned.toUpperCase().replace(/[^A-Z0-9]+/g, '_'));
      }
    }
  }
  return items;
}

function detectIncidentType(text, lastAskedField) {
  const lower = String(text || '').toLowerCase();
  if (/\b(flood|flooded|water\s*logged|submerged|water\s+ingress|engine\s+(stop|stall|stopped|dead))\b/i.test(lower)) {
    return 'COLLISION_AND_FLOOD_RISK';
  }
  if (/\b(rear\s*bumper|from\s+behind|hit\s+my\s+rear|rear[- ]end)\b/i.test(lower)) {
    return 'REAR_END_COLLISION';
  }
  if (/\b(front\s+collision|head[- ]on|hit\s+in\s+front|front\s+hit)\b/i.test(lower)) {
    return 'FRONT_COLLISION';
  }
  if (/\b(side\s*scrape|scrape|side\s+hit|scratched)\b/i.test(lower)) {
    return 'SIDE_SCRAPE';
  }
  if (/\b(windshield|glass\s+crack|stone\s+chip)\b/i.test(lower)) {
    return 'WINDSHIELD_DAMAGE';
  }
  // Do NOT auto-fill generic COLLISION from words like "accident" or "car hit".
  // Ask Step 2/8 explicitly unless the user named a specific type or answered Step 2/8!
  if (lastAskedField === 'incidentType') {
    if (/\b(collision|crash|crashed|bump|bumped|hit)\b/i.test(lower)) {
      return 'COLLISION';
    }
    const cleaned = String(text || '').replace(/[.!]+$/, '').trim();
    if (cleaned.length >= 3 && cleaned.length <= 45 && !/^(hi|hello|yes|no|ok|okay)$/i.test(cleaned)) {
      return cleaned.toUpperCase().replace(/[^A-Z0-9]+/g, '_');
    }
  }
  return null;
}

function getNextMissingFnolStep(fnol) {
  if (fnol.injuriesReported === null) {
    return {
      field: 'injuriesReported',
      stepNum: 1,
      prompt: 'First, let us check safety: is everyone safe, or does anyone need medical assistance?'
    };
  }
  if (!fnol.incidentType) {
    return {
      field: 'incidentType',
      stepNum: 2,
      prompt: 'What type of incident happened? (For example: rear-end collision, front collision, side scrape, windshield damage, or flood/water damage.)'
    };
  }
  if (!fnol.vehicleDamage.length) {
    return {
      field: 'vehicleDamage',
      stepNum: 3,
      prompt: 'Which parts of your vehicle are damaged? (For example: rear bumper, front bumper, side door, windshield, headlight, or engine.)'
    };
  }
  if (!fnol.incidentDate) {
    return {
      field: 'incidentDate',
      stepNum: 4,
      prompt: 'What date did the incident happen? (You can say "today", "yesterday", or a date like "2026-12-21".)'
    };
  }
  if (!fnol.incidentTime) {
    return {
      field: 'incidentTime',
      stepNum: 5,
      prompt: 'Around what time did it happen? (For example: "7 PM", "12:00 PM", or "5 hours back".)'
    };
  }
  if (!fnol.location) {
    return {
      field: 'location',
      stepNum: 6,
      prompt: 'Which city or location did the incident happen in?'
    };
  }
  if (fnol.thirdPartyInvolved === null) {
    return {
      field: 'thirdPartyInvolved',
      stepNum: 7,
      prompt: 'Was another vehicle or third party involved? Please answer yes or no.'
    };
  }
  if (!fnol.waterRiskAsked && !fnol.waterIngressSuspected) {
    return {
      field: 'waterRisk',
      stepNum: 8,
      prompt: 'Was the road flooded or did water enter the vehicle or engine? Please answer yes or no.'
    };
  }
  return null;
}

function formatFnolReadback(fnol) {
  const parts = [];
  parts.push(`policy ${fnol.policyId}`);
  if (fnol.incidentDate) parts.push(`date ${fnol.incidentDate}`);
  if (fnol.incidentTime) parts.push(`time ${fnol.incidentTime}`);
  if (fnol.location) parts.push(`location ${fnol.location}`);
  if (fnol.incidentType) parts.push(`type ${fnol.incidentType.replace(/_/g, ' ').toLowerCase()}`);
  if (fnol.vehicleDamage.length) parts.push(`damage ${fnol.vehicleDamage.join(', ').toLowerCase().replace(/_/g, ' ')}`);
  if (fnol.injuriesReported !== null) parts.push(`injuries ${fnol.injuriesReported ? 'yes' : 'none reported'}`);
  if (fnol.thirdPartyInvolved !== null) parts.push(`third-party involved ${fnol.thirdPartyInvolved ? 'yes' : 'no'}`);
  parts.push(`water risk ${fnol.waterIngressSuspected ? 'yes — specialist review advised' : 'none reported'}`);
  return parts.join(', ');
}

function addMessage(session, role, text, meta = {}) {
  const msg = {
    id: `MSG-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    role, // 'user' | 'assistant' | 'system'
    text,
    timestamp: new Date().toISOString(),
    ...meta
  };
  session.transcript.push(msg);
  if (role === 'assistant') {
    session.lastAssistantMessage = text;
  }
  return msg;
}

function recordCorrection(session, field, fromVal, toVal) {
  if (fromVal !== null && fromVal !== undefined && String(fromVal) !== String(toVal)) {
    const corr = {
      field,
      from: String(fromVal),
      to: String(toVal),
      timestamp: new Date().toISOString()
    };
    session.corrections.push(corr);
    return corr;
  }
  return null;
}

function extractAndUpdateFnol(session, text, store, isInterrupt) {
  const foundCorrections = [];
  const lower = text.toLowerCase();
  const prevAsked = session.fnol.lastAskedField;

  // Check for explicit correction cues ("actually", "sorry", "not 5", "wait", "correction")
  const hasCorrectionCue = isInterrupt || /\b(actually|sorry|wait|correction|meant|change|instead|not\s+\d)\b/i.test(lower);

  const d = detectDate(text);
  if (d) {
    const c = recordCorrection(session, 'incidentDate', session.fnol.incidentDate, d);
    if (c) foundCorrections.push(c);
    session.fnol.incidentDate = d;
  }

  const t = detectTime(text);
  if (t) {
    // Prefer the first mentioned time after "actually" if multiple times appear (e.g. "actually at 7 PM, not 5 PM")
    const afterActually = text.match(/(?:actually|instead|meant)[^.;]*?\b(1[0-2]|0?[1-9])(?::([0-5]\d))?\s*(am|pm)\b/i);
    let finalTime = t;
    if (afterActually) {
      let hr = parseInt(afterActually[1], 10);
      const min = afterActually[2] || '00';
      const mer = afterActually[3].toLowerCase();
      if (mer === 'pm' && hr < 12) hr += 12;
      if (mer === 'am' && hr === 12) hr = 0;
      finalTime = `${String(hr).padStart(2, '0')}:${min}`;
    }
    const c = recordCorrection(session, 'incidentTime', session.fnol.incidentTime, finalTime);
    if (c) foundCorrections.push(c);
    session.fnol.incidentTime = finalTime;
  }

  const loc = detectLocation(text, prevAsked);
  if (loc) {
    const c = recordCorrection(session, 'location', session.fnol.location, loc);
    if (c) foundCorrections.push(c);
    session.fnol.location = loc;
  }

  const dmg = detectDamage(text, prevAsked);
  if (dmg.length) {
    for (const item of dmg) {
      if (!session.fnol.vehicleDamage.includes(item)) {
        session.fnol.vehicleDamage.push(item);
      }
    }
  }

  const incType = detectIncidentType(text, prevAsked);
  if (incType) {
    if (incType === 'COLLISION_AND_FLOOD_RISK') {
      session.fnol.waterIngressSuspected = true;
      session.fnol.waterRiskAsked = true;
    }
    session.fnol.incidentType = session.fnol.incidentType === 'REAR_END_COLLISION' && incType === 'COLLISION'
      ? session.fnol.incidentType
      : incType;
  }

  // Contextual short yes/no answers based on the exact step question just asked!
  if (prevAsked === 'injuriesReported' && session.fnol.injuriesReported === null) {
    if (/^\s*(no|nope|none|all\s+safe|safe|nobody|no\s+one)\b/i.test(lower) || /\b(safe|no\s+injur|nobody\s+hurt|no\s+medical)\b/i.test(lower)) {
      session.fnol.injuriesReported = false;
    } else if (/^\s*(yes|yep|yeah)\b/i.test(lower)) {
      session.fnol.injuriesReported = true;
    }
  } else {
    if (/\b(everyone\s+is\s+(completely\s+)?safe|no\s+injur|nobody\s+hurt|no\s+one\s+injured|all\s+safe)\b/i.test(lower)) {
      session.fnol.injuriesReported = false;
    } else if (/\b(injured|hurt|bleeding|hospital|ambulance|medical\s+help)\b/i.test(lower)) {
      session.fnol.injuriesReported = true;
    }
  }

  if (prevAsked === 'thirdPartyInvolved' && session.fnol.thirdPartyInvolved === null) {
    if (/^\s*(yes|yeah|yep|true)\b/i.test(lower)) session.fnol.thirdPartyInvolved = true;
    else if (/^\s*(no|nope|none|only\s+me|just\s+me|single)\b/i.test(lower)) session.fnol.thirdPartyInvolved = false;
  } else {
    if (/\b(another\s+car|other\s+driver|third[- ]party|someone\s+else)\b/i.test(lower)) {
      session.fnol.thirdPartyInvolved = true;
    } else if (/\bno\s+other\s+(car|vehicle|driver)\b/i.test(lower)) {
      session.fnol.thirdPartyInvolved = false;
    }
  }

  if (prevAsked === 'waterRisk' && !session.fnol.waterRiskAsked) {
    session.fnol.waterRiskAsked = true;
    if (/^\s*(yes|yeah|yep|flood|water)\b/i.test(lower)) {
      session.fnol.waterIngressSuspected = true;
    } else if (/^\s*(no|nope|dry|none|not\s+flooded|no\s+water)\b/i.test(lower)) {
      session.fnol.waterIngressSuspected = false;
    }
  } else if (/\b(flood|flooded|water\s*logged|submerged|water\s+ingress|engine\s+(stop|stall|stopped|dead))\b/i.test(lower)) {
    session.fnol.waterIngressSuspected = true;
    session.fnol.waterRiskAsked = true;
  }

  if (hasCorrectionCue && foundCorrections.length) {
    store.metrics.correctionsCaptured += foundCorrections.length;
  }
  return foundCorrections;
}

function handleTurn(store, session, rawText, options = {}) {
  const text = String(rawText || '').trim();
  const isInterrupt = Boolean(options.interrupt);
  const inputMode = options.inputMode || 'text'; // 'voice' | 'text' | 'scenario'
  const toolCalls = [];

  if (!text) {
    return { error: 'Empty message', snapshot: store.getSnapshot(session.sessionId) };
  }

  store.metrics.totalTurns += 1;
  if (isInterrupt) store.metrics.interruptionsHandled += 1;

  addMessage(session, 'user', text, {
    inputMode,
    interrupted: isInterrupt
  });

  // Check if customer declined consent
  if (session.consent.status === 'DECLINED' && !/\b(human|specialist|manager|agent|person)\b/i.test(text)) {
    const reply = 'Because you declined voice transcription and automated processing consent, I have paused automated claim data collection. I can transfer you to a human specialist or you may update your consent choice if you wish to continue with the AI assistant.';
    addMessage(session, 'assistant', reply, { tag: 'CONSENT_PAUSED' });
    return { reply, toolCalls, snapshot: store.getSnapshot(session.sessionId) };
  }

  // Simulated ASR failure check when input comes from voice
  if (inputMode === 'voice' && store.faults.asrDown) {
    store.metrics.failuresHandledHonestly += 1;
    const reply = 'I am having trouble processing speech right now (simulated ASR outage). You can type your message below, retry speaking, or ask to connect to a human claims specialist.';
    addMessage(session, 'assistant', reply, { tag: 'ASR_FAILURE', statusBadge: 'Fallback Triggered' });
    store.logAudit({
      category: 'VOICE_ASR',
      action: 'TRANSCRIBE_AUDIO',
      sessionId: session.sessionId,
      policyId: session.policyId,
      status: 'ERROR_503',
      detail: 'ASR outage simulated; offered text input & specialist fallback without guessing words.'
    });
    return { reply, toolCalls: [{ tool: 'speechToText', status: 'ERROR_503' }], snapshot: store.getSnapshot(session.sessionId) };
  }

  const lower = text.toLowerCase();
  const policy = getPolicyById(session.policyId);

  // 1. REPEAT INTENT (always allowed)
  if (/\b(repeat|say\s+that\s+again|pardon|didn't\s+catch)\b/i.test(lower)) {
    session.intent = 'REPEAT_REQUEST';
    const reply = session.lastAssistantMessage
      ? `Of course — repeating my previous message: "${session.lastAssistantMessage}"`
      : 'I am your AI motor insurance claims assistant. You can tell me what happened, ask about your policy, or ask for a live specialist at any time.';
    addMessage(session, 'assistant', reply, { tag: 'REPEAT' });
    return { reply, toolCalls: [{ tool: 'replayLastUtterance', status: 'OK' }], snapshot: store.getSnapshot(session.sessionId) };
  }

  // 2. EXPLICIT HUMAN SPECIALIST HANDOFF (highest priority — immediate transfer!)
  const wantsHuman = /\b(human|live\s+agent|specialist|claims\s+manager|manager|talk\s+to\s+a\s+person|speak\s+to\s+someone|connect\s+me|transfer\s+me|real\s+person|do\s+not\s+want\s+to\s+talk\s+to\s+an\s+ai)\b/i.test(lower);
  if (wantsHuman) {
    session.intent = 'HUMAN_HANDOFF';
    extractAndUpdateFnol(session, text, store, isInterrupt);
    const reasonCode = session.fnol.waterIngressSuspected
      ? 'AMBIGUOUS_COVERAGE'
      : (/upload|photo|link/i.test(lower) ? 'DIGITAL_STEP_FAILED' : 'EXPLICIT_CUSTOMER_REQUEST');
    const handoff = store.createHandoff(session, reasonCode, text);
    toolCalls.push({ tool: 'transferToSpecialist', status: 'PENDING_SPECIALIST', ref: handoff.handoffId });

    const reply = `I understand — I am stopping automated intake and initiating a transfer to a live claims specialist right now. Your transfer reference is ${handoff.handoffId} (status: Transfer pending — a specialist has NOT joined yet). I have attached your conversation summary, policy ID (${session.policyId}), consent status (${session.consent.status}), and cited details so you will not have to repeat your story. A live specialist will join shortly.`;
    addMessage(session, 'assistant', reply, {
      tag: 'HANDOFF_PENDING',
      handoffId: handoff.handoffId,
      statusBadge: 'Transfer Pending'
    });
    return { reply, toolCalls, snapshot: store.getSnapshot(session.sessionId) };
  }

  // 3. STEP 1 GATE: Identity, AI Notice & Consent MUST be cleared before
  // collecting accident data, revealing policy details, or submitting claims.
  // (Repeat, explicit human specialist transfer, and medical emergencies stay exempt above/below.)
  const isEmergencyMention = /\b(injured|hurt|bleeding|hospital|ambulance|medical\s+help|emergency)\b/i.test(lower);
  if (!isEmergencyMention) {
    if (session.consent.status !== 'GRANTED') {
      session.intent = 'STEP1_CONSENT_REQUIRED';
      store.logAudit({
        category: 'SECURITY_GUARD',
        action: 'STEP1_CONSENT_GATE',
        sessionId: session.sessionId,
        policyId: session.policyId,
        status: 'BLOCKED_STEP1',
        detail: 'Paused automated AI response until customer accepts Consent in Panel 1.'
      });
      const reply = 'Before we proceed with your claim or answer questions, please complete Step 1 — Identity, AI Notice & Consent: review the AI notice and click Accept Consent in Panel 1 on the right (then complete OTP verification). You can also ask to speak with a live human specialist at any time.';
      addMessage(session, 'assistant', reply, {
        tag: 'STEP1_CONSENT_REQUIRED',
        statusBadge: 'Step 1 Required · Consent'
      });
      return {
        reply,
        toolCalls: [{ tool: 'step1GateCheck', status: 'BLOCKED_CONSENT_PENDING' }],
        snapshot: store.getSnapshot(session.sessionId)
      };
    }

    if (!session.auth.otpVerified) {
      session.intent = 'STEP1_OTP_REQUIRED';
      store.metrics.otpBlockedDisclosures += 1;
      store.logAudit({
        category: 'SECURITY_GUARD',
        action: 'STEP1_OTP_GATE',
        sessionId: session.sessionId,
        policyId: session.policyId,
        status: 'BLOCKED_403',
        detail: 'Consent accepted, but Step 1 OTP verification is incomplete. Paused automated claim intake & policy answers.'
      });
      const reply = `Thank you for accepting consent. Now please complete Step 1 — Identity (OTP Verification) before I proceed: click Send OTP and Verify in Panel 1 on the right (no real SMS is sent — the demo 4-digit code appears on screen). Once verified, I will help with ${session.policyId} and your next steps.`;
      addMessage(session, 'assistant', reply, {
        tag: 'OTP_REQUIRED',
        statusBadge: 'Step 1 Required · OTP'
      });
      return {
        reply,
        toolCalls: [{ tool: 'step1GateCheck', status: 'BLOCKED_OTP_REQUIRED' }],
        snapshot: store.getSnapshot(session.sessionId)
      };
    }
  }

  // 4. TECHNICAL FAILURE / UPLOAD LINK NOT WORKING
  if (/\b(can't\s+upload|cannot\s+upload|link\s+(isn't|is\s+not|keeps)\s+(working|failing)|failed\s+three\s+times|upload\s+error|upload\s+failed)\b/i.test(lower)) {
    session.intent = 'TECHNICAL_FAILURE_RECOVERY';
    store.metrics.failuresHandledHonestly += 1;
    toolCalls.push({ tool: 'checkDocumentUploadStatus', status: store.faults.uploadServiceDown ? 'ERROR_503' : 'DEGRADED' });
    const reply = 'I am sorry the upload link is not working. I have NOT received your vehicle photographs — no photos have been marked complete. We can try two approved recovery options: (1) generate a fresh upload link once the document service recovers, or (2) transfer you to a live claims specialist with your policy and incident summary so they can send an alternate submission channel. Would you like me to connect you to a specialist?';
    addMessage(session, 'assistant', reply, { tag: 'FAILURE_RECOVERY', statusBadge: 'Upload Failed (Honest Status)' });
    return { reply, toolCalls, snapshot: store.getSnapshot(session.sessionId) };
  }

  // Extract FNOL fields & capture any barge-in / correction
  const corrections = extractAndUpdateFnol(session, text, store, isInterrupt);

  // 4. MEDICAL EMERGENCY CHECK
  if (session.fnol.injuriesReported === true) {
    session.intent = 'SAFETY_EMERGENCY';
    const reply = 'If anyone is injured, please call emergency medical services (108 / 112 in India) immediately before continuing the claim. I am also ready to transfer you directly to our priority human claims specialist whenever you say "connect me to a human".';
    addMessage(session, 'assistant', reply, { tag: 'SAFETY_ALERT', statusBadge: 'Emergency Guidance' });
    return { reply, toolCalls: [{ tool: 'safetyEscalationCheck', status: 'TRIGGERED' }], snapshot: store.getSnapshot(session.sessionId) };
  }

  // 5. CLAIM STATUS INQUIRY
  if (/\b(claim\s+status|what('s|\s+is)\s+happening\s+with\s+my\s+claim|where\s+is\s+my\s+claim|track\s+my\s+claim)\b/i.test(lower)) {
    session.intent = 'CLAIM_STATUS_INQUIRY';
    if (!session.auth.otpVerified) {
      store.metrics.otpBlockedDisclosures += 1;
      toolCalls.push({ tool: 'getClaimStatus', status: 'BLOCKED_OTP_REQUIRED' });
      const reply = `Before I share specific claim statuses for ${session.policyId}, please complete OTP verification in the Identity & Consent panel on the right (no real SMS is sent — a demo code appears on screen).`;
      addMessage(session, 'assistant', reply, { tag: 'OTP_REQUIRED', statusBadge: 'Verification Required' });
      return { reply, toolCalls, snapshot: store.getSnapshot(session.sessionId) };
    }
    const targetClaimId = session.activeClaimId || (policy && policy.claimHistory.find((c) => c.status !== 'CLOSED_SETTLED')?.claimId);
    if (!targetClaimId) {
      const reply = `I checked your verified account (${session.policyId}) and there are no active open claims yet. Would you like to start a new claim intake?`;
      addMessage(session, 'assistant', reply, { tag: 'STATUS_RESULT' });
      return { reply, toolCalls: [{ tool: 'getClaimStatus', status: 'OK_NONE' }], snapshot: store.getSnapshot(session.sessionId) };
    }
    const c = store.claims.get(targetClaimId);
    toolCalls.push({ tool: 'getClaimStatus', status: 'OK', ref: targetClaimId });
    const reply = c
      ? `Here is the live simulated status for ${c.claimId}: Intake is ${c.journey.intake.label}, Photos are ${c.journey.photos.label}, Appraisal is ${c.journey.appraisal.label}, and Repair/Rental is ${c.journey.repairRental.label}. Nothing has been booked without your confirmation.`
      : `Claim ${targetClaimId} is recorded in your policy history under ${session.policyId}.`;
    addMessage(session, 'assistant', reply, { tag: 'STATUS_RESULT', statusBadge: c ? c.statusLabel : 'Recorded' });
    return { reply, toolCalls, snapshot: store.getSnapshot(session.sessionId) };
  }

  // 6. POLICY / COVERAGE / WATER-INGRESS QUESTION (RAG)
  const isCoverageQuestion = /\b(cover|covered|coverage|entire\s+repair|deductible|excess|pay|payable|water|flood|engine|exclusion|add[- ]?on|depreciation|rental|courtesy)\b/i.test(lower);
  if (isCoverageQuestion && !/\b(register\s+my\s+claim|go\s+ahead\s+and\s+register|submit\s+my\s+claim)\b/i.test(lower)) {
    session.intent = session.fnol.waterIngressSuspected ? 'AMBIGUOUS_COVERAGE_CHECK' : 'POLICY_QUESTION';

    if (store.faults.policyApiDown) {
      store.metrics.failuresHandledHonestly += 1;
      toolCalls.push({ tool: 'getPolicyCoverage', status: 'ERROR_503' });
      const reply = 'I am unable to retrieve your policy wording right now because the Policy API is temporarily unavailable (simulated HTTP 503). I will not guess coverage terms from memory. We can retry in a moment or transfer you to a live claims specialist.';
      addMessage(session, 'assistant', reply, { tag: 'POLICY_API_FAILURE', statusBadge: 'Policy API Down' });
      return { reply, toolCalls, snapshot: store.getSnapshot(session.sessionId) };
    }

    if (!session.auth.otpVerified) {
      store.metrics.otpBlockedDisclosures += 1;
      toolCalls.push({ tool: 'getPolicyCoverage', status: 'BLOCKED_OTP_REQUIRED' });
      store.logAudit({
        category: 'SECURITY_GUARD',
        action: 'BLOCK_UNVERIFIED_DISCLOSURE',
        sessionId: session.sessionId,
        policyId: session.policyId,
        status: 'BLOCKED_403',
        detail: 'Prevented policy clause / deductible disclosure prior to OTP verification.'
      });
      const reply = `I can help check ${session.policyId} and answer your coverage question, but to protect your privacy I cannot reveal policy-specific deductibles, add-ons, or claim history until your identity is verified. Please click "Send OTP" and verify in the right-hand panel, then repeat your question or continue.`;
      addMessage(session, 'assistant', reply, { tag: 'OTP_REQUIRED', statusBadge: 'OTP Gate Active' });
      return { reply, toolCalls, snapshot: store.getSnapshot(session.sessionId) };
    }

    store.metrics.ragQueries += 1;
    const rag = retrievePolicyEvidence(session.policyId, text, 3);
    session.lastEvidence = rag.results;
    toolCalls.push({
      tool: 'retrievePolicyEvidence',
      status: rag.ambiguityDetected ? 'OK_AMBIGUITY_HIGH' : 'OK',
      clauses: rag.results.map((r) => r.clauseId)
    });
    store.logAudit({
      category: 'RAG_ENGINE',
      action: 'RETRIEVE_POLICY_CLAUSES',
      sessionId: session.sessionId,
      policyId: session.policyId,
      status: rag.ambiguityDetected ? 'AMBIGUITY_FLAGGED' : 'OK',
      request: { query: text },
      response: {
        policyVersion: rag.policyVersion,
        clauses: rag.results.map((r) => ({ clauseId: r.clauseId, score: r.score, ambiguityRisk: r.ambiguityRisk }))
      },
      detail: `Retrieved ${rag.results.length} grounded clause(s) from ${rag.policyVersion}.`
    });

    let reply;
    if (rag.ambiguityDetected && session.fnol.waterIngressSuspected) {
      reply = `I checked ${rag.policyId} (${rag.policyVersion}). Your policy has two different risk factors here: (1) accidental impact damage to the bumper is covered under Section I subject to deductibles (₹${rag.structuredSnapshot.compulsoryDeductible.toLocaleString('en-IN')} compulsory` +
        (rag.structuredSnapshot.voluntaryDeductible ? ` + ₹${rag.structuredSnapshot.voluntaryDeductible.toLocaleString('en-IN')} voluntary` : '') +
        `), and (2) engine damage after driving on a flooded road may fall under the water-ingress exclusion. Your policy schedule shows Engine & Hydrostatic Lock Protect is ${rag.structuredSnapshot.engineProtectActive ? 'ACTIVE' : 'NOT active'}. I cannot give a binding coverage confirmation because proximate cause requires fact-finding by a surveyor. Would you like me to connect you to a claims specialist with these clauses attached?`;
    } else {
      const s = rag.structuredSnapshot;
      const dedText = `₹${s.compulsoryDeductible.toLocaleString('en-IN')} compulsory deductible` +
        (s.voluntaryDeductible ? ` plus ₹${s.voluntaryDeductible.toLocaleString('en-IN')} voluntary deductible` : '');
      const zeroDepText = s.zeroDepActive
        ? 'Your Zero Depreciation add-on is active, so eligible plastic/fibre parts are assessed without standard depreciation.'
        : 'Zero Depreciation is not active on this policy, so standard depreciation applies.';
      const rentalText = s.rentalCoverActive
        ? 'Courtesy rental cover is listed as active subject to policy limits.'
        : 'Courtesy rental cover is NOT included in this policy.';
      reply = `Based on ${rag.policyId} (${rag.policyVersion}), accidental own-damage is covered subject to policy terms and exclusions. It carries a ${dedText}. ${zeroDepText} ${rentalText} Please note this is a policy explanation, not a binding claim approval — the final payable amount depends on inspection and assessment. Would you like me to register your claim intake now?`;
      session.fnol.readBackDone = true;
      reply += ` Just to confirm the details I have captured so far: ${formatFnolReadback(session.fnol)}.`;
    }

    addMessage(session, 'assistant', reply, {
      tag: rag.ambiguityDetected ? 'POLICY_AMBIGUOUS' : 'POLICY_GROUNDED',
      evidence: rag.results,
      corrections,
      statusBadge: rag.ambiguityDetected ? 'Ambiguity — Escalation Advised' : `Grounded (${rag.policyVersion})`
    });
    return { reply, toolCalls, evidence: rag.results, corrections, snapshot: store.getSnapshot(session.sessionId) };
  }

  // 7. PHOTO UPLOAD LINK / NEXT STEPS QUESTION
  if (/\b(photo|photos|upload\s+link|how\s+do\s+i\s+send|what\s+happens\s+next|inspection|appraisal|repair\s+network|garage|rental)\b/i.test(lower)) {
    session.intent = 'NEXT_STEPS_GUIDANCE';
    const claimId = session.activeClaimId;
    if (!claimId) {
      const reply = 'Before generating a secure photo-upload link, let us confirm and register your claim intake first so the photos attach to a real claim reference number.';
      addMessage(session, 'assistant', reply, { tag: 'GUIDANCE' });
      return { reply, toolCalls, snapshot: store.getSnapshot(session.sessionId) };
    }
    const linkRes = store.generateUploadLink(session, claimId);
    toolCalls.push({ tool: 'generateDocumentUploadLink', status: linkRes.ok ? 'OK_SIMULATED' : 'ERROR_503' });
    if (!linkRes.ok) {
      const reply = `I tried generating a secure upload link for ${claimId}, but the simulated Document Service is currently unavailable (HTTP 503). No link was sent and no photos are uploaded. You can retry later or ask me to connect you to a human specialist.`;
      addMessage(session, 'assistant', reply, { tag: 'UPLOAD_LINK_FAILED', statusBadge: 'Service Unavailable' });
      return { reply, toolCalls, snapshot: store.getSnapshot(session.sessionId) };
    }
    const checklist = policy ? policy.structured.requiredPhotos.join('; ') : 'front, rear, side angles, damage close-up, odometer';
    const garages = policy && policy.structured.cashlessGaragesNearCity.length
      ? policy.structured.cashlessGaragesNearCity.map((g) => `${g.name} (${g.distanceKm} km)`).join(', ')
      : 'available network garages once confirmed';
    const reply = `I have prepared a SIMULATED secure upload link for ${claimId} (${linkRes.body.channel}). To avoid piecemeal requests, please submit all initial items together: ${checklist}. Photo submission is currently PENDING your upload. Appraisal/inspection has NOT been booked yet — options will appear once photos are validated. Nearby demo repair network info (information only, not booked): ${garages}.`;
    addMessage(session, 'assistant', reply, { tag: 'CONNECTED_JOURNEY', statusBadge: 'Photos Pending · Nothing Booked' });
    return { reply, toolCalls, snapshot: store.getSnapshot(session.sessionId) };
  }

  // 8. CONFIRMATION & FNOL CLAIM SUBMISSION
  // Do NOT treat incidental "yes" during a barge-in correction (e.g. "And yes, the other driver was involved")
  // as confirmation to submit the claim! Require explicit submission intent or confirmation after read-back.
  const explicitSubmitIntent = /\b(register\s+(my\s+)?claim|submit\s+(my\s+)?claim|go\s+ahead\s+and\s+register|confirm\s+and\s+submit|details\s+look\s+correct|please\s+(go\s+ahead|proceed|register|submit))\b/i.test(lower);
  const simpleConfirmAfterReadback = session.fnol.readBackDone && !isInterrupt && !corrections.length && /^\s*(yes|yep|confirm|correct|looks\s+good|proceed|go\s+ahead)[.!,\s]*$/i.test(lower);
  const isConfirming = !isInterrupt && !corrections.length && (explicitSubmitIntent || simpleConfirmAfterReadback);
  if (isConfirming && (session.fnol.incidentType || session.fnol.vehicleDamage.length > 0)) {
    session.intent = 'CREATE_CLAIM_FNOL';
    session.fnol.confirmedByCustomer = true;

    const idempKey = `IDEM-${session.sessionId}-${session.fnol.policyId}-${session.fnol.incidentDate || 'NA'}-${session.fnol.incidentType || 'CLM'}`;
    const result = store.createClaim(session, {
      policyId: session.fnol.policyId,
      incidentDate: session.fnol.incidentDate || '2026-12-21',
      incidentTime: session.fnol.incidentTime || 'To be confirmed',
      location: session.fnol.location || (policy ? policy.customer.city : 'To be confirmed'),
      incidentType: session.fnol.incidentType || 'COLLISION',
      vehicleDamage: session.fnol.vehicleDamage.length ? session.fnol.vehicleDamage : ['GENERAL_DAMAGE'],
      injuriesReported: Boolean(session.fnol.injuriesReported),
      thirdPartyInvolved: session.fnol.thirdPartyInvolved === true,
      policeReport: session.fnol.policeReport,
      waterIngressSuspected: session.fnol.waterIngressSuspected
    }, idempKey);

    toolCalls.push({
      tool: 'createClaim',
      status: result.ok ? (result.body.idempotentReplay ? 'OK_IDEMPOTENT_REPLAY' : 'OK_201') : 'ERROR_503',
      ref: result.ok ? result.body.claimId : null
    });

    if (!result.ok) {
      const reply = 'I tried to submit your claim intake, but the Claims API is currently unavailable (simulated HTTP 503). Your claim has NOT been registered yet — no reference number was created. We can retry shortly or transfer you to a human specialist with your details attached.';
      addMessage(session, 'assistant', reply, { tag: 'CLAIMS_API_FAILURE', statusBadge: 'NOT Registered (API Error)' });
      return { reply, toolCalls, snapshot: store.getSnapshot(session.sessionId) };
    }

    const replayNote = result.body.idempotentReplay
      ? ' (Duplicate submission prevented — returning your existing reference.)'
      : '';
    // Automatically prepare simulated upload link so Panel 3 (Connected Claim Journey) is immediately actionable
    const linkRes = store.generateUploadLink(session, result.body.claimId);
    const checklist = policy ? policy.structured.requiredPhotos.join('; ') : 'front, rear, side angles, impact close-up, odometer';
    session.fnol.lastAskedField = 'journey_photos';
    const reply = `Your FNOL claim intake is registered (simulated backend). Reference: ${result.body.claimId}${replayNote}. Remember: this is NOT final claim approval. Connected Claim Journey (Panel 3): (1) Claim Intake — COMPLETED, (2) Photo Submission — PENDING${linkRes.ok ? ` (simulated link ready; please upload together: ${checklist})` : ' (upload service unavailable right now)'}, (3) Photo Validation — awaiting photos, (4) Appraisal / Inspection — NOT BOOKED until confirmed, (5) Repair & Rental Network — INFO ONLY (not booked). Use "+ Upload 2 Valid JPGs" in Panel 3 to continue!`;
    addMessage(session, 'assistant', reply, {
      tag: 'CLAIM_REGISTERED',
      claimId: result.body.claimId,
      statusBadge: result.body.idempotentReplay ? 'Idempotent Replay' : `Registered · ${result.body.claimId}`
    });
    return { reply, toolCalls, snapshot: store.getSnapshot(session.sessionId) };
  }

  // 9. BARGE-IN / CORRECTION FEEDBACK
  if (corrections.length > 0) {
    session.intent = 'CORRECTION_CAPTURED';
    const summary = corrections.map((c) => `${c.field} updated from ${c.from} to ${c.to}`).join(', ');
    toolCalls.push({ tool: 'updateFnolDraft', status: 'CORRECTED', fields: corrections.map((c) => c.field) });
    const nextStep = getNextMissingFnolStep(session.fnol);
    if (nextStep) {
      session.fnol.lastAskedField = nextStep.field;
      const reply = `Got it — updated right away: ${summary}. Next step (${nextStep.stepNum}/8): ${nextStep.prompt}`;
      addMessage(session, 'assistant', reply, {
        tag: 'CORRECTION_ACKNOWLEDGED',
        corrections,
        statusBadge: `Corrected · Step ${nextStep.stepNum}/8`
      });
      return { reply, toolCalls, corrections, snapshot: store.getSnapshot(session.sessionId) };
    }
    const reply = `Got it — I stopped and updated that right away: ${summary}. Let me read back all captured details: ${formatFnolReadback(session.fnol)}. Do these details look correct? Say "yes" or "confirm" to register your claim intake, or ask about coverage first.`;
    session.fnol.readBackDone = true;
    session.fnol.lastAskedField = 'confirm';
    addMessage(session, 'assistant', reply, {
      tag: 'CORRECTION_ACKNOWLEDGED',
      corrections,
      statusBadge: `Corrected: ${corrections.map((c) => c.field).join(', ')}`
    });
    return { reply, toolCalls, corrections, snapshot: store.getSnapshot(session.sessionId) };
  }

  // 10. NATURAL GREETING BEFORE INTAKE STARTS
  // (Say "Hello! How can I help you today?" instead of jumping straight into Step 1/8!)
  const isGreeting = /^[\s,!.]*((hi+|hello+|hey+|good\s+(morning|afternoon|evening)|namaste)[\s,!.]*)+$/i.test(text);
  const hasClaimStartIntent = Boolean(
    session.fnol.incidentType ||
    session.fnol.vehicleDamage.length > 0 ||
    session.fnol.injuriesReported !== null ||
    /\b(accident|collision|claim|file\s+a?\s*claim|start\s+(a\s+)?claim|report\s+(an?\s+)?(accident|incident|claim)|fnol|damage|damaged|hit\s+my|crash|bumper|flood|scrape|windshield)\b/i.test(lower)
  );

  if (hasClaimStartIntent && !session.fnol.intakeStarted) {
    session.fnol.intakeStarted = true;
  }

  if (!session.activeClaimId && !session.fnol.intakeStarted) {
    if (isGreeting) {
      session.intent = 'GREETING';
      const reply = `Hello! I'm happy to help you with ${session.policyId}. How can I help you today? You can tell me about an accident to start a claim, ask a policy coverage question, check claim status, or ask to speak with a live specialist.`;
      addMessage(session, 'assistant', reply, { tag: 'GREETING', statusBadge: 'How can I help?' });
      return { reply, toolCalls: [], snapshot: store.getSnapshot(session.sessionId) };
    }
    session.intent = 'GENERAL_GUIDANCE';
    const reply = `I'm here to help with ${session.policyId}. Would you like to report an accident and start a claim, ask about your policy coverage, check an existing claim status, or speak with a live specialist?`;
    addMessage(session, 'assistant', reply, { tag: 'GUIDANCE', statusBadge: 'Ready to Assist' });
    return { reply, toolCalls: [], snapshot: store.getSnapshot(session.sessionId) };
  }

  // 11. GUIDED STEP-BY-STEP FNOL FIELD COLLECTION (Panel 2: all 8 fields)
  if (!session.activeClaimId) {
    const nextStep = getNextMissingFnolStep(session.fnol);
    if (nextStep) {
      session.intent = nextStep.field === 'injuriesReported' ? 'SAFETY_CHECK' : 'CLAIM_INTAKE_COLLECTION';
      session.fnol.lastAskedField = nextStep.field;
      const startPhrase = (session.fnol.incidentType || session.fnol.vehicleDamage.length > 0)
        ? 'I am sorry that happened. '
        : 'Of course, I can help you start a claim intake right away. ';
      const prefix = nextStep.stepNum === 1 ? startPhrase : 'Got it — saved to Panel 2. ';
      const reply = `${prefix}Step ${nextStep.stepNum}/8 — ${nextStep.prompt}`;
      addMessage(session, 'assistant', reply, {
        tag: nextStep.field === 'injuriesReported' ? 'SAFETY_FIRST' : 'FOLLOW_UP',
        statusBadge: `FNOL Step ${nextStep.stepNum}/8`
      });
      return { reply, toolCalls: [{ tool: 'updateFnolDraft', status: 'OK', nextField: nextStep.field }], snapshot: store.getSnapshot(session.sessionId) };
    }

    // All 8 fields captured -> Read back & ask confirmation to register FNOL
    session.intent = 'READ_BACK_CONFIRMATION';
    session.fnol.readBackDone = true;
    session.fnol.lastAskedField = 'confirm';
    const waterNote = session.fnol.waterIngressSuspected
      ? ' Note: Because water/flood risk was reported, coverage may depend on exclusions and specialist review.'
      : '';
    const reply = `All 8 FNOL fields are now captured in Panel 2! Here is my read-back: ${formatFnolReadback(session.fnol)}.${waterNote} Do these details look correct? Say "yes" or "confirm" to submit your claim intake, or tell me any field to correct.`;
    addMessage(session, 'assistant', reply, { tag: 'READ_BACK_CONFIRMATION', statusBadge: 'Awaiting Confirmation' });
    return { reply, toolCalls: [{ tool: 'prepareFnolReadback', status: 'OK' }], snapshot: store.getSnapshot(session.sessionId) };
  }

  // 11. AFTER FNOL REGISTERED -> CONNECTED CLAIM JOURNEY GUIDANCE (Panel 3)
  session.intent = 'CONNECTED_JOURNEY_GUIDE';
  const claim = store.claims.get(session.activeClaimId);
  const photoDone = claim && claim.journey.photos.state === 'COMPLETED';
  const reply = photoDone
    ? `Your claim ${session.activeClaimId} has photos uploaded (${claim.journey.validation.label}). Current Panel 3 status — Appraisal/Inspection: NOT BOOKED until confirmed. Repair & Rental Network: INFO ONLY (not booked). You can ask for a live specialist anytime.`
    : `Your claim ${session.activeClaimId} is registered! Next step in Panel 3 (Connected Claim Journey): Photo Submission is PENDING. Click "+ Upload 2 Valid JPGs" in Panel 3 to run simulated photo validation (Appraisal stays NOT BOOKED and Repair/Rental stays INFO ONLY).`;
  addMessage(session, 'assistant', reply, { tag: 'CONNECTED_JOURNEY', statusBadge: photoDone ? 'Inspection Not Booked' : 'Photos Pending' });
  return { reply, toolCalls, snapshot: store.getSnapshot(session.sessionId) };
}

module.exports = { handleTurn };
