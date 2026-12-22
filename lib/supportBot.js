'use strict';

const { getPolicyById } = require('../data/policies');

/**
 * USAA Claims (Demo Portal) Support Chatbot Engine.
 * Provides grounded, honest support answers using live session & claims state.
 * Never fabricates claim approvals, repair bookings, or rental reservations.
 */
function answerSupportMessage(store, sessionId, userMessage, authUser) {
  const text = String(userMessage || '').trim();
  const lower = text.toLowerCase();
  const session = store.getOrCreateSession(sessionId || store.defaultSessionId);
  const policyId = session.policyId || (authUser && authUser.policyId) || 'POL-1001';
  const policy = getPolicyById(policyId);
  const activeClaim = session.activeClaimId ? store.claims.get(session.activeClaimId) : null;
  const openHistorical = policy ? policy.claimHistory.filter((c) => c.status !== 'CLOSED_SETTLED') : [];

  let reply = '';
  let tag = 'SUPPORT_INFO';
  let actions = [];

  if (!text) {
    return {
      reply: 'Ask me about filing a claim, checking claim status, required photos, deductibles, roadside assistance, or talking to a live claims specialist.',
      tag,
      actions: []
    };
  }

  const isMember = Boolean(authUser && authUser.role !== 'SPECIALIST');
  const consentOk = session.consent.status === 'GRANTED';
  const otpOk = Boolean(session.auth.otpVerified);
  const step1Complete = consentOk && otpOk;

  // Always allow Emergency guidance, Call options, Human Specialist transfer, and Privacy/Consent Q&A
  const isEmergency = /\b(injur|hurt|ambulance|hospital|bleed|emergency|medical|police)\b/i.test(lower);
  const isCallQuery = /\b(call|phone|dial|callback|call\s+back|customer\s+care|toll[- ]?free|helpline|ring|speak\s+by\s+phone)\b/i.test(lower);
  const isHumanQuery = /\b(human|agent|specialist|manager|representative|live\s+person|talk\s+to\s+someone|escalat|transfer)\b/i.test(lower);
  const isPrivacyExplain = /\b(what\s+is\s+(otp|consent)|why\s+(otp|consent)|privacy|dpdp|irdai|ai\s+notice|security|step\s*1)\b/i.test(lower);

  if (!step1Complete && !isEmergency && !isCallQuery && !isHumanQuery && !isPrivacyExplain) {
    const consentLine = consentOk
      ? '• Consent Notice: **✅ Accepted**'
      : (session.consent.status === 'DECLINED'
          ? '• Consent Notice: **✕ Declined** (click **Accept Consent** to continue with AI)'
          : '• Consent Notice: **⏳ Pending** (click **Accept Consent**)');
    const otpLine = otpOk
      ? '• OTP Identity Check: **✅ Verified**'
      : '• OTP Identity Check: **🔒 Locked** (click **Send OTP** & **Verify**)';
    reply = `Before I can answer policy questions, check claim status, or proceed with your request, please complete **Step 1 — Identity, AI Notice & Consent**:\n${consentLine}\n${otpLine}\n\nClick **Complete Step 1** below to finish verification, or choose **Call Care / Live Transfer** anytime.`;
    actions = [
      { label: '✓ Complete Step 1', type: 'step1' },
      { label: '📞 Call Care', type: 'call' },
      { label: 'Request Live Transfer', type: 'transfer' }
    ];
    return { reply, tag: 'STEP1_REQUIRED', actions };
  }

  // Greeting
  if (/^(hi|hello|hey|good\s+(morning|afternoon|evening))\b/i.test(lower)) {
    const first = authUser ? authUser.displayName.split(' ')[0] : 'there';
    reply = `Hello ${first}! I am the USAA Claims Support Bot (simulated demo). I can help you start a voice claim, check your claim status, list required photos, explain how deductibles work, or connect you to a live claims specialist.`;
    actions = [
      { label: 'Start Voice Claim', type: 'nav', target: 'experience' },
      { label: 'Check Claim Status', type: 'ask', prompt: 'What is my claim status?' },
      { label: 'Required Photos', type: 'ask', prompt: 'What photos do I need to upload?' }
    ];
    return { reply, tag: 'GREETING', actions };
  }

  // In-app voice call / customer care phone / callback options
  if (/\b(call|phone|dial|callback|call\s+back|customer\s+care|toll[- ]?free|helpline|ring|speak\s+by\s+phone)\b/i.test(lower)) {
    tag = 'CALL_OPTIONS';
    reply = 'You can connect with **USAA Claims Customer Care** in 3 ways (simulated demo):\n• **In-App Voice Call (Recommended):** Start a live browser softphone call right inside the portal with your policy and chat summary attached.\n• **Scheduled Callback:** Pick a convenient time slot and receive a callback confirmation ID.\n• **Direct Toll-Free + Pre-Verified PIN:** Dial `1800-000-DEMO` with a 4-digit PIN so you never repeat your story.';
    actions = [
      { label: '📞 Open Call Options', type: 'call' },
      { label: 'Request Live Transfer', type: 'transfer' }
    ];
    return { reply, tag, actions };
  }

  // Human specialist / agent handoff
  if (/\b(human|agent|specialist|manager|representative|live\s+person|talk\s+to\s+someone|escalat|transfer)\b/i.test(lower)) {
    tag = 'HANDOFF_OPTION';
    reply = 'I can connect you with a live claims specialist right away without making you repeat your story. Click **Request Live Transfer** below to create a warm handoff with your policy ID and conversation summary.';
    actions = isMember
      ? [{ label: 'Request Live Transfer', type: 'transfer' }]
      : [
          { label: 'Request Live Transfer', type: 'transfer' },
          { label: 'Open Specialist Console', type: 'nav', target: 'specialist' }
        ];
    return { reply, tag, actions };
  }

  // Claim status
  if (/\b(status|track|where\s+is\s+my\s+claim|progress|update|open\s+claim|clm-)\b/i.test(lower)) {
    tag = 'CLAIM_STATUS';
    if (!session.auth.otpVerified && !(authUser && authUser.role === 'SPECIALIST')) {
      reply = `For your privacy, detailed claim status for ${policyId} is locked until step-up OTP verification is completed inside **02.D1 Voice Claims**. Once verified, I can show live status updates (completed, pending, or not booked).`;
      actions = [{ label: 'Verify OTP in Voice Claims', type: 'nav', target: 'experience' }];
      return { reply, tag: 'OTP_REQUIRED', actions };
    }
    if (activeClaim) {
      const fin = activeClaim.financials && activeClaim.financials.netPayable !== null
        ? `\n• Net Payable: **₹${activeClaim.financials.netPayable.toLocaleString('en-IN')}** (after ₹${activeClaim.financials.deductibleApplied.toLocaleString('en-IN')} deductible)`
        : '';
      reply = `Live status for **${activeClaim.claimId}** (${activeClaim.statusLabel}):\n• **Pending With:** ${activeClaim.pendingWith || 'SPECIALIST'}\n• **Details:** ${activeClaim.pendingReason || activeClaim.journey.intake.label}${fin}\n• Appraisal: ${activeClaim.journey.appraisal.label}`;
      actions = [{ label: 'Track My Claims →', type: 'nav', target: 'tracking' }];
      return { reply, tag, actions };
    }
    if (openHistorical.length > 0) {
      const c = openHistorical[0];
      const liveC = store.claims.get(c.claimId);
      reply = liveC
        ? `Live status for **${liveC.claimId}** (${liveC.statusLabel}):\n• **Pending With:** ${liveC.pendingWith}\n• **Details:** ${liveC.pendingReason}`
        : `You have an existing open synthetic claim on ${policyId}: **${c.claimId}** (${c.status}) — ${c.note}`;
      actions = [
        { label: 'Track My Claims →', type: 'nav', target: 'tracking' },
        { label: 'Request Live Transfer', type: 'transfer' }
      ];
      return { reply, tag, actions };
    }
    reply = `There are no active FNOL claims registered yet for ${policyId} in this demo session. Would you like to start a new voice claim intake?`;
    actions = [{ label: 'Start Voice Claim (FNOL)', type: 'nav', target: 'experience' }];
    return { reply, tag, actions };
  }

  // How to file / start FNOL
  if (/\b(file|start|report|new\s+claim|accident|collision|fnol|hit|damage)\b/i.test(lower)) {
    tag = 'FILE_CLAIM';
    reply = 'You can file a First Notice of Loss (FNOL) naturally by speaking or typing in **02.D1 Voice Claims**. First confirm everyone is safe, then our assistant checks your consent/OTP, collects incident details (you can interrupt or correct anytime), reads them back for confirmation, and submits an idempotent intake record.\n\nReminder: FNOL registration initiates the claim — it is not final claim approval.';
    actions = [
      { label: 'Go to Voice Claims (FNOL)', type: 'nav', target: 'experience' },
      { label: 'Required Documents', type: 'ask', prompt: 'What photos do I need to upload?' }
    ];
    return { reply, tag, actions };
  }

  // Required photos / documents
  if (/\b(photo|photos|picture|document|doc|upload|checklist|submit)\b/i.test(lower)) {
    tag = 'DOCUMENTS';
    const list = policy ? policy.structured.requiredPhotos : [
      'Front view with registration plate',
      'Rear view showing damaged area',
      'Left and right 45-degree side angles',
      'Close-up of impact area',
      'Odometer / dashboard reading'
    ];
    reply = `To avoid piecemeal document requests, here is the consolidated photo checklist for **${policyId}** (simulated):\n• ${list.join('\n• ')}\n\nOnce your FNOL claim is registered, you can simulate uploading valid JPG/PNG files or test format validation in the Connected Claim Journey panel.`;
    actions = [{ label: 'Open Photo Upload Panel', type: 'nav', target: 'experience' }];
    return { reply, tag, actions };
  }

  // Deductible / coverage / flood / engine
  if (/\b(deductible|cover|coverage|excess|flood|water|engine|depreciation|exclusion|policy|pay|cost)\b/i.test(lower)) {
    tag = 'POLICY_INFO';
    if (!session.auth.otpVerified && !(authUser && authUser.role === 'SPECIALIST')) {
      reply = `I cannot reveal policy-specific deductibles, add-ons, or exclusions for **${policyId}** until you complete step-up OTP verification in **02.D1 Voice Claims**. Generally, own-damage coverage depends on policy terms, deductibles, and surveyor assessment — I never give binding claim approval.`;
      actions = isMember
      ? [{ label: 'Verify OTP in Voice Claims', type: 'nav', target: 'experience' }]
      : [
          { label: 'Verify OTP in Voice Claims', type: 'nav', target: 'experience' },
          { label: 'Open RAG Policy Explorer', type: 'nav', target: 'evidence' }
        ];
      return { reply, tag: 'OTP_REQUIRED', actions };
    }
    const ded = policy ? `₹${policy.structured.compulsoryDeductible.toLocaleString('en-IN')} compulsory` + (policy.structured.voluntaryDeductible ? ` + ₹${policy.structured.voluntaryDeductible.toLocaleString('en-IN')} voluntary` : '') : 'see policy schedule';
    const eng = policy ? Boolean(policy.structured.addons.find((a) => a.code === 'ENGINE_PROTECT' && a.active)) : false;
    reply = `Verified snapshot for **${policyId}** (${policy?.policyVersion}):\n• Deductible: **${ded}**\n• Engine & Hydrostatic Lock Protect: **${eng ? 'ACTIVE' : 'NOT Active'}**\n\nImportant: Policy explanations are informational only — not a binding coverage decision. For complex exclusions (like flood/water ingress), please speak with a specialist.`;
    actions = isMember
      ? [{ label: 'Talk to a Specialist', type: 'transfer' }]
      : [
          { label: 'Query RAG Explorer (D2)', type: 'nav', target: 'evidence' },
          { label: 'Talk to a Specialist', type: 'transfer' }
        ];
    return { reply, tag, actions };
  }

  // Rental / garage / roadside / towing
  if (/\b(rental|courtesy|garage|repair|workshop|cashless|tow|roadside|rsa|cab|taxi)\b/i.test(lower)) {
    tag = 'NETWORK_INFO';
    const garages = policy && policy.structured.cashlessGaragesNearCity
      ? policy.structured.cashlessGaragesNearCity.map((g) => `${g.name} (${g.distanceKm} km)`).join(', ')
      : 'available network garages after confirmation';
    reply = `Here is **information only** (no garage, tow truck, or rental has been booked):\n• Demo network garages near ${policy?.customer.city || 'your city'}: ${garages}\n• Roadside assistance / rental eligibility depends on your verified policy add-ons and explicit booking confirmation after surveyor review.`;
    actions = [{ label: 'View Connected Journey', type: 'nav', target: 'experience' }];
    return { reply, tag, actions };
  }

  // Emergency / safety
  if (/\b(injur|hurt|ambulance|hospital|bleed|emergency|medical|police)\b/i.test(lower)) {
    tag = 'SAFETY_ALERT';
    reply = 'If anyone is injured or in danger, please contact emergency services immediately (**911** in US / **108 or 112** in India) before using this demo portal. When safe, you can continue your claim or connect directly to a live claims specialist.';
    actions = [{ label: 'Request Live Transfer', type: 'transfer' }];
    return { reply, tag, actions };
  }

  // Voice / barge-in / demo help
  if (/\b(voice|mic|microphone|interrupt|barge|repeat|demo|fault|simulate|outage)\b/i.test(lower)) {
    tag = 'DEMO_HELP';
    reply = isMember
      ? 'In **Voice Claims**, click **Speak to AI** (Chrome Web Speech API) to talk naturally, or press **Interrupt / Barge-in** (`Esc`) to cut in and correct details mid-sentence.'
      : 'In **02.D1 Voice Claims**, click **Speak to AI** (Chrome Web Speech API) to talk naturally, or press **Interrupt / Barge-in** (`Esc`) to cut in and correct details mid-sentence. You can also simulate ASR, Policy API, Claims API, or Upload outages inside **02.D2 Evidence & Controls**.';
    actions = isMember
      ? [{ label: 'Open Voice Claims', type: 'nav', target: 'experience' }]
      : [
          { label: 'Open Voice Claims', type: 'nav', target: 'experience' },
          { label: 'Open Failure Lab (D2)', type: 'nav', target: 'evidence' }
        ];
    return { reply, tag, actions };
  }

  // Consent / Privacy / OTP
  if (/\b(otp|consent|privacy|dpdp|irdai|data|record|security)\b/i.test(lower)) {
    tag = 'PRIVACY';
    reply = 'This demo uses **100% synthetic data** — no real personal information is collected or stored. Before showing sensitive policy data, it records consent (DPDP Rules 2025 aligned notice) and requires step-up OTP verification (enforced server-side with HTTP `403 OTP_REQUIRED`).';
    actions = isMember
      ? [{ label: 'Open Voice Claims', type: 'nav', target: 'experience' }]
      : [{ label: 'Inspect Audit Trail (D2)', type: 'nav', target: 'evidence' }];
    return { reply, tag, actions };
  }

  // Default fallback
  reply = `I'm the USAA Claims Support Bot (simulated demo). I can help with:\n• Filing a new auto claim (FNOL)\n• Checking claim status & photo checklist\n• Policy deductibles & coverage info\n• Demo garage/rental information (not booked)\n• Connecting you to a live claims specialist`;
  actions = [
    { label: 'Start Voice Claim', type: 'nav', target: 'experience' },
    { label: 'Check Claim Status', type: 'ask', prompt: 'What is my claim status?' },
    { label: 'Talk to a Specialist', type: 'transfer' }
  ];
  return { reply, tag: 'HELP_MENU', actions };
}

module.exports = { answerSupportMessage };
