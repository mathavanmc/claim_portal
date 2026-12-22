import { VoiceEngine } from './voice.js';
import { callAudio } from './audio.js';
import { WebRTCCallEngine } from './webrtc.js';
import { renderLoginView } from './views/login.js';
import { renderHomeView } from './views/home.js';
import { renderExperienceView, esc } from './views/experience.js';
import { renderSpecialistView } from './views/specialist.js';
import { renderCustomersView } from './views/customers.js';
import { renderEvidenceView } from './views/evidence.js';
import { renderTrackingView } from './views/tracking.js';
import { renderApprovalsView } from './views/approvals.js';

const TOKEN_STORAGE_KEY = 'usaa_claims_demo_token';

const state = {
  authToken: sessionStorage.getItem(TOKEN_STORAGE_KEY) || '',
  authUser: null,
  demoCredentials: [],
  loginError: '',
  loginUsername: '',
  showPassword: false,

  tab: 'home',
  profiles: [],
  scenarios: [],
  snapshot: null,
  auditLogs: [],
  demoOtpCode: '',
  lastIdempotencyKey: '',
  selectedHandoffId: null,
  ragPolicyId: 'POL-1002',
  ragQuery: 'My car was hit on a flooded road and later the engine stopped. Will everything be covered?',
  ragResult: null,
  auditFilter: 'ALL',

  // Support Chatbot widget state
  botOpen: false,
  botUnread: 1,
  botMessages: [],

  // Portal info & Live WebRTC / SSE state
  portalInfo: null,
  directoryCustomers: [],
  specSubTab: 'overview',
  specQueueFilter: 'ALL',
  specNotes: {},
  selectedClaimId: null,
  claimFilter: 'ALL',
  activeLiveCallId: null,
  rtcMediaState: 'idle',
  rtcMicLevel: 0,
  sseConnected: false,

  // In-App Voice Call & Customer Care modal state
  callModalOpen: false,
  callReason: 'General Claim Help',
  callbackSlot: 'ASAP (within 15 min)',
  softphoneMuted: false,
  softphoneKeypadOpen: false,
  callTickSec: 0
};

const topbar = document.getElementById('topbar');
const footerBar = document.getElementById('footerBar');
const userPill = document.getElementById('userPill');
const mainView = document.getElementById('mainView');
const toastStack = document.getElementById('toastStack');
const handoffBadge = document.getElementById('handoffBadge');
const faultIndicator = document.getElementById('faultIndicator');
const faultBanner = document.getElementById('faultBanner');

const chatbotRoot = document.getElementById('chatbotRoot');
const chatbotPanel = document.getElementById('chatbotPanel');
const chatbotMessages = document.getElementById('chatbotMessages');
const chatbotBadge = document.getElementById('chatbotBadge');
const callModal = document.getElementById('callModal');
const callModalContent = document.getElementById('callModalContent');
const softphoneRoot = document.getElementById('softphoneRoot');

let callTimerInterval = null;
let eventSource = null;

const rtc = new WebRTCCallEngine({
  sendSignal: (callId, type, payload) =>
    api(`/api/calls/${callId}/signal`, {
      method: 'POST',
      body: JSON.stringify({ type, payload })
    }),
  fetchSignals: async (callId) => {
    const r = await api(`/api/calls/${callId}/signals`);
    return r.ok ? r.data : { signals: null };
  },
  onStatus: (s) => {
    state.rtcMediaState = s;
    const badgeEl = document.getElementById('spMediaBadge');
    if (badgeEl) {
      badgeEl.textContent =
        s === 'live' ? '🎙 Live 2-Way Audio' :
        s === 'requesting_mic' ? '🎤 Requesting Mic…' :
        s === 'connecting' ? '⟳ Connecting Audio…' :
        s === 'no_mic' ? 'No Mic (Live Signaling)' :
        'Standby';
    }
  },
  onLevel: (lvl) => {
    state.rtcMicLevel = lvl;
    const bar = document.getElementById('spMicBar');
    if (bar) bar.style.width = `${lvl}%`;
  },
  onError: (msg) => toast(msg, 'warning', 4800)
});

function connectLiveEvents() {
  disconnectLiveEvents();
  if (!state.authToken) return;
  try {
    eventSource = new EventSource(`/api/events?token=${encodeURIComponent(state.authToken)}`);
    eventSource.addEventListener('connected', () => {
      state.sseConnected = true;
    });
    eventSource.addEventListener('call_updated', async (ev) => {
      const payload = JSON.parse(ev.data || '{}');
      const call = payload.call;
      if (!call) return;
      const prev = state.snapshot?.activeCall?.status;
      await refreshScopedState();
      if (call.status === 'RINGING' && state.authUser?.role === 'SPECIALIST') {
        callAudio.playTone(660, 880, 260, 0.035);
        toast(`📞 Incoming live call ${call.callId} from ${call.memberName} (${call.policyId})`, 'warning', 6000);
      } else if (call.status === 'CONNECTED' && prev !== 'CONNECTED') {
        callAudio.playConnectedChime();
        state.activeLiveCallId = call.callId;
        toast(`✓ Connected live on ${call.callId}${call.assignedAgent ? ` with ${call.assignedAgent}` : ''}!`, 'success', 4500);
      } else if (call.status === 'ENDED') {
        callAudio.stopRingback();
        if (rtc.callId === call.callId) rtc.cleanup();
        if (state.activeLiveCallId === call.callId) state.activeLiveCallId = null;
        toast(`Call ${call.callId} ended.`, 'info', 3000);
      }
      render();
    });
    eventSource.addEventListener('handoff_updated', async () => {
      await refreshScopedState();
      render();
    });
    eventSource.addEventListener('claim_updated', async (ev) => {
      const payload = JSON.parse(ev.data || '{}');
      await refreshScopedState();
      if (payload.claim) {
        toast(`📋 Claim ${payload.claim.claimId} updated: ${payload.claim.statusLabel}`, 'info', 4500);
      }
      render();
    });
    eventSource.addEventListener('rtc_signal', (ev) => {
      const msg = JSON.parse(ev.data || '{}');
      rtc.handleRemoteSignal(msg);
    });
    eventSource.onerror = () => {
      state.sseConnected = false;
    };
  } catch { /* ignore */ }
}

function disconnectLiveEvents() {
  if (eventSource) {
    try { eventSource.close(); } catch { /* ignore */ }
    eventSource = null;
  }
  state.sseConnected = false;
}

async function refreshScopedState() {
  if (!state.authUser) return;
  const r = await api(`/api/state?sessionId=${encodeURIComponent(state.snapshot?.session?.sessionId || '')}`);
  if (r.ok && r.data.snapshot) {
    state.snapshot = r.data.snapshot;
    if (r.data.auditLogs) state.auditLogs = r.data.auditLogs;
  }
}

function toast(message, kind = 'info', ms = 4200) {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = message;
  toastStack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.25s ease';
    setTimeout(() => el.remove(), 260);
  }, ms);
}

const voice = new VoiceEngine({
  onStateChange: () => {
    if (state.authUser && state.tab === 'experience') updateVoiceControlsOnly();
  },
  onTranscript: (text, meta) => {
    sendTurn(text, meta);
  },
  onError: (msg) => toast(msg, 'warning', 5000)
});

