'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const { POLICIES, listPublicProfiles, getPolicyById } = require('./data/policies');
const { SCENARIOS } = require('./data/scenarios');
const { retrievePolicyEvidence } = require('./lib/ragEngine');
const { handleTurn } = require('./lib/orchestrator');
const { Store } = require('./lib/store');
const { authenticate, getSessionUser, logout, listDemoCredentials } = require('./lib/auth');
const { answerSupportMessage } = require('./lib/supportBot');
const { RtcHub } = require('./lib/rtcSignaling');

const PORT = Number(process.env.PORT || 3000);
const SPECIALIST_PORT = Number(process.env.SPECIALIST_PORT || 9000);
let actualSpecialistPort = SPECIALIST_PORT;
const PUBLIC_DIR = path.join(__dirname, 'public');
const store = new Store();
const rtcHub = new RtcHub();

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

function sendJson(res, statusCode, body) {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(payload);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => {
      data += chunk;
      if (data.length > 2 * 1024 * 1024) {
        req.destroy();
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      if (!data.trim()) return resolve({});
      try {
        resolve(JSON.parse(data));
      } catch (err) {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(reqPath, res) {
  const cleanPath = reqPath === '/' ? '/index.html' : reqPath;
  const resolved = path.resolve(PUBLIC_DIR, `.${cleanPath}`);
  if (!resolved.startsWith(PUBLIC_DIR)) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    return res.end('Forbidden');
  }
  fs.readFile(resolved, (err, content) => {
    if (err) {
      if (err.code === 'ENOENT') {
        const indexHtml = path.join(PUBLIC_DIR, 'index.html');
        return fs.readFile(indexHtml, (e2, html) => {
          if (e2) {
            res.writeHead(404, { 'Content-Type': 'text/plain' });
            return res.end('Not found');
          }
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(html);
        });
      }
      res.writeHead(500, { 'Content-Type': 'text/plain' });
      return res.end('Internal server error');
    }
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    res.end(content);
  });
}

function scopeSnapshotForUser(snapshot, user) {
  if (!user || user.role === 'SPECIALIST') return snapshot;
  const ownHandoffs = (snapshot.allHandoffs || []).filter((h) => h.customer?.policyId === user.policyId);
  const ownCalls = (snapshot.allCalls || []).filter((c) => c.policyId === user.policyId);
  const ownClaims = (snapshot.allClaims || []).filter((c) => c.policyId === user.policyId);
  return {
    ...snapshot,
    allHandoffs: ownHandoffs,
    activeHandoff: snapshot.activeHandoff && snapshot.activeHandoff.customer?.policyId === user.policyId
      ? snapshot.activeHandoff
      : (ownHandoffs[0] || null),
    allCalls: ownCalls,
    activeCall: ownCalls.find((c) => c.status !== 'ENDED') || null,
    allClaims: ownClaims
  };
}

function resolveSessionIdForUser(user, requestedSessionId) {
  if (user && user.role !== 'SPECIALIST') {
    return `SES-${user.username}`;
  }
  return requestedSessionId || store.defaultSessionId;
}

function isSpecialist(user) {
  return Boolean(user && user.role === 'SPECIALIST');
}

function isMemberPolicyForbidden(user, targetPolicyId) {
  return Boolean(user && user.role !== 'SPECIALIST' && String(targetPolicyId || '').toUpperCase() !== user.policyId.toUpperCase());
}

async function handleApi(req, res, urlObj) {
  const pathname = urlObj.pathname;
  const method = req.method.toUpperCase();
  const authUser = getSessionUser(req.headers['authorization']);

  try {
    // Demo credentials & Login / Logout / Session check
    if (method === 'GET' && pathname === '/api/auth/demo-credentials') {
      return sendJson(res, 200, { credentials: listDemoCredentials() });
    }

    if (method === 'GET' && pathname === '/api/auth/me') {
      const user = getSessionUser(req.headers['authorization']);
      if (!user) return sendJson(res, 401, { error: 'NOT_AUTHENTICATED' });
      return sendJson(res, 200, { user });
    }

    if (method === 'POST' && pathname === '/api/login') {
      const body = await readJsonBody(req);
      const auth = authenticate(body.username, body.password);
      if (!auth) {
        store.logAudit({
          category: 'AUTH',
          action: 'PORTAL_LOGIN_FAILED',
          status: 'DENIED',
          detail: `Invalid demo login attempt for username "${String(body.username || '').slice(0, 32)}".`
        });
        return sendJson(res, 401, { error: 'INVALID_CREDENTIALS', message: 'Invalid username or password. Use one of the demo credentials shown on this page.' });
      }
      const memberSessionId = auth.user.role === 'SPECIALIST'
        ? (body.sessionId || store.defaultSessionId)
        : `SES-${auth.user.username}`;
      const existingMem = store.sessions.get(memberSessionId);
      let session;
      if (auth.user.role !== 'SPECIALIST' && existingMem && existingMem.policyId === auth.user.policyId) {
        // Re-require fresh Step 1 Consent & OTP verification on every new login,
        // and start a fresh handoff slot so new transfers ALWAYS capture the live session!
        const prevClaimId = existingMem.activeClaimId;
        const scenario = SCENARIOS.find((s) => s.id === auth.user.defaultScenarioId);
        session = store.resetSession(memberSessionId, auth.user.policyId);
        session.scenarioId = scenario ? scenario.id : 'scenario-a';
        session.activeClaimId = prevClaimId;
        session.handoffId = null;
        const policy = getPolicyById(auth.user.policyId);
        session.transcript.push({
          id: `MSG-INIT-${Date.now()}`,
          role: 'assistant',
          tag: 'AI_DISCLOSURE',
          statusBadge: 'AI Assistant · Step 1 Pending',
          timestamp: new Date().toISOString(),
          text: `Hello ${auth.user.displayName.replace(' (Synthetic)', '').replace(' (Demo Specialist)', '')} — I am your USAA Claims AI voice assistant (simulated demo with no real personal data). Before we proceed with ${policy ? policy.policyId : auth.user.policyId}, please complete Step 1: accept Consent and verify your OTP in Panel 1 on the right.`
        });
        session.lastAssistantMessage = session.transcript[0].text;
        if (scenario && scenario.id === 'scenario-c') {
          session.fnol.incidentType = 'EXISTING_CLAIM_FOLLOWUP';
        }
      } else {
        const scenario = SCENARIOS.find((s) => s.id === auth.user.defaultScenarioId);
        session = store.resetSession(memberSessionId, auth.user.policyId);
        session.scenarioId = scenario ? scenario.id : 'scenario-a';
        if (auth.user.role === 'SPECIALIST') {
          if (scenario && scenario.autoFaults) store.setFaults(scenario.autoFaults);
          else store.setFaults({ asrDown: false, policyApiDown: false, claimsApiDown: false, uploadServiceDown: false });
        }
        const policy = getPolicyById(auth.user.policyId);
        session.transcript.push({
          id: `MSG-INIT-${Date.now()}`,
          role: 'assistant',
          tag: 'AI_DISCLOSURE',
          statusBadge: 'AI Assistant · Simulated',
          timestamp: new Date().toISOString(),
          text: `Hello ${auth.user.displayName.replace(' (Synthetic)', '').replace(' (Demo Specialist)', '')} — I am your USAA Claims AI voice assistant (simulated demo with no real personal data). I can explain policy ${policy ? policy.policyId : auth.user.policyId} once your OTP identity verification is completed, help register a claim intake, or connect you to a live human specialist at any time.`
        });
        session.lastAssistantMessage = session.transcript[0].text;
        if (scenario && scenario.id === 'scenario-c') {
          session.fnol.incidentType = 'EXISTING_CLAIM_FOLLOWUP';
        }
      }
      store.logAudit({
        category: 'AUTH',
        action: 'PORTAL_LOGIN_SUCCESS',
        sessionId: session.sessionId,
        policyId: auth.user.policyId,
        status: 'OK',
        detail: `Signed into USAA Claims Demo Portal as ${auth.user.username} (${auth.user.role}).`
      });
      return sendJson(res, 200, {
        token: auth.token,
        user: auth.user,
        snapshot: scopeSnapshotForUser(store.getSnapshot(session.sessionId), auth.user),
        auditLogs: isSpecialist(auth.user) ? store.auditLogs : []
      });
    }

    if (method === 'POST' && pathname === '/api/logout') {
      const user = getSessionUser(req.headers['authorization']);
      logout(req.headers['authorization']);
      store.logAudit({
        category: 'AUTH',
        action: 'PORTAL_LOGOUT',
        status: 'OK',
        detail: user ? `Signed out demo user ${user.username}.` : 'Signed out session.'
      });
      return sendJson(res, 200, { ok: true });
    }

    // USAA Claims Support Chatbot
    if (method === 'POST' && pathname === '/api/support-bot') {
      const body = await readJsonBody(req);
      const user = authUser;
      const sid = resolveSessionIdForUser(user, body.sessionId);
      const result = answerSupportMessage(store, sid, body.message, user);
      store.logAudit({
        category: 'SUPPORT_BOT',
        action: 'POST /api/support-bot',
        sessionId: sid,
        policyId: user ? user.policyId : null,
        status: result.tag,
        request: { message: body.message },
        response: { tag: result.tag },
        detail: `Support chatbot answered query (${result.tag}).`
      });
      return sendJson(res, 200, { ...result, auditLogs: isSpecialist(user) ? store.auditLogs : [] });
    }

    // Bootstrap (scoped for policyholder vs specialist)
    if (method === 'GET' && pathname === '/api/bootstrap') {
      const sid = resolveSessionIdForUser(authUser, urlObj.searchParams.get('sessionId'));
      const allProfiles = listPublicProfiles();
      const memberOnly = authUser && authUser.role !== 'SPECIALIST';
      return sendJson(res, 200, {
        profiles: memberOnly ? allProfiles.filter((p) => p.policyId === authUser.policyId) : allProfiles,
        scenarios: memberOnly ? SCENARIOS.filter((s) => s.id === authUser.defaultScenarioId) : SCENARIOS,
        snapshot: scopeSnapshotForUser(store.getSnapshot(sid), authUser),
        auditLogs: memberOnly ? [] : store.auditLogs
      });
    }

    if (method === 'GET' && pathname === '/api/state') {
      const sid = resolveSessionIdForUser(authUser, urlObj.searchParams.get('sessionId'));
      const memberOnly = authUser && authUser.role !== 'SPECIALIST';
      return sendJson(res, 200, {
        snapshot: scopeSnapshotForUser(store.getSnapshot(sid), authUser),
        auditLogs: memberOnly ? [] : store.auditLogs
      });
    }

    if (method === 'GET' && pathname === '/api/audit') {
      if (authUser && authUser.role !== 'SPECIALIST') {
        return sendJson(res, 403, { error: 'FORBIDDEN_SPECIALIST_ONLY', message: 'Audit logs are restricted to Claims Specialists.' });
      }
      return sendJson(res, 200, { auditLogs: store.auditLogs });
    }

    // Specialist-only read-only Customer & Claims Directory
    if (method === 'GET' && pathname === '/api/specialist/customers') {
      if (!authUser || authUser.role !== 'SPECIALIST') {
        return sendJson(res, 403, { error: 'FORBIDDEN_SPECIALIST_ONLY', message: 'Customer directory is restricted to Claims Specialists.' });
      }
      const allClaims = Array.from(store.claims.values());
      const allHandoffs = Array.from(store.handoffs.values());
      const customers = POLICIES.map((p) => {
        const memClaims = allClaims.filter((c) => c.policyId === p.policyId);
        const memHandoffs = allHandoffs.filter((h) => h.customer?.policyId === p.policyId);
        const memCalls = Array.from(store.calls.values()).filter((c) => c.policyId === p.policyId);
        return {
          policyId: p.policyId,
          policyVersion: p.policyVersion,
          status: p.status,
          effectiveDate: p.effectiveDate,
          expiryDate: p.expiryDate,
          customer: p.customer,
          structured: p.structured,
          claimHistory: p.claimHistory,
          activeClaims: memClaims,
          handoffCount: memHandoffs.length,
          openHandoffs: memHandoffs.filter((h) => h.status !== 'CONNECTED').length,
          callCount: memCalls.length
        };
      });
      return sendJson(res, 200, { customers });
    }

    // Switch scenario / policy & reset session
    if (method === 'POST' && pathname === '/api/session/switch') {
      const body = await readJsonBody(req);
      if (authUser && authUser.role !== 'SPECIALIST') {
        const reqPolicy = body.policyId || (SCENARIOS.find((s) => s.id === body.scenarioId)?.policyId);
        if (reqPolicy && reqPolicy !== authUser.policyId) {
          return sendJson(res, 403, { error: 'FORBIDDEN_OTHER_POLICY', message: 'Members can only access their own policy.' });
        }
      }
      const scenario = SCENARIOS.find((s) => s.id === body.scenarioId);
      const policyId = authUser && authUser.role !== 'SPECIALIST'
        ? authUser.policyId
        : (body.policyId || (scenario ? scenario.policyId : 'POL-1001'));
      const sid = resolveSessionIdForUser(authUser, body.sessionId);
      const session = store.resetSession(sid, policyId);
      session.scenarioId = authUser && authUser.role !== 'SPECIALIST'
        ? authUser.defaultScenarioId
        : (scenario ? scenario.id : 'live');
      if (isSpecialist(authUser) || !authUser) {
        if (scenario && scenario.autoFaults) {
          store.setFaults(scenario.autoFaults);
        } else if (body.clearFaults) {
          store.setFaults({ asrDown: false, policyApiDown: false, claimsApiDown: false, uploadServiceDown: false });
        }
      }
      const policy = getPolicyById(policyId);
      session.transcript.push({
        id: `MSG-INIT-${Date.now()}`,
        role: 'assistant',
        tag: 'AI_DISCLOSURE',
        statusBadge: 'AI Assistant · Simulated',
        timestamp: new Date().toISOString(),
        text: `Hello — I am your AI motor insurance claims assistant (simulated demo with no real personal data). I can explain policy ${policyId} once your identity is verified, help register a claim intake, or connect you to a live human specialist at any time. Before we capture sensitive details, please review and choose your recording/processing consent option.`
      });
      session.lastAssistantMessage = session.transcript[0].text;
      if ((scenario && scenario.id === 'scenario-c') || session.scenarioId === 'scenario-c') {
        session.fnol.incidentType = 'EXISTING_CLAIM_FOLLOWUP';
      }
      return sendJson(res, 200, {
        snapshot: scopeSnapshotForUser(store.getSnapshot(session.sessionId), authUser),
        auditLogs: isSpecialist(authUser) || !authUser ? store.auditLogs : []
      });
    }

    if (method === 'POST' && pathname === '/api/session/reset') {
      const body = await readJsonBody(req);
      const sid = resolveSessionIdForUser(authUser, body.sessionId);
      const existing = store.getOrCreateSession(sid);
      const targetPolicy = authUser && authUser.role !== 'SPECIALIST' ? authUser.policyId : (body.policyId || existing.policyId);
      const session = store.resetSession(existing.sessionId, targetPolicy);
      return sendJson(res, 200, {
        snapshot: scopeSnapshotForUser(store.getSnapshot(session.sessionId), authUser),
        auditLogs: isSpecialist(authUser) || !authUser ? store.auditLogs : []
      });
    }

    if (method === 'POST' && pathname === '/api/reset-all') {
      if (authUser && authUser.role !== 'SPECIALIST') {
        return sendJson(res, 403, { error: 'FORBIDDEN_SPECIALIST_ONLY', message: 'Global demo reset is restricted to Claims Specialists.' });
      }
      const fresh = store.resetAll();
      return sendJson(res, 200, {
        snapshot: store.getSnapshot(fresh.sessionId),
        auditLogs: store.auditLogs
      });
    }

    // Consent
    if (method === 'POST' && pathname === '/api/consent') {
      const body = await readJsonBody(req);
      const session = store.getOrCreateSession(resolveSessionIdForUser(authUser, body.sessionId));
      const consent = store.recordConsent(session, body.decision === 'DECLINED' ? 'DECLINED' : 'GRANTED');
      return sendJson(res, 200, {
        consent,
        snapshot: scopeSnapshotForUser(store.getSnapshot(session.sessionId), authUser),
        auditLogs: isSpecialist(authUser) ? store.auditLogs : []
      });
    }

    // OTP send & verify
    if (method === 'POST' && pathname === '/api/auth/otp') {
      const body = await readJsonBody(req);
      const session = store.getOrCreateSession(resolveSessionIdForUser(authUser, body.sessionId));
      const resOtp = store.sendOtp(session);
      return sendJson(res, 200, {
        ...resOtp,
        snapshot: scopeSnapshotForUser(store.getSnapshot(session.sessionId), authUser),
        auditLogs: isSpecialist(authUser) ? store.auditLogs : []
      });
    }

    if (method === 'POST' && pathname === '/api/auth/verify') {
      const body = await readJsonBody(req);
      const session = store.getOrCreateSession(resolveSessionIdForUser(authUser, body.sessionId));
      const resVerify = store.verifyOtp(session, body.code);
      return sendJson(res, resVerify.verified ? 200 : 401, {
        ...resVerify,
        snapshot: scopeSnapshotForUser(store.getSnapshot(session.sessionId), authUser),
        auditLogs: isSpecialist(authUser) ? store.auditLogs : []
      });
    }

    // Direct policy lookup (enforces member scope AND OTP gate!)
    const policyMatch = pathname.match(/^\/api\/policies\/([A-Za-z0-9-]+)$/);
    if (method === 'GET' && policyMatch) {
      const policyId = policyMatch[1];
      if (isMemberPolicyForbidden(authUser, policyId)) {
        return sendJson(res, 403, { error: 'FORBIDDEN_OTHER_POLICY', message: 'You can only view your own policy.' });
      }
      const sessionId = resolveSessionIdForUser(authUser, urlObj.searchParams.get('sessionId'));
      const session = store.getOrCreateSession(sessionId);
      if (store.faults.policyApiDown) {
        store.metrics.failuresHandledHonestly += 1;
        return sendJson(res, 503, { error: 'POLICY_API_UNAVAILABLE', message: 'Simulated Policy API outage.' });
      }
      if (!session.auth.otpVerified) {
        store.metrics.otpBlockedDisclosures += 1;
        return sendJson(res, 403, { error: 'OTP_REQUIRED', message: 'Identity verification required before policy disclosure.' });
      }
      const policy = getPolicyById(policyId);
      if (!policy) return sendJson(res, 404, { error: 'POLICY_NOT_FOUND' });
      return sendJson(res, 200, { policy });
    }

    // Direct RAG explorer endpoint (members restricted to own policy)
    const ragMatch = pathname.match(/^\/api\/policies\/([A-Za-z0-9-]+)\/rag$/);
    if (method === 'POST' && ragMatch) {
      const policyId = ragMatch[1];
      if (isMemberPolicyForbidden(authUser, policyId)) {
        return sendJson(res, 403, { error: 'FORBIDDEN_OTHER_POLICY', message: 'You can only query your own policy.' });
      }
      const body = await readJsonBody(req);
      if (store.faults.policyApiDown) {
        store.metrics.failuresHandledHonestly += 1;
        store.logAudit({
          category: 'RAG_ENGINE',
          action: `POST /api/policies/${policyId}/rag`,
          policyId,
          status: 'ERROR_503',
          request: body,
          detail: 'Simulated Policy API outage during RAG lookup.'
        });
        return sendJson(res, 503, { error: 'POLICY_API_UNAVAILABLE', message: 'Simulated Policy API outage.' });
      }
      const result = retrievePolicyEvidence(policyId, body.query || '', Number(body.topK || 3));
      store.metrics.ragQueries += 1;
      store.logAudit({
        category: 'RAG_ENGINE',
        action: `POST /api/policies/${policyId}/rag`,
        policyId,
        status: result.ambiguityDetected ? 'AMBIGUITY_FLAGGED' : 'OK',
        request: body,
        response: { clauses: result.results.map((r) => ({ id: r.clauseId, score: r.score })) },
        detail: `Evidence Explorer RAG query returned ${result.results.length} clause(s).`
      });
      return sendJson(res, result.ok ? 200 : 404, { ...result, auditLogs: store.auditLogs });
    }

    // Conversation turn
    if (method === 'POST' && pathname === '/api/chat/turn') {
      const body = await readJsonBody(req);
      const session = store.getOrCreateSession(resolveSessionIdForUser(authUser, body.sessionId));
      const out = handleTurn(store, session, body.text, {
        interrupt: Boolean(body.interrupt),
        inputMode: body.inputMode || 'text'
      });
      return sendJson(res, out.error ? 400 : 200, {
        ...out,
        snapshot: scopeSnapshotForUser(out.snapshot, authUser),
        auditLogs: isSpecialist(authUser) ? store.auditLogs : []
      });
    }

    // Direct FNOL claim creation with Idempotency-Key
    if (method === 'POST' && pathname === '/api/claims/fnol') {
      const body = await readJsonBody(req);
      const session = store.getOrCreateSession(resolveSessionIdForUser(authUser, body.sessionId));
      const idempotencyKey = req.headers['idempotency-key'] || body.idempotencyKey || null;
      const result = store.createClaim(session, body, idempotencyKey);
      if (result.ok && result.claim) {
        rtcHub.broadcastScoped('claim_updated', result.claim.policyId, { claim: result.claim });
      }
      return sendJson(res, result.statusCode, {
        ...result.body,
        snapshot: scopeSnapshotForUser(store.getSnapshot(session.sessionId), authUser),
        auditLogs: isSpecialist(authUser) ? store.auditLogs : []
      });
    }

    // List all claims (strictly scoped by role)
    if (method === 'GET' && pathname === '/api/claims') {
      const all = Array.from(store.claims.values()).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
      const scoped = authUser && authUser.role !== 'SPECIALIST'
        ? all.filter((c) => c.policyId === authUser.policyId)
        : all;
      return sendJson(res, 200, { claims: scoped });
    }

    // Specialist-only claim lifecycle & human approval actions (AI never approves!)
    const claimActionMatch = pathname.match(/^\/api\/claims\/([A-Za-z0-9-]+)\/action$/);
    if (method === 'POST' && claimActionMatch) {
      if (!authUser || authUser.role !== 'SPECIALIST') {
        return sendJson(res, 403, { error: 'FORBIDDEN_SPECIALIST_ONLY', message: 'Only a human Claims Specialist can approve, reject, book appraisal, or settle a claim.' });
      }
      const body = await readJsonBody(req);
      const resAct = store.applyClaimAction(claimActionMatch[1], body.action, body, authUser.displayName);
      if (!resAct.ok) {
        return sendJson(res, resAct.statusCode, resAct.body);
      }
      rtcHub.broadcastScoped('claim_updated', resAct.claim.policyId, { claim: resAct.claim });
      return sendJson(res, 200, {
        claim: resAct.claim,
        snapshot: store.getSnapshot(resAct.claim.sessionId || store.defaultSessionId),
        auditLogs: store.auditLogs
      });
    }

    // Upload link
    const linkMatch = pathname.match(/^\/api\/claims\/([A-Za-z0-9-]+)\/upload-link$/);
    if (method === 'POST' && linkMatch) {
      const claimId = linkMatch[1];
      const body = await readJsonBody(req);
      const session = store.getOrCreateSession(body.sessionId || store.defaultSessionId);
      const result = store.generateUploadLink(session, claimId);
      return sendJson(res, result.statusCode, {
        ...result.body,
        snapshot: store.getSnapshot(session.sessionId),
        auditLogs: store.auditLogs
      });
    }

    // Upload photos
    const photosMatch = pathname.match(/^\/api\/claims\/([A-Za-z0-9-]+)\/photos$/);
    if (method === 'POST' && photosMatch) {
      const claimId = photosMatch[1];
      const body = await readJsonBody(req);
      const session = store.getOrCreateSession(body.sessionId || store.defaultSessionId);
      const result = store.uploadPhotos(session, claimId, body.files || []);
      if (result.ok && store.claims.has(claimId)) {
        const updatedClaim = store.claims.get(claimId);
        rtcHub.broadcastScoped('claim_updated', updatedClaim.policyId, { claim: updatedClaim });
      }
      return sendJson(res, result.statusCode, {
        ...result.body,
        snapshot: scopeSnapshotForUser(store.getSnapshot(session.sessionId), authUser),
        auditLogs: isSpecialist(authUser) ? store.auditLogs : []
      });
    }

    // Claim status (enforces member policy ownership)
    const statusMatch = pathname.match(/^\/api\/claims\/([A-Za-z0-9-]+)\/status$/);
    if (method === 'GET' && statusMatch) {
      const claimId = statusMatch[1];
      const claim = store.claims.get(claimId);
      if (!claim) return sendJson(res, 404, { error: 'CLAIM_NOT_FOUND' });
      if (isMemberPolicyForbidden(authUser, claim.policyId)) {
        return sendJson(res, 403, { error: 'FORBIDDEN_OTHER_CLAIM', message: 'You can only view your own claims.' });
      }
      return sendJson(res, 200, { claim, uploads: store.uploads.get(claimId) || [] });
    }

    // Portal metadata (identifies Customer :3000 vs Specialist :9000/9001)
    if (method === 'GET' && pathname === '/api/portal-info') {
      const activePort = Number(req.socket.localPort || PORT);
      const isSpecPortal = activePort === actualSpecialistPort;
      return sendJson(res, 200, {
        port: activePort,
        customerPort: PORT,
        specialistPort: actualSpecialistPort,
        portalType: isSpecPortal ? 'specialist' : 'customer',
        label: isSpecPortal ? `Specialist Portal (:${actualSpecialistPort})` : `Customer Portal (:${PORT})`,
        peerUrl: isSpecPortal ? `http://localhost:${PORT}` : `http://localhost:${actualSpecialistPort}`
      });
    }

    // Real-time Server-Sent Events (SSE) stream for live call sync & WebRTC signaling
    if (method === 'GET' && pathname === '/api/events') {
      const token = urlObj.searchParams.get('token') || req.headers['authorization'];
      const user = getSessionUser(token);
      if (!user) {
        return sendJson(res, 401, { error: 'NOT_AUTHENTICATED' });
      }
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no'
      });
      res.write(`event: connected\ndata: ${JSON.stringify({ role: user.role, policyId: user.policyId })}\n\n`);
      const removeClient = rtcHub.addClient(res, user);
      const keepAlive = setInterval(() => {
        try { res.write(': ping\n\n'); } catch { /* ignore */ }
      }, 15000);
      res.on('close', () => {
        clearInterval(keepAlive);
        removeClient();
      });
      return;
    }

    // In-App Voice Call / Callback / Toll-Free PIN endpoints
    if (method === 'GET' && pathname === '/api/calls') {
      const all = Array.from(store.calls.values()).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
      const scoped = authUser && authUser.role !== 'SPECIALIST'
        ? all.filter((c) => c.policyId === authUser.policyId)
        : all;
      return sendJson(res, 200, { calls: scoped });
    }

    if (method === 'POST' && pathname === '/api/calls') {
      const body = await readJsonBody(req);
      const sid = resolveSessionIdForUser(authUser, body.sessionId);
      const session = store.getOrCreateSession(sid);
      const { call, handoff } = store.createCall(session, body, authUser);
      rtcHub.broadcastScoped('call_updated', call.policyId, { call });
      rtcHub.broadcastScoped('handoff_updated', call.policyId, { handoff });
      return sendJson(res, 201, {
        call,
        handoff,
        snapshot: scopeSnapshotForUser(store.getSnapshot(session.sessionId), authUser),
        auditLogs: isSpecialist(authUser) || !authUser ? store.auditLogs : []
      });
    }

    // WebRTC signaling relay (offer / answer / ICE candidate) & buffered fetch
    const sigMatch = pathname.match(/^\/api\/calls\/([A-Za-z0-9-]+)\/signal$/);
    if (method === 'POST' && sigMatch) {
      const call = store.calls.get(sigMatch[1]);
      if (!call) return sendJson(res, 404, { error: 'CALL_NOT_FOUND' });
      if (isMemberPolicyForbidden(authUser, call.policyId)) {
        return sendJson(res, 403, { error: 'FORBIDDEN_OTHER_CALL' });
      }
      const body = await readJsonBody(req);
      const fromRole = authUser ? authUser.role : 'POLICYHOLDER';
      rtcHub.saveAndRelaySignal(call.callId, call.policyId, fromRole, body.type, body.payload);
      return sendJson(res, 200, { ok: true });
    }

    const sigGetMatch = pathname.match(/^\/api\/calls\/([A-Za-z0-9-]+)\/signals$/);
    if (method === 'GET' && sigGetMatch) {
      const call = store.calls.get(sigGetMatch[1]);
      if (!call) return sendJson(res, 404, { error: 'CALL_NOT_FOUND' });
      if (isMemberPolicyForbidden(authUser, call.policyId)) {
        return sendJson(res, 403, { error: 'FORBIDDEN_OTHER_CALL' });
      }
      return sendJson(res, 200, { signals: rtcHub.getSignals(call.callId) });
    }

    const answerMatch = pathname.match(/^\/api\/calls\/([A-Za-z0-9-]+)\/answer$/);
    if (method === 'POST' && answerMatch) {
      if (authUser && authUser.role !== 'SPECIALIST') {
        return sendJson(res, 403, { error: 'FORBIDDEN_SPECIALIST_ONLY', message: 'Only a Customer Care Specialist can answer an incoming call.' });
      }
      const call = store.answerCall(answerMatch[1], authUser ? authUser.displayName : undefined);
      if (!call) return sendJson(res, 404, { error: 'CALL_NOT_FOUND' });
      rtcHub.broadcastScoped('call_updated', call.policyId, { call });
      if (call.handoffId) {
        rtcHub.broadcastScoped('handoff_updated', call.policyId, { handoff: store.handoffs.get(call.handoffId) });
      }
      return sendJson(res, 200, {
        call,
        snapshot: store.getSnapshot(call.sessionId),
        auditLogs: store.auditLogs
      });
    }

    const endMatch = pathname.match(/^\/api\/calls\/([A-Za-z0-9-]+)\/end$/);
    if (method === 'POST' && endMatch) {
      const existing = store.calls.get(endMatch[1]);
      if (!existing) return sendJson(res, 404, { error: 'CALL_NOT_FOUND' });
      if (isMemberPolicyForbidden(authUser, existing.policyId)) {
        return sendJson(res, 403, { error: 'FORBIDDEN_OTHER_CALL', message: 'You can only end your own call.' });
      }
      const call = store.endCall(endMatch[1], authUser ? authUser.role : 'USER');
      rtcHub.broadcastScoped('call_updated', call.policyId, { call });
      rtcHub.clearCall(call.callId);
      const sid = resolveSessionIdForUser(authUser, call.sessionId);
      return sendJson(res, 200, {
        call,
        snapshot: scopeSnapshotForUser(store.getSnapshot(sid), authUser),
        auditLogs: isSpecialist(authUser) || !authUser ? store.auditLogs : []
      });
    }

    // Specialist handoff transfer & accept
    if (method === 'POST' && pathname === '/api/handoff/transfer') {
      const body = await readJsonBody(req);
      const session = store.getOrCreateSession(resolveSessionIdForUser(authUser, body.sessionId));
      const handoff = store.createHandoff(session, body.reasonCode || 'EXPLICIT_CUSTOMER_REQUEST', body.reasonText || 'Manual transfer button clicked.');
      rtcHub.broadcastScoped('handoff_updated', session.policyId, { handoff });
      return sendJson(res, 200, {
        handoff,
        snapshot: scopeSnapshotForUser(store.getSnapshot(session.sessionId), authUser),
        auditLogs: isSpecialist(authUser) || !authUser ? store.auditLogs : []
      });
    }

    const acceptMatch = pathname.match(/^\/api\/handoff\/([A-Za-z0-9-]+)\/accept$/);
    if (method === 'POST' && acceptMatch) {
      if (authUser && authUser.role !== 'SPECIALIST') {
        return sendJson(res, 403, { error: 'FORBIDDEN_SPECIALIST_ONLY', message: 'Only a Claims Specialist can accept a transfer.' });
      }
      const handoffId = acceptMatch[1];
      const body = await readJsonBody(req);
      const handoff = store.acceptHandoff(handoffId, body.agentName);
      if (!handoff) return sendJson(res, 404, { error: 'HANDOFF_NOT_FOUND' });
      rtcHub.broadcastScoped('handoff_updated', handoff.customer?.policyId, { handoff });
      return sendJson(res, 200, {
        handoff,
        snapshot: store.getSnapshot(body.sessionId || handoff.sessionId),
        auditLogs: store.auditLogs
      });
    }

    // Fault injection toggles (specialist only!)
    if (method === 'POST' && pathname === '/api/faults') {
      if (authUser && authUser.role !== 'SPECIALIST') {
        return sendJson(res, 403, { error: 'FORBIDDEN_SPECIALIST_ONLY', message: 'Fault injection controls are restricted to Claims Specialists.' });
      }
      const body = await readJsonBody(req);
      const faults = store.setFaults(body);
      return sendJson(res, 200, {
        faults,
        snapshot: store.getSnapshot(body.sessionId || store.defaultSessionId),
        auditLogs: store.auditLogs
      });
    }

    return sendJson(res, 404, { error: 'API_ROUTE_NOT_FOUND', path: pathname });
  } catch (err) {
    return sendJson(res, 500, { error: 'SERVER_ERROR', message: err.message });
  }
}

const requestHandler = (req, res) => {
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (urlObj.pathname.startsWith('/api/')) {
    return handleApi(req, res, urlObj);
  }
  return serveStatic(urlObj.pathname, res);
};

const customerServer = http.createServer(requestHandler);
const specialistServer = http.createServer(requestHandler);

let startedCount = 0;
function logReady() {
  startedCount += 1;
  if (startedCount === 2) {
    console.log(`\n==================================================================`);
    console.log(`  USAA Claims — Dual-Port Live Voice Server Ready (Shared State)`);
    console.log(`  Customer Portal:    http://localhost:${PORT}`);
    console.log(`  Specialist Portal:  http://localhost:${actualSpecialistPort}` + (actualSpecialistPort !== SPECIALIST_PORT ? `  (port ${SPECIALIST_PORT} was busy)` : ''));
    console.log(`  Live 2-way WebRTC audio + instant SSE call sync enabled`);
    console.log(`  Synthetic data only · Zero real personal information`);
    console.log(`==================================================================\n`);
  }
}

customerServer.listen(PORT, '127.0.0.1', logReady);
specialistServer.on('error', (err) => {
  if (err.code === 'EADDRINUSE' && actualSpecialistPort === SPECIALIST_PORT) {
    actualSpecialistPort = SPECIALIST_PORT + 1;
    console.log(`Note: Port ${SPECIALIST_PORT} is already in use by another app. Starting Specialist Portal on port ${actualSpecialistPort}...`);
    specialistServer.listen(actualSpecialistPort, '127.0.0.1', logReady);
  } else {
    console.error('Specialist server error:', err);
  }
});
specialistServer.listen(SPECIALIST_PORT, '127.0.0.1', logReady);
