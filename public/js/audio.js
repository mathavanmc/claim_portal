/**
 * Minimal offline Web Audio API synthesizer for gentle ringback tone
 * and DTMF keypad tones in the simulated In-App Softphone.
 */
class CallAudio {
  constructor() {
    this.ctx = null;
    this.ringTimer = null;
    this.muted = false;
  }

  _ensureCtx() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      try { this.ctx = new AudioCtx(); } catch { return null; }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  playTone(freqA, freqB, durationMs = 180, volume = 0.04) {
    if (this.muted) return;
    const ctx = this._ensureCtx();
    if (!ctx) return;
    try {
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(volume, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + durationMs / 1000);
      gain.connect(ctx.destination);

      const osc1 = ctx.createOscillator();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(freqA, ctx.currentTime);
      osc1.connect(gain);
      osc1.start();
      osc1.stop(ctx.currentTime + durationMs / 1000);

      if (freqB) {
        const osc2 = ctx.createOscillator();
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(freqB, ctx.currentTime);
        osc2.connect(gain);
        osc2.start();
        osc2.stop(ctx.currentTime + durationMs / 1000);
      }
    } catch { /* ignore */ }
  }

  startRingback() {
    this.stopRingback();
    const chirp = () => this.playTone(440, 480, 650, 0.025);
    chirp();
    this.ringTimer = setInterval(chirp, 2600);
  }

  stopRingback() {
    if (this.ringTimer) {
      clearInterval(this.ringTimer);
      this.ringTimer = null;
    }
  }

  playDtmf(digit) {
    const map = {
      '1': [697, 1209], '2': [697, 1336], '3': [697, 1477],
      '4': [770, 1209], '5': [770, 1336], '6': [770, 1477],
      '7': [852, 1209], '8': [852, 1336], '9': [852, 1477],
      '*': [941, 1209], '0': [941, 1336], '#': [941, 1477]
    };
    const freqs = map[String(digit)] || [770, 1336];
    this.playTone(freqs[0], freqs[1], 140, 0.045);
  }

  playConnectedChime() {
    this.stopRingback();
    this.playTone(587, 880, 220, 0.04);
  }
}

export const callAudio = new CallAudio();