async function api(path, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(state.authToken ? { Authorization: `Bearer ${state.authToken}` } : {}),
    ...(options.headers || {})
  };
  const res = await fetch(path, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

function seedBotGreeting() {
  const first = state.authUser
    ? state.authUser.displayName.replace(' (Synthetic)', '').replace(' (Demo Specialist)', '').split(' ')[0]
    : 'there';
  const step1Done = state.snapshot?.session?.consent?.status === 'GRANTED' && Boolean(state.snapshot?.session?.auth?.otpVerified);
  state.botMessages = [
    {
      role: 'bot',
      text: step1Done
        ? `Hi ${first}! Welcome to USAA Claims Support (simulated demo). Step 1 is complete — ask me how to file a claim, check claim status, view required photos, or transfer to a live specialist.`
        : `Hi ${first}! I am the USAA Claims Support Bot (an AI assistant, simulated demo). Before I can answer claim or policy questions, please complete **Step 1 — Identity, AI Notice & Consent** (Accept Consent + OTP Verification).`,
      actions: step1Done
        ? [
            { label: 'Start Voice Claim', type: 'nav', target: 'experience' },
            { label: 'Photo Checklist', type: 'ask', prompt: 'What photos do I need to upload?' }
          ]
        : [
            { label: '✓ Complete Step 1', type: 'step1' },
            { label: '📞 Call Care', type: 'call' }
          ]
    }
  ];
  state.botUnread = 1;
}

function formatBotText(text) {
  return esc(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}

function renderChatbot() {
  // Support Chatbot is a Customer Portal feature only — hidden for Specialists!
  if (!state.authUser || state.authUser.role === 'SPECIALIST') {
    chatbotRoot.hidden = true;
    return;
  }
  chatbotRoot.hidden = false;
  chatbotPanel.hidden = !state.botOpen;
  chatbotBadge.hidden = state.botOpen || state.botUnread === 0;
  chatbotBadge.textContent = String(state.botUnread);

  chatbotMessages.innerHTML = state.botMessages.map((m) => `
    <div class="bot-msg ${m.role === 'user' ? 'user' : 'bot'}">
      <div>${formatBotText(m.text)}</div>
      ${(m.actions && m.actions.length) ? `
        <div class="bot-actions">
          ${m.actions.map((a) => `
            <button type="button" class="bot-action-btn" data-bot-action="${esc(a.type)}" data-bot-target="${esc(a.target || '')}" data-bot-prompt="${esc(a.prompt || '')}">
              ${esc(a.label)}
            </button>
          `).join('')}
        </div>
      ` : ''}
    </div>
  `).join('');
  chatbotMessages.scrollTop = chatbotMessages.scrollHeight;

  chatbotMessages.querySelectorAll('[data-bot-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const type = btn.dataset.botAction;
      if (type === 'nav') {
        state.tab = btn.dataset.botTarget;
        state.botOpen = false;
        render();
      } else if (type === 'ask') {
        sendBotMessage(btn.dataset.botPrompt);
      } else if (type === 'transfer') {
        state.botOpen = false;
        triggerManualTransfer(true);
      } else if (type === 'call') {
        state.botOpen = false;
        openCallModal();
      } else if (type === 'step1') {
        state.botOpen = false;
        state.tab = 'experience';
        render();
        setTimeout(() => {
          const panel = document.getElementById('stepOnePanel');
          if (panel) {
            panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
            panel.classList.remove('step1-pulse');
            void panel.offsetWidth;
            panel.classList.add('step1-pulse');
          }
        }, 60);
      }
    });
  });
}

function openChatbot() {
  state.botOpen = true;
  state.botUnread = 0;
  renderChatbot();
  setTimeout(() => document.getElementById('chatbotInput')?.focus(), 50);
}

async function sendBotMessage(message) {
  const clean = String(message || '').trim();
  if (!clean) return;
  state.botMessages.push({ role: 'user', text: clean });
  renderChatbot();

  const { ok, data } = await api('/api/support-bot', {
    method: 'POST',
    body: JSON.stringify({
      sessionId: state.snapshot?.session?.sessionId,
      message: clean
    })
  });
  if (!ok) {
    state.botMessages.push({ role: 'bot', text: 'Sorry, the support bot could not reach the local backend.' });
    renderChatbot();
    return;
  }
  state.botMessages.push({ role: 'bot', text: data.reply, actions: data.actions || [] });
  if (data.auditLogs) state.auditLogs = data.auditLogs;
  renderChatbot();
}

function updateTopbarIndicators() {
  const loggedIn = Boolean(state.authUser);
  topbar.hidden = !loggedIn;
  footerBar.hidden = !loggedIn;
  mainView.classList.toggle('login-mode', !loggedIn);

  if (!loggedIn || !state.snapshot) {
    faultBanner.hidden = true;
    return;
  }

  userPill.hidden = false;
  userPill.textContent = `👤 ${state.authUser.displayName.replace(' (Synthetic)', '').replace(' (Demo Specialist)', '')}`;

  const isSpec = state.authUser.role === 'SPECIALIST';
  const btnHomeTab = document.querySelector('.nav-tab[data-tab="home"]');
  const btnExpTab = document.querySelector('.nav-tab[data-tab="experience"]');
  const btnTrackTab = document.querySelector('.nav-tab[data-tab="tracking"]');
  const btnSpecTab = document.querySelector('.nav-tab[data-tab="specialist"]');
  const btnApprTab = document.querySelector('.nav-tab[data-tab="approvals"]');
  const btnCustTab = document.querySelector('.nav-tab[data-tab="customers"]');
  const btnEvidTab = document.querySelector('.nav-tab[data-tab="evidence"]');
  const btnResetAll = document.getElementById('btnResetAll');
  const btnTopCallCare = document.getElementById('btnTopCallCare');

  // Strict role separation:
  // Customer sees ONLY Home, Voice Claims, Track My Claims, Call Care & Support Chat
  // Specialist sees ONLY Specialist Console, Claims Approval, Customer Directory, Evidence & Controls & Reset
  if (btnHomeTab) btnHomeTab.hidden = isSpec;
  if (btnExpTab) btnExpTab.hidden = isSpec;
  if (btnTrackTab) btnTrackTab.hidden = isSpec;
  if (btnTopCallCare) btnTopCallCare.hidden = isSpec;
  if (btnSpecTab) btnSpecTab.hidden = !isSpec;
  if (btnApprTab) btnApprTab.hidden = !isSpec;
  if (btnCustTab) btnCustTab.hidden = !isSpec;
  if (btnEvidTab) btnEvidTab.hidden = !isSpec;
  if (btnResetAll) btnResetAll.hidden = !isSpec;

  if (!isSpec && ['specialist', 'approvals', 'customers', 'evidence'].includes(state.tab)) {
    state.tab = 'home';
  }
  if (isSpec && ['home', 'experience', 'tracking'].includes(state.tab)) {
    state.tab = 'specialist';
  }

  const snap = state.snapshot;
  const pendingHandoffs = isSpec ? (snap.allHandoffs || []).filter((h) => h.status !== 'CONNECTED').length : 0;
  const ringingCalls = isSpec ? (snap.allCalls || []).filter((c) => c.status === 'RINGING' || c.status === 'CALLBACK_SCHEDULED').length : 0;
  const totalBadge = pendingHandoffs + ringingCalls;
  handoffBadge.hidden = !isSpec || totalBadge === 0;
  handoffBadge.textContent = String(totalBadge);

  const activeFaults = Object.entries(snap.faults || {})
    .filter(([, v]) => v)
    .map(([k]) => k.replace(/Down$/, '').toUpperCase());
  faultIndicator.hidden = !isSpec || activeFaults.length === 0;
  faultIndicator.textContent = `Fault Active: ${activeFaults.join(', ')}`;

  if (isSpec && activeFaults.length > 0) {
    faultBanner.hidden = false;
    faultBanner.innerHTML = `
      <span>⚠️ Simulated outage(s) enabled: <strong>${esc(activeFaults.join(', '))}</strong> — Assistant will report failures honestly instead of fabricating results.</span>
      <button class="btn btn-sm" id="btnClearFaults">Clear All Faults</button>
    `;
    document.getElementById('btnClearFaults')?.addEventListener('click', () => clearAllFaults());
  } else {
    faultBanner.hidden = true;
  }

  document.querySelectorAll('.nav-tab').forEach((btn) => {
    const isActive = btn.dataset.tab === state.tab;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-selected', String(isActive));
  });
}

