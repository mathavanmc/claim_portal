/**
 * Real Browser-to-Browser Full-Duplex WebRTC Audio Engine.
 * Streams live microphone audio directly between Customer (:3000) and
 * Specialist (:9000) using our Node.js SSE signaling relay — zero external APIs.
 */
export class WebRTCCallEngine {
  constructor({ sendSignal, fetchSignals, onStatus, onLevel, onError }) {
    this.sendSignal = sendSignal;
    this.fetchSignals = fetchSignals;
    this.onStatus = onStatus || (() => {});
    this.onLevel = onLevel || (() => {});
    this.onError = onError || (() => {});

    this.pc = null;
    this.localStream = null;
    this.audioEl = null;
    this.callId = null;
    this.role = null; // 'caller' | 'callee'
    this.muted = false;
    this.pendingCandidates = [];
    this.levelTimer = null;
    this.audioCtx = null;
    this.mediaState = 'idle'; // idle | requesting_mic | connecting | live | no_mic
  }

  _ensureAudioEl() {
    if (!this.audioEl) {
      this.audioEl = document.createElement('audio');
      this.audioEl.autoplay = true;
      this.audioEl.playsInline = true;
      this.audioEl.style.display = 'none';
      document.body.appendChild(this.audioEl);
    }
    return this.audioEl;
  }

  _setMediaState(s) {
    this.mediaState = s;
    this.onStatus(s);
  }

  async _acquireMic() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this._setMediaState('no_mic');
      this.onError('Browser microphone API unavailable — call signaling & timer remain live.');
      return null;
    }
    try {
      this._setMediaState('requesting_mic');
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video: false
      });
      this._startLevelMeter(stream);
      return stream;
    } catch (err) {
      this._setMediaState('no_mic');
      this.onError('Microphone permission denied or no mic found — call remains connected without live audio.');
      return null;
    }
  }

  _startLevelMeter(stream) {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.audioCtx = new AudioCtx();
      const src = this.audioCtx.createMediaStreamSource(stream);
      const analyser = this.audioCtx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);
      this.levelTimer = setInterval(() => {
        if (this.muted) {
          this.onLevel(0);
          return;
        }
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const avg = Math.min(100, Math.round((sum / data.length) * 2.2));
        this.onLevel(avg);
      }, 120);
    } catch { /* ignore */ }
  }

  _createPeerConnection(callId) {
    const pc = new RTCPeerConnection({ iceServers: [] });
    pc.onicecandidate = (e) => {
      if (e.candidate) {
        this.sendSignal(callId, 'candidate', e.candidate).catch(() => {});
      }
    };
    pc.ontrack = (e) => {
      const el = this._ensureAudioEl();
      el.srcObject = e.streams[0];
      el.play().catch(() => {});
      this._setMediaState('live');
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') this._setMediaState('live');
      if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
        this._setMediaState('connecting');
      }
    };
    return pc;
  }

  async _flushCandidates() {
    if (!this.pc || !this.pc.remoteDescription) return;
    while (this.pendingCandidates.length) {
      const cand = this.pendingCandidates.shift();
      try {
        await this.pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch { /* ignore */ }
    }
  }

  async startCaller(callId) {
    this.cleanup();
    this.callId = callId;
    this.role = 'caller';
    this.localStream = await this._acquireMic();
    this.pc = this._createPeerConnection(callId);
    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        this.pc.addTrack(track, this.localStream);
      }
    } else {
      // Receive-only audio transceiver so WebRTC negotiates even without local mic
      this.pc.addTransceiver('audio', { direction: 'recvonly' });
    }
    this._setMediaState('connecting');
    const offer = await this.pc.createOffer();
    await this.pc.setLocalDescription(offer);
    await this.sendSignal(callId, 'offer', offer);
  }

  async answerAsCallee(callId) {
    this.cleanup();
    this.callId = callId;
    this.role = 'callee';
    this.localStream = await this._acquireMic();
    this.pc = this._createPeerConnection(callId);
    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        this.pc.addTrack(track, this.localStream);
      }
    } else {
      this.pc.addTransceiver('audio', { direction: 'recvonly' });
    }
    this._setMediaState('connecting');
    const { signals } = await this.fetchSignals(callId);
    if (signals?.offer) {
      await this.pc.setRemoteDescription(new RTCSessionDescription(signals.offer));
      const answer = await this.pc.createAnswer();
      await this.pc.setLocalDescription(answer);
      await this.sendSignal(callId, 'answer', answer);
      for (const c of (signals.callerCandidates || [])) {
        try { await this.pc.addIceCandidate(new RTCIceCandidate(c)); } catch { /* ignore */ }
      }
    }
  }

  async handleRemoteSignal(msg) {
    if (!msg || msg.callId !== this.callId || !this.pc) return;
    try {
      if (msg.type === 'answer' && this.role === 'caller' && !this.pc.remoteDescription) {
        await this.pc.setRemoteDescription(new RTCSessionDescription(msg.payload));
        await this._flushCandidates();
      } else if (msg.type === 'offer' && this.role === 'callee' && !this.pc.remoteDescription) {
        await this.pc.setRemoteDescription(new RTCSessionDescription(msg.payload));
        const answer = await this.pc.createAnswer();
        await this.pc.setLocalDescription(answer);
        await this.sendSignal(this.callId, 'answer', answer);
        await this._flushCandidates();
      } else if (msg.type === 'candidate' && msg.payload) {
        if (this.pc.remoteDescription) {
          await this.pc.addIceCandidate(new RTCIceCandidate(msg.payload));
        } else {
          this.pendingCandidates.push(msg.payload);
        }
      }
    } catch (err) {
      this.onError(`WebRTC signaling warning: ${err.message}`);
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        track.enabled = !this.muted;
      }
    }
  }

  cleanup() {
    if (this.levelTimer) {
      clearInterval(this.levelTimer);
      this.levelTimer = null;
    }
    this.onLevel(0);
    if (this.audioCtx) {
      try { this.audioCtx.close(); } catch { /* ignore */ }
      this.audioCtx = null;
    }
    if (this.localStream) {
      for (const t of this.localStream.getTracks()) {
        try { t.stop(); } catch { /* ignore */ }
      }
      this.localStream = null;
    }
    if (this.pc) {
      try { this.pc.close(); } catch { /* ignore */ }
      this.pc = null;
    }
    if (this.audioEl) {
      this.audioEl.srcObject = null;
    }
    this.callId = null;
    this.role = null;
    this.pendingCandidates = [];
    this._setMediaState('idle');
  }
}
