'use strict';

/**
 * Lightweight Server-Sent Events (SSE) hub + WebRTC signaling buffer.
 * Zero external dependencies. Shares live state across Customer (:3000)
 * and Specialist (:9000) portals inside the same Node.js process.
 */
class RtcHub {
  constructor() {
    this.clients = new Set(); // { res, user }
    this.signals = new Map(); // callId -> { offer, answer, callerCandidates: [], calleeCandidates: [] }
  }

  addClient(res, user) {
    const client = { res, user };
    this.clients.add(client);
    return () => {
      this.clients.delete(client);
    };
  }

  _send(res, event, data) {
    try {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    } catch {
      // client closed
    }
  }

  /**
   * Broadcast call or handoff state update with strict RBAC scoping:
   * SPECIALIST sees all events; POLICYHOLDER sees only events matching their policyId.
   */
  broadcastScoped(event, policyId, payload) {
    for (const c of this.clients) {
      const isSpec = c.user && c.user.role === 'SPECIALIST';
      const isOwner = c.user && policyId && String(c.user.policyId).toUpperCase() === String(policyId).toUpperCase();
      if (isSpec || isOwner) {
        this._send(c.res, event, payload);
      }
    }
  }

  _ensureCallBucket(callId) {
    if (!this.signals.has(callId)) {
      this.signals.set(callId, {
        offer: null,
        answer: null,
        callerCandidates: [],
        calleeCandidates: []
      });
    }
    return this.signals.get(callId);
  }

  saveAndRelaySignal(callId, policyId, fromRole, type, payload) {
    const bucket = this._ensureCallBucket(callId);
    const isFromSpecialist = fromRole === 'SPECIALIST';

    if (type === 'offer') {
      bucket.offer = payload;
    } else if (type === 'answer') {
      bucket.answer = payload;
    } else if (type === 'candidate' && payload) {
      if (isFromSpecialist) bucket.calleeCandidates.push(payload);
      else bucket.callerCandidates.push(payload);
    }

    // Relay ONLY to opposite side (Specialist <-> Member owner of policyId)
    for (const c of this.clients) {
      if (!c.user) continue;
      if (isFromSpecialist) {
        if (c.user.role !== 'SPECIALIST' && String(c.user.policyId).toUpperCase() === String(policyId).toUpperCase()) {
          this._send(c.res, 'rtc_signal', { callId, fromRole, type, payload });
        }
      } else {
        if (c.user.role === 'SPECIALIST') {
          this._send(c.res, 'rtc_signal', { callId, fromRole, type, payload });
        }
      }
    }
    return bucket;
  }

  getSignals(callId) {
    return this._ensureCallBucket(callId);
  }

  clearCall(callId) {
    this.signals.delete(callId);
  }
}

module.exports = { RtcHub };