function updateVoiceControlsOnly() {
  const btnMic = document.getElementById('btnMic');
  if (btnMic) {
    btnMic.classList.toggle('listening', voice.state === 'listening');
    btnMic.textContent = voice.state === 'listening' ? '⏹ Stop Listening' : '🎤 Speak to AI';
  }
  const dot = document.querySelector('.voice-dot');
  if (dot) {
    dot.classList.toggle('listening', voice.state === 'listening');
    dot.classList.toggle('speaking', voice.state === 'speaking');
  }
}

function renderCallModal() {
  if (!state.authUser || !state.callModalOpen) {
    callModal.hidden = true;
    return;
  }
  const policyId = state.snapshot?.session?.policyId || state.authUser.policyId;
  const phoneMasked = state.snapshot?.policyPublic?.phoneMasked || '+91-90000-XXXXX';
  const activeCall = state.snapshot?.activeCall;
  callModal.hidden = false;
  callModalContent.innerHTML = `
    <div class="modal-header">
      <div>
        <div style="font-size:16px;font-weight:800">📞 Connect with USAA Claims Customer Care</div>
        <div style="font-size:12px;color:rgba(255,255,255,0.82)">Policy <code class="mono" style="color:#fef3c7">${esc(policyId)}</code> · Your chat context &amp; consent status transfer automatically</div>
      </div>
      <button class="chatbot-close" id="btnCloseCallModal" aria-label="Close call options">✕</button>
    </div>
    <div class="modal-body">
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px">
        <label for="callReasonSelect" style="font-size:12.5px;font-weight:700">Reason for calling:</label>
        <select id="callReasonSelect" class="input" style="max-width:290px">
          ${['General Claim Help', 'Existing Claim Status', 'Coverage / Deductible Question', 'Photo Upload Issue', 'Urgent Accident Support'].map((r) => `
            <option value="${esc(r)}" ${state.callReason === r ? 'selected' : ''}>${esc(r)}</option>
          `).join('')}
        </select>
        <span class="badge badge-sim">Simulated Demo</span>
      </div>

      ${activeCall && activeCall.channel === 'TOLL_FREE_ASSIST' ? `
        <div style="padding:12px;border-radius:10px;background:#ecfdf5;border:1px solid #a7f3d0;margin-bottom:10px;font-size:12.5px">
          <strong>✓ Pre-Verified Call Reference Issued (${esc(activeCall.callId)})</strong><br/>
          Dial <code class="mono">${esc(activeCall.dialNumber)}</code> and enter PIN <strong class="mono">${esc(activeCall.verifyPin)}</strong> so the agent immediately sees your summary.
        </div>
      ` : ''}

      <div class="call-options-grid">
        <div class="call-opt-card primary">
          <div class="badge badge-emerald" style="align-self:flex-start">Recommended</div>
          <div class="call-opt-title">1. In-App Voice Call</div>
          <div class="call-opt-desc">Browser-based WebRTC softphone right inside the portal. Sends your policy, OTP status &amp; AI summary directly to the care specialist.</div>
          <button class="btn btn-emerald btn-sm" id="btnStartInAppCall">📞 Start In-App Call</button>
        </div>

        <div class="call-opt-card">
          <div class="badge badge-blue" style="align-self:flex-start">No Wait</div>
          <div class="call-opt-title">2. Schedule a Callback</div>
          <div class="call-opt-desc">Have Customer Care call your registered demo number <code class="mono">${esc(phoneMasked)}</code> at a time that works for you.</div>
          <select id="callbackSlotSelect" class="input" style="font-size:12px;padding:6px 8px">
            ${['ASAP (within 15 min)', 'Today 4:00 PM – 5:00 PM', 'Today 6:00 PM – 7:00 PM', 'Tomorrow Morning'].map((sl) => `
              <option value="${esc(sl)}" ${state.callbackSlot === sl ? 'selected' : ''}>${esc(sl)}</option>
            `).join('')}
          </select>
          <button class="btn btn-primary btn-sm" id="btnRequestCallback">🗓 Request Callback</button>
        </div>

        <div class="call-opt-card">
          <div class="badge badge-slate" style="align-self:flex-start">Direct Phone</div>
          <div class="call-opt-title">3. Toll-Free + Verify PIN</div>
          <div class="call-opt-desc">Prefer dialing from your mobile phone? Generate a 4-digit session PIN tied to your claim summary — zero repetition.</div>
          <div style="font-size:11.5px;color:var(--ink-muted)">Demo number: <strong class="mono">1800-000-DEMO</strong></div>
          <button class="btn btn-sm" id="btnIssuePin">🔑 Get Call PIN</button>
        </div>
      </div>

      <div style="margin-top:14px;padding:10px 12px;border-radius:8px;background:var(--surface-alt);border:1px solid var(--border);font-size:11.5px;color:var(--ink-secondary)">
        <strong>How calls connect in production:</strong> Option 1 uses <strong>WebRTC / VoIP SDK</strong> (e.g., Twilio Voice, Amazon Connect, Genesys) with signed session tokens; Option 2 triggers a <strong>PSTN outbound callback API</strong>; Option 3 passes a short-lived <strong>CTI screen-pop token / PIN</strong> so the agent never asks you to repeat your story. <em>(This local demo simulates queues without placing real phone calls.)</em>
      </div>
    </div>
  `;

  document.getElementById('btnCloseCallModal')?.addEventListener('click', () => {
    state.callModalOpen = false;
    renderCallModal();
  });
  document.getElementById('callReasonSelect')?.addEventListener('change', (e) => {
    state.callReason = e.target.value;
  });
  document.getElementById('callbackSlotSelect')?.addEventListener('change', (e) => {
    state.callbackSlot = e.target.value;
  });
  document.getElementById('btnStartInAppCall')?.addEventListener('click', () => createCareCall('IN_APP_VOICE'));
  document.getElementById('btnRequestCallback')?.addEventListener('click', () => createCareCall('CALLBACK_REQUEST'));
  document.getElementById('btnIssuePin')?.addEventListener('click', () => createCareCall('TOLL_FREE_ASSIST'));
}

function fmtDuration(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function syncCallTimer() {
  const c = state.snapshot?.activeCall;
  if (c && (c.status === 'RINGING' || c.status === 'CONNECTED')) {
    if (!callTimerInterval) {
      callTimerInterval = setInterval(() => {
        const cur = state.snapshot?.activeCall;
        if (!cur || (cur.status !== 'RINGING' && cur.status !== 'CONNECTED')) {
          clearInterval(callTimerInterval);
          callTimerInterval = null;
          return;
        }
        const ref = cur.connectedAt ? new Date(cur.connectedAt).getTime() : new Date(cur.createdAt).getTime();
        state.callTickSec = Math.max(0, Math.round((Date.now() - ref) / 1000));
        const tEl = document.getElementById('spTimer');
        if (tEl) tEl.textContent = fmtDuration(state.callTickSec);
      }, 1000);
    }
  } else if (callTimerInterval) {
    clearInterval(callTimerInterval);
    callTimerInterval = null;
  }
}

function getCurrentSoftphoneCall() {
  const all = state.snapshot?.allCalls || [];
  if (state.activeLiveCallId) {
    const match = all.find((c) => c.callId === state.activeLiveCallId && c.status !== 'ENDED');
    if (match) return match;
  }
  const active = state.snapshot?.activeCall;
  if (active && active.status !== 'ENDED') return active;
  if (state.authUser?.role === 'SPECIALIST') {
    return all.find((c) => c.status === 'CONNECTED') || null;
  }
  return null;
}

function renderSoftphone() {
  const call = getCurrentSoftphoneCall();
  if (!state.authUser || !call || call.status === 'ENDED') {
    softphoneRoot.hidden = true;
    callAudio.stopRingback();
    syncCallTimer();
    return;
  }
  softphoneRoot.hidden = false;
  syncCallTimer();

  const isRinging = call.status === 'RINGING';
  const isConnected = call.status === 'CONNECTED';
  const statusLabel = isRinging ? 'Ringing (Live Queue)' :
    isConnected ? 'Connected Live' :
    call.status === 'CALLBACK_SCHEDULED' ? 'Callback Scheduled' :
    'Call PIN Ready';

  const mediaText =
    state.rtcMediaState === 'live' ? '🎙 Live 2-Way Audio' :
    state.rtcMediaState === 'requesting_mic' ? '🎤 Requesting Mic…' :
    state.rtcMediaState === 'connecting' ? '⟳ Connecting Audio…' :
    state.rtcMediaState === 'no_mic' ? 'No Mic (Live Signaling)' :
    (isRinging ? 'Waiting for Peer…' : 'Audio Ready');

  softphoneRoot.innerHTML = `
    <div class="softphone-card" role="region" aria-label="In-App Customer Care Softphone">
      <div class="sp-top">
        <div class="sp-status">
          <span class="sp-dot ${isConnected ? 'connected' : isRinging ? '' : 'scheduled'}"></span>
          <span>${esc(statusLabel)}</span>
        </div>
        <span class="sp-timer" id="spTimer">${isRinging || isConnected ? fmtDuration(state.callTickSec) : esc(call.verifyPin)}</span>
      </div>
      <div class="sp-title">${state.authUser.role === 'SPECIALIST' ? esc(call.memberName) : 'USAA Claims Customer Care'}</div>
      <div class="sp-sub">
        ${esc(call.callId)} · ${esc(call.policyId)}
        ${isConnected && call.assignedAgent ? `<br/>Agent: <strong>${esc(call.assignedAgent)}</strong>` : ''}
        ${isRinging ? `<br/>Ringing live Specialist Portal (<strong>localhost:${esc(state.portalInfo?.specialistPort || 9000)}</strong>)…` : ''}
        ${call.status === 'CALLBACK_SCHEDULED' ? `<br/>Slot: <strong>${esc(call.callbackSlot)}</strong>` : ''}
      </div>

      ${(isRinging || isConnected) ? `
        <div class="sp-media-row">
          <span id="spMediaBadge" class="sp-media-badge">${esc(mediaText)}</span>
        </div>
        <div class="mic-meter" title="Your live microphone level">
          <div class="mic-meter-bar" id="spMicBar" style="width:${state.rtcMicLevel}%"></div>
        </div>
      ` : ''}

      ${call.status === 'PIN_ISSUED' ? `
        <div class="pin-box">PIN ${esc(call.verifyPin)}</div>
        <div style="font-size:11px;color:rgba(255,255,255,0.75);text-align:center;margin-top:4px">${esc(call.dialNumber)}</div>
      ` : ''}

      <div class="sp-controls">
        <button class="sp-btn ${state.softphoneMuted ? 'active' : ''}" id="btnSpMute">${state.softphoneMuted ? '🔇 Muted' : '🎤 Mute'}</button>
        <button class="sp-btn ${state.softphoneKeypadOpen ? 'active' : ''}" id="btnSpKeypad">⌨ Keypad</button>
        <button class="sp-btn hangup" id="btnSpHangup">${isRinging || isConnected ? 'End Call' : 'Dismiss'}</button>
      </div>

      ${state.softphoneKeypadOpen ? `
        <div class="sp-keypad">
          ${['1','2','3','4','5','6','7','8','9','*','0','#'].map((k) => `
            <button type="button" class="sp-key" data-dtmf="${k}">${k}</button>
          `).join('')}
        </div>
      ` : ''}
    </div>
  `;

  document.getElementById('btnSpMute')?.addEventListener('click', () => {
    state.softphoneMuted = !state.softphoneMuted;
    callAudio.muted = state.softphoneMuted;
    rtc.setMuted(state.softphoneMuted);
    if (state.softphoneMuted) callAudio.stopRingback();
    renderSoftphone();
  });
  document.getElementById('btnSpKeypad')?.addEventListener('click', () => {
    state.softphoneKeypadOpen = !state.softphoneKeypadOpen;
    renderSoftphone();
  });
  document.getElementById('btnSpHangup')?.addEventListener('click', () => endCareCall(call.callId));
  softphoneRoot.querySelectorAll('[data-dtmf]').forEach((kBtn) => {
    kBtn.addEventListener('click', () => {
      callAudio.playDtmf(kBtn.dataset.dtmf);
      toast(`DTMF tone ${kBtn.dataset.dtmf} sent`, 'info', 1400);
    });
  });
}

function openCallModal() {
  state.callModalOpen = true;
  renderCallModal();
}

async function createCareCall(channel) {
  const { ok, data } = await api('/api/calls', {
    method: 'POST',
    body: JSON.stringify({
      sessionId: state.snapshot?.session?.sessionId,
      channel,
      reason: state.callReason,
      callbackSlot: state.callbackSlot
    })
  });
  if (!ok) {
    toast(data.message || 'Could not start call.', 'error');
    return;
  }
  state.snapshot = data.snapshot;
  if (data.auditLogs) state.auditLogs = data.auditLogs;
  state.callTickSec = 0;

  if (channel === 'IN_APP_VOICE') {
    state.callModalOpen = false;
    state.activeLiveCallId = data.call.callId;
    callAudio.startRingback();
    toast(`In-app call ${data.call.callId} ringing Specialist Portal (localhost:${state.portalInfo?.specialistPort || 9000})…`, 'success', 4500);
    render();
    rtc.startCaller(data.call.callId).catch((err) => {
      toast(`Audio setup notice: ${err.message}`, 'warning', 4500);
    });
    return;
  } else if (channel === 'CALLBACK_REQUEST') {
    state.callModalOpen = false;
    toast(`Callback ${data.call.callId} scheduled for ${state.callbackSlot}.`, 'success', 4500);
  } else {
    toast(`Call Reference PIN ${data.call.verifyPin} issued for 1800-000-DEMO.`, 'info', 5000);
  }
  render();
}

async function answerCareCall(callId) {
  const { ok, data } = await api(`/api/calls/${callId}/answer`, { method: 'POST', body: JSON.stringify({}) });
  if (!ok) {
    toast(data.message || 'Could not answer call.', 'error');
    return;
  }
  state.activeLiveCallId = callId;
  callAudio.playConnectedChime();
  state.snapshot = data.snapshot;
  if (data.auditLogs) state.auditLogs = data.auditLogs;
  toast(`Answered ${callId} — starting live 2-way WebRTC audio!`, 'success');
  render();
  rtc.answerAsCallee(callId).catch((err) => {
    toast(`Audio setup notice: ${err.message}`, 'warning', 4500);
  });
}

async function endCareCall(callId) {
  callAudio.stopRingback();
  rtc.cleanup();
  state.activeLiveCallId = null;
  const { ok, data } = await api(`/api/calls/${callId}/end`, { method: 'POST', body: JSON.stringify({}) });
  if (!ok) return;
  state.snapshot = data.snapshot;
  if (data.auditLogs) state.auditLogs = data.auditLogs;
  toast(`Call ${callId} ended.`, 'info', 2500);
  render();
}

function render() {
  updateTopbarIndicators();
  renderChatbot();
  renderCallModal();
  renderSoftphone();

  if (!state.authUser) {
    mainView.innerHTML = renderLoginView({
      demoCredentials: state.demoCredentials,
      loginError: state.loginError,
      loginUsername: state.loginUsername,
      showPassword: state.showPassword,
      portalInfo: state.portalInfo
    });
    bindLoginEvents();
    return;
  }

  if (!state.snapshot) return;

  if (state.tab === 'home') {
    mainView.innerHTML = renderHomeView({ ...state });
  } else if (state.tab === 'experience') {
    mainView.innerHTML = renderExperienceView({ ...state, voice });
    const canvas = document.getElementById('waveCanvas');
    if (canvas) voice.attachCanvas(canvas);
    const box = document.getElementById('transcriptBox');
    if (box) box.scrollTop = box.scrollHeight;
  } else if (state.tab === 'tracking') {
    mainView.innerHTML = renderTrackingView({ ...state });
  } else if (state.tab === 'specialist') {
    mainView.innerHTML = renderSpecialistView({ ...state });
  } else if (state.tab === 'approvals') {
    mainView.innerHTML = renderApprovalsView({ ...state });
  } else if (state.tab === 'customers') {
    mainView.innerHTML = renderCustomersView({ ...state });
  } else {
    mainView.innerHTML = renderEvidenceView({ ...state });
  }

  bindViewEvents();
}

function bindLoginEvents() {
  document.getElementById('btnTogglePw')?.addEventListener('click', () => {
    const curUser = document.getElementById('loginUsername')?.value || '';
    const curPass = document.getElementById('loginPassword')?.value || '';
    state.loginUsername = curUser;
    state.showPassword = !state.showPassword;
    render();
    const pwEl = document.getElementById('loginPassword');
    if (pwEl) pwEl.value = curPass;
  });

  document.getElementById('loginForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const u = document.getElementById('loginUsername')?.value.trim();
    const p = document.getElementById('loginPassword')?.value;
    await performLogin(u, p);
  });

  mainView.querySelectorAll('[data-action="fill-cred"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById('loginUsername').value = btn.dataset.username;
      document.getElementById('loginPassword').value = btn.dataset.password;
      state.loginUsername = btn.dataset.username;
      state.loginError = '';
      toast(`Filled demo credentials for ${btn.dataset.username}. Click Sign In.`, 'info', 2600);
    });
  });

  mainView.querySelectorAll('[data-action="quick-login"]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await performLogin(btn.dataset.username, btn.dataset.password);
    });
  });
}

function bindViewEvents() {
  // Home chatbot & call triggers
  document.getElementById('btnHomeOpenBot')?.addEventListener('click', () => openChatbot());
  document.getElementById('btnQuickOpenBot')?.addEventListener('click', () => openChatbot());
  document.getElementById('btnHomeCallCare')?.addEventListener('click', () => openCallModal());
  document.getElementById('btnQuickCallCare')?.addEventListener('click', () => openCallModal());
  document.getElementById('btnExpCallCare')?.addEventListener('click', () => openCallModal());
  document.getElementById('btnJumpStep1')?.addEventListener('click', () => {
    const panel = document.getElementById('stepOnePanel');
    if (panel) {
      panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
      panel.classList.remove('step1-pulse');
      void panel.offsetWidth;
      panel.classList.add('step1-pulse');
    }
  });
  mainView.querySelectorAll('[data-action="answer-call"]').forEach((el) => {
    el.addEventListener('click', () => answerCareCall(el.dataset.callId));
  });
  mainView.querySelectorAll('[data-action="end-call"]').forEach((el) => {
    el.addEventListener('click', () => endCareCall(el.dataset.callId));
  });

  // Common data-action delegation
  mainView.querySelectorAll('[data-action="select-scenario"]').forEach((el) => {
    el.addEventListener('click', () => switchScenario(el.dataset.scenarioId));
  });
  mainView.querySelectorAll('[data-action="select-scenario-and-go"]').forEach((el) => {
    el.addEventListener('click', async () => {
      state.tab = 'experience';
      await switchScenario(el.dataset.scenarioId);
    });
  });
  mainView.querySelectorAll('[data-action="go-tab"]').forEach((el) => {
    el.addEventListener('click', () => {
      state.tab = el.dataset.tab;
      render();
    });
  });
  mainView.querySelectorAll('[data-action="run-step"]').forEach((el) => {
    el.addEventListener('click', () => {
      const sc = state.scenarios.find((s) => s.id === el.dataset.scenarioId);
      const step = sc?.steps?.[Number(el.dataset.stepIndex)];
      if (!step) return;
      if (step.interrupt) voice.interrupt();
      sendTurn(step.userText, { interrupt: Boolean(step.interrupt), inputMode: 'scenario' });
    });
  });
  mainView.querySelectorAll('[data-action="set-consent"]').forEach((el) => {
    el.addEventListener('click', () => setConsent(el.dataset.decision));
  });
  mainView.querySelectorAll('[data-action="select-handoff"]').forEach((el) => {
    el.addEventListener('click', () => {
      state.selectedHandoffId = el.dataset.handoffId;
      render();
    });
  });
  mainView.querySelectorAll('[data-action="accept-handoff"]').forEach((el) => {
    el.addEventListener('click', () => acceptHandoff(el.dataset.handoffId));
  });
  mainView.querySelectorAll('[data-action="set-spec-tab"]').forEach((el) => {
    el.addEventListener('click', () => {
      state.specSubTab = el.dataset.subtab;
      render();
    });
  });
  mainView.querySelectorAll('[data-action="set-queue-filter"]').forEach((el) => {
    el.addEventListener('click', () => {
      state.specQueueFilter = el.dataset.filter;
      render();
    });
  });
  mainView.querySelectorAll('[data-action="copy-greeting"]').forEach((el) => {
    el.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(el.dataset.greeting || '');
        toast('Opening greeting copied to clipboard.', 'success', 2000);
      } catch {
        toast('Could not copy automatically — select text manually.', 'warning', 2400);
      }
    });
  });
  document.getElementById('specNotesInput')?.addEventListener('input', (e) => {
    const handoff = (state.snapshot?.allHandoffs || []).find((h) => h.handoffId === state.selectedHandoffId) || state.snapshot?.activeHandoff || state.snapshot?.allHandoffs?.[0];
    if (handoff) state.specNotes[handoff.handoffId] = e.target.value;
  });

  // Claims Approval workbench listeners
  mainView.querySelectorAll('[data-action="select-claim"]').forEach((el) => {
    el.addEventListener('click', () => {
      state.selectedClaimId = el.dataset.claimId;
      render();
    });
  });
  mainView.querySelectorAll('[data-action="set-claim-filter"]').forEach((el) => {
    el.addEventListener('click', () => {
      state.claimFilter = el.dataset.filter;
      render();
    });
  });
  document.getElementById('decEstimate')?.addEventListener('input', (e) => {
    const activeClaim = (state.snapshot?.allClaims || []).find((c) => c.claimId === state.selectedClaimId) || state.snapshot?.allClaims?.[0];
    const ded = activeClaim?.financials?.deductibleApplied ?? 2000;
    const net = Math.max(0, Math.round((Number(e.target.value) || 0) - ded));
    const el = document.getElementById('netPayPreview');
    if (el) el.textContent = `₹${net.toLocaleString('en-IN')}`;
  });
  mainView.querySelectorAll('[data-claim-action]').forEach((btn) => {
    btn.addEventListener('click', () => runClaimAction(btn.dataset.claimId, btn.dataset.claimAction));
  });
  mainView.querySelectorAll('[data-action="toggle-fault"]').forEach((el) => {
    el.addEventListener('click', () => toggleFault(el.dataset.fault));
  });

  // Experience controls
  document.getElementById('policySwitchSelect')?.addEventListener('change', (e) => {
    switchPolicy(e.target.value);
  });
  document.getElementById('btnMic')?.addEventListener('click', () => {
    if (voice.state === 'listening') voice.stopListening();
    else voice.startListening(voice.state === 'speaking');
  });
  document.getElementById('btnInterrupt')?.addEventListener('click', () => {
    voice.interrupt();
    toast('AI interrupted (barge-in). Your next voice or text input will be marked as an interruption.', 'warning');
    const inp = document.getElementById('chatInput');
    if (inp) {
      inp.placeholder = 'Interruption ready — type your correction…';
      inp.focus();
    }
  });
  document.getElementById('btnRepeat')?.addEventListener('click', () => {
    sendTurn('Please repeat that again.', { inputMode: 'text' });
  });
  document.getElementById('btnMute')?.addEventListener('click', () => {
    const muted = voice.toggleMute();
    toast(muted ? 'Text-to-speech muted.' : 'Text-to-speech enabled.', 'info', 2200);
    render();
  });
  document.getElementById('btnTransfer')?.addEventListener('click', () => triggerManualTransfer(false));
  document.getElementById('btnSendOtp')?.addEventListener('click', () => sendOtp());
  document.getElementById('btnVerifyOtp')?.addEventListener('click', () => verifyOtp());
  document.getElementById('btnSubmitFnol')?.addEventListener('click', () => submitFnolDirect());
  document.getElementById('btnUploadValid')?.addEventListener('click', () => uploadSimulatedPhotos(false));
  document.getElementById('btnUploadBad')?.addEventListener('click', () => uploadSimulatedPhotos(true));

  document.getElementById('chatForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const inp = document.getElementById('chatInput');
    const text = inp?.value.trim();
    if (!text) return;
    inp.value = '';
    const wasInterrupt = voice.pendingInterruptFlag || voice.state === 'speaking';
    if (wasInterrupt) voice.stopSpeaking();
    voice.pendingInterruptFlag = false;
    sendTurn(text, { interrupt: wasInterrupt, inputMode: 'text' });
  });

  // Evidence controls
  document.getElementById('ragForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    state.ragPolicyId = document.getElementById('ragPolicySelect').value;
    state.ragQuery = document.getElementById('ragQueryInput').value;
    await runRagExplorer();
  });
  document.getElementById('auditFilterSelect')?.addEventListener('change', (e) => {
    state.auditFilter = e.target.value;
    render();
  });
}

async function runClaimAction(claimId, action) {
  const payload = {
    action,
    note: document.getElementById('decNote')?.value.trim() || '',
    estimatedAmount: document.getElementById('decEstimate')?.value,
    appraisalDate: document.getElementById('apprDate')?.value,
    appraisalTime: document.getElementById('apprTime')?.value,
    surveyorName: document.getElementById('apprSurveyor')?.value
  };
  const { ok, data } = await api(`/api/claims/${claimId}/action`, {
    method: 'POST',
    body: JSON.stringify(payload)
  });
  if (!ok) {
    toast(data.message || `Could not perform ${action}.`, 'error', 4500);
    return;
  }
  state.snapshot = data.snapshot;
  if (data.auditLogs) state.auditLogs = data.auditLogs;
  state.selectedClaimId = claimId;
  await fetchCustomerDirectory();
  toast(`✓ ${claimId} updated: ${data.claim.statusLabel}`, 'success', 4200);
  render();
}

async function fetchCustomerDirectory() {
  if (state.authUser?.role !== 'SPECIALIST') return;
  const r = await api('/api/specialist/customers');
  if (r.ok) {
    state.directoryCustomers = r.data.customers || [];
  }
}

async function performLogin(username, password) {
  state.loginUsername = username || '';
  state.loginError = '';
  const { ok, data } = await api('/api/login', {
    method: 'POST',
    body: JSON.stringify({
      username,
      password,
      sessionId: state.snapshot?.session?.sessionId
    })
  });
  if (!ok) {
    state.loginError = data.message || 'Invalid credentials.';
    render();
    return;
  }
  state.authToken = data.token;
  state.authUser = data.user;
  sessionStorage.setItem(TOKEN_STORAGE_KEY, data.token);
  state.demoOtpCode = '';
  state.lastIdempotencyKey = '';
  state.tab = data.user.role === 'SPECIALIST' ? 'specialist' : 'home';
  // Re-fetch scoped bootstrap so policyholder ONLY receives their own profile & scenario
  const boot = await api('/api/bootstrap');
  if (boot.ok) {
    state.profiles = boot.data.profiles;
    state.scenarios = boot.data.scenarios;
    state.snapshot = boot.data.snapshot;
    state.auditLogs = boot.data.auditLogs || [];
  } else {
    state.snapshot = data.snapshot;
    state.auditLogs = data.auditLogs || [];
  }
  if (data.user.role === 'SPECIALIST') {
    await fetchCustomerDirectory();
  }
  connectLiveEvents();
  seedBotGreeting();
  toast(`Welcome to USAA Claims, ${data.user.displayName}!`, 'success');
  render();
}

async function performLogout() {
  voice.stopSpeaking();
  callAudio.stopRingback();
  rtc.cleanup();
  disconnectLiveEvents();
  await api('/api/logout', { method: 'POST' });
  state.authToken = '';
  state.authUser = null;
  state.activeLiveCallId = null;
  state.botOpen = false;
  state.callModalOpen = false;
  state.loginError = '';
  state.loginUsername = '';
  sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  render();
  toast('Signed out safely.', 'info', 2500);
}

async function bootstrap() {
  const [credRes, bootRes, portalRes] = await Promise.all([
    api('/api/auth/demo-credentials'),
    api('/api/bootstrap'),
    api('/api/portal-info')
  ]);
  if (portalRes.ok) {
    state.portalInfo = portalRes.data;
  }
  if (credRes.ok) {
    state.demoCredentials = credRes.data.credentials || [];
  }
  if (!bootRes.ok) {
    mainView.innerHTML = `<div class="empty-state">Failed to connect to local API server.</div>`;
    return;
  }
  state.profiles = bootRes.data.profiles;
  state.scenarios = bootRes.data.scenarios;
  state.snapshot = bootRes.data.snapshot;
  state.auditLogs = bootRes.data.auditLogs || [];

  // Restore active demo login token if present
  if (state.authToken) {
    const me = await api('/api/auth/me');
    if (me.ok && me.data.user) {
      state.authUser = me.data.user;
      const scoped = await api('/api/bootstrap');
      if (scoped.ok) {
        state.profiles = scoped.data.profiles;
        state.scenarios = scoped.data.scenarios;
        state.snapshot = scoped.data.snapshot;
        state.auditLogs = scoped.data.auditLogs || [];
      }
      connectLiveEvents();
      seedBotGreeting();
      state.tab = me.data.user.role === 'SPECIALIST' ? 'specialist' : 'home';
      if (me.data.user.role === 'SPECIALIST') {
        await fetchCustomerDirectory();
      }
    } else {
      state.authToken = '';
      sessionStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  }
  render();
}

async function switchScenario(scenarioId, silent = false) {
  voice.stopSpeaking();
  state.demoOtpCode = '';
  state.lastIdempotencyKey = '';
  const { ok, data } = await api('/api/session/switch', {
    method: 'POST',
    body: JSON.stringify({
      sessionId: state.snapshot?.session?.sessionId,
      scenarioId,
      clearFaults: scenarioId !== 'scenario-d'
    })
  });
  if (!ok) return;
  state.snapshot = data.snapshot;
  state.auditLogs = data.auditLogs;
  render();
  if (!silent) {
    const sc = state.scenarios.find((s) => s.id === scenarioId);
    toast(`Loaded Scenario ${sc?.code}: ${sc?.title} (${state.snapshot.session.policyId})`, 'info');
  }
}

async function switchPolicy(policyId) {
  voice.stopSpeaking();
  state.demoOtpCode = '';
  state.lastIdempotencyKey = '';
  const { ok, data } = await api('/api/session/switch', {
    method: 'POST',
    body: JSON.stringify({
      sessionId: state.snapshot?.session?.sessionId,
      policyId
    })
  });
  if (!ok) return;
  state.snapshot = data.snapshot;
  state.auditLogs = data.auditLogs;
  render();
  toast(`Switched synthetic customer profile to ${policyId}.`, 'info');
}

async function setConsent(decision) {
  const { ok, data } = await api('/api/consent', {
    method: 'POST',
    body: JSON.stringify({
      sessionId: state.snapshot.session.sessionId,
      decision
    })
  });
  if (!ok) return;
  state.snapshot = data.snapshot;
  state.auditLogs = data.auditLogs;
  render();
  toast(decision === 'GRANTED' ? 'Consent recorded (DPDP Rules 2025 aligned).' : 'Consent declined — automated processing paused.', decision === 'GRANTED' ? 'success' : 'warning');
}

async function sendOtp() {
  const { ok, data } = await api('/api/auth/otp', {
    method: 'POST',
    body: JSON.stringify({ sessionId: state.snapshot.session.sessionId })
  });
  if (!ok) return;
  state.demoOtpCode = data.demoSmsPreview;
  state.snapshot = data.snapshot;
  state.auditLogs = data.auditLogs;
  render();
  toast(`Simulated SMS OTP sent: ${data.demoSmsPreview} (Demo only)`, 'info', 6000);
}

async function verifyOtp() {
  const code = document.getElementById('otpInput')?.value.trim();
  const { ok, data } = await api('/api/auth/verify', {
    method: 'POST',
    body: JSON.stringify({ sessionId: state.snapshot.session.sessionId, code })
  });
  state.snapshot = data.snapshot;
  state.auditLogs = data.auditLogs;
  if (ok) {
    toast('OTP Verified — Policy coverage, deductibles & claim history unlocked.', 'success');
  } else {
    toast(data.error || 'OTP verification failed.', 'error');
  }
  render();
}

async function sendTurn(text, meta = {}) {
  const { ok, data } = await api('/api/chat/turn', {
    method: 'POST',
    body: JSON.stringify({
      sessionId: state.snapshot.session.sessionId,
      text,
      interrupt: Boolean(meta.interrupt),
      inputMode: meta.inputMode || 'text'
    })
  });
  if (!ok) {
    toast(data.error || 'Failed to send turn.', 'error');
    return;
  }
  state.snapshot = data.snapshot;
  state.auditLogs = data.auditLogs;
  render();
  if (data.reply) {
    voice.speak(data.reply);
  }
}

async function submitFnolDirect() {
  const s = state.snapshot.session;
  const f = s.fnol || {};
  if (!state.lastIdempotencyKey) {
    state.lastIdempotencyKey = `IDEM-${s.sessionId}-${s.policyId}-${f.incidentDate || '2026-12-21'}-${f.incidentType || 'COLLISION'}`;
  }
  const { ok, status, data } = await api('/api/claims/fnol', {
    method: 'POST',
    headers: { 'Idempotency-Key': state.lastIdempotencyKey },
    body: JSON.stringify({
      sessionId: s.sessionId,
      policyId: s.policyId,
      incidentDate: f.incidentDate || '2026-12-21',
      incidentTime: f.incidentTime || '17:00',
      location: f.location || 'Chennai',
      incidentType: f.incidentType || 'COLLISION',
      vehicleDamage: f.vehicleDamage?.length ? f.vehicleDamage : ['REAR_BUMPER'],
      injuriesReported: Boolean(f.injuriesReported),
      thirdPartyInvolved: f.thirdPartyInvolved === true
    })
  });
  state.snapshot = data.snapshot;
  state.auditLogs = data.auditLogs;
  if (!ok) {
    toast(`FNOL Failed (HTTP ${status}): ${data.message || 'Claim NOT registered.'}`, 'error', 5500);
  } else if (data.idempotentReplay) {
    toast(`Idempotent Replay OK — No duplicate created! Returned ${data.claimId}.`, 'info', 5200);
  } else {
    toast(`Claim Intake Registered (Simulated): ${data.claimId}`, 'success', 5000);
  }
  render();
}

async function uploadSimulatedPhotos(includeBad) {
  const claimId = state.snapshot.activeClaim?.claimId;
  if (!claimId) return;
  const files = includeBad
    ? [{ name: 'corrupted_file.exe', view: 'Rear damage', sizeBytes: 42000 }]
    : [
        { name: 'rear_bumper_damage.jpg', view: 'Rear bumper close-up', sizeBytes: 1843200 },
        { name: 'front_plate_view.jpg', view: 'Front with plate', sizeBytes: 1420100 }
      ];
  const { ok, data } = await api(`/api/claims/${claimId}/photos`, {
    method: 'POST',
    body: JSON.stringify({ sessionId: state.snapshot.session.sessionId, files })
  });
  state.snapshot = data.snapshot;
  state.auditLogs = data.auditLogs;
  if (!ok) {
    toast(`Upload Failed: ${data.message || 'Photos were NOT received.'}`, 'error', 5200);
  } else if (data.validationSummary === 'ALL_VALIDATED_SIMULATED') {
    toast(`Uploaded & validated ${data.uploaded.length} simulated photo(s). Appraisal still NOT booked.`, 'success');
  } else {
    toast('File flagged by validation (unsupported format). Check Connected Journey.', 'warning');
  }
  render();
}

async function triggerManualTransfer(openSpecialistTab = false) {
  voice.stopSpeaking();
  const { ok, data } = await api('/api/handoff/transfer', {
    method: 'POST',
    body: JSON.stringify({
      sessionId: state.snapshot.session.sessionId,
      reasonCode: 'EXPLICIT_CUSTOMER_REQUEST',
      reasonText: openSpecialistTab
        ? 'Customer requested live transfer via USAA Claims Support Chatbot.'
        : 'Customer clicked Transfer to Specialist button.'
    })
  });
  if (!ok) return;
  state.snapshot = data.snapshot;
  state.auditLogs = data.auditLogs;
  state.selectedHandoffId = data.handoff.handoffId;
  const isSpec = state.authUser?.role === 'SPECIALIST';
  if (openSpecialistTab && isSpec) state.tab = 'specialist';
  toast(`Transfer ${data.handoff.handoffId} created (Pending Specialist). Full context attached.`, 'warning');
  render();
}

async function acceptHandoff(handoffId) {
  const { ok, data } = await api(`/api/handoff/${handoffId}/accept`, {
    method: 'POST',
    body: JSON.stringify({ sessionId: state.snapshot.session.sessionId })
  });
  if (!ok) return;
  state.snapshot = data.snapshot;
  state.auditLogs = data.auditLogs;
  toast(`Specialist joined ${handoffId} with full conversation history!`, 'success');
  render();
}

async function toggleFault(faultKey) {
  const current = Boolean(state.snapshot.faults?.[faultKey]);
  const { ok, data } = await api('/api/faults', {
    method: 'POST',
    body: JSON.stringify({
      sessionId: state.snapshot.session.sessionId,
      [faultKey]: !current
    })
  });
  if (!ok) return;
  state.snapshot = data.snapshot;
  state.auditLogs = data.auditLogs;
  toast(`${faultKey} set to ${!current ? 'ON (Simulated Outage)' : 'OFF (Healthy)'}`, !current ? 'error' : 'success');
  render();
}

async function clearAllFaults() {
  const { ok, data } = await api('/api/faults', {
    method: 'POST',
    body: JSON.stringify({
      sessionId: state.snapshot.session.sessionId,
      asrDown: false,
      policyApiDown: false,
      claimsApiDown: false,
      uploadServiceDown: false
    })
  });
  if (!ok) return;
  state.snapshot = data.snapshot;
  state.auditLogs = data.auditLogs;
  toast('All simulated faults cleared.', 'success');
  render();
}

async function runRagExplorer() {
  const { ok, data } = await api(`/api/policies/${state.ragPolicyId}/rag`, {
    method: 'POST',
    body: JSON.stringify({ query: state.ragQuery, topK: 3 })
  });
  state.ragResult = data;
  if (data.auditLogs) state.auditLogs = data.auditLogs;
  if (!ok) toast(data.message || 'RAG lookup failed.', 'error');
  render();
}

// Topbar navigation listeners
document.querySelectorAll('.nav-tab').forEach((btn) => {
  btn.addEventListener('click', async () => {
    if (!state.authUser) return;
    const isSpec = state.authUser.role === 'SPECIALIST';
    if (!isSpec && ['specialist', 'approvals', 'customers', 'evidence'].includes(btn.dataset.tab)) return;
    if (isSpec && ['home', 'experience', 'tracking'].includes(btn.dataset.tab)) return;
    state.tab = btn.dataset.tab;
    if (btn.dataset.tab === 'customers') {
      await fetchCustomerDirectory();
    }
    if (btn.dataset.tab === 'tracking' || btn.dataset.tab === 'approvals') {
      await refreshScopedState();
    }
    render();
  });
});

document.getElementById('btnSignOut')?.addEventListener('click', () => performLogout());
document.getElementById('btnTopCallCare')?.addEventListener('click', () => openCallModal());
callModal?.addEventListener('click', (e) => {
  if (e.target === callModal) {
    state.callModalOpen = false;
    renderCallModal();
  }
});

document.getElementById('btnResetAll')?.addEventListener('click', async () => {
  voice.stopSpeaking();
  state.demoOtpCode = '';
  state.lastIdempotencyKey = '';
  state.ragResult = null;
  const { ok, data } = await api('/api/reset-all', { method: 'POST' });
  if (!ok) return;
  state.snapshot = data.snapshot;
  state.auditLogs = data.auditLogs;
  if (state.authUser) {
    seedBotGreeting();
    await switchScenario(state.authUser.defaultScenarioId || 'scenario-a', true);
  }
  toast('Demo reset cleanly to initial state.', 'info');
});

// Floating Support Chatbot listeners
document.getElementById('chatbotFab')?.addEventListener('click', () => {
  if (state.botOpen) {
    state.botOpen = false;
    renderChatbot();
  } else {
    openChatbot();
  }
});
document.getElementById('btnCloseBot')?.addEventListener('click', () => {
  state.botOpen = false;
  renderChatbot();
});
document.getElementById('chatbotQuick')?.querySelectorAll('[data-bot-prompt]').forEach((chip) => {
  chip.addEventListener('click', () => sendBotMessage(chip.dataset.botPrompt));
});
document.getElementById('chatbotForm')?.addEventListener('submit', (e) => {
  e.preventDefault();
  const inp = document.getElementById('chatbotInput');
  const txt = inp?.value.trim();
  if (!txt) return;
  inp.value = '';
  sendBotMessage(txt);
});

// Keyboard Esc barge-in / close chatbot shortcut
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (state.botOpen) {
      state.botOpen = false;
      renderChatbot();
    } else if (state.authUser && state.tab === 'experience' && (voice.state === 'speaking' || voice.state === 'listening')) {
      voice.interrupt();
      toast('Interrupted via Esc key (barge-in).', 'warning', 2200);
    }
  }
});

bootstrap();
