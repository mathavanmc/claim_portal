import { esc } from './experience.js';

export function renderLoginView({ demoCredentials = [], loginError = '', loginUsername = '', showPassword = false, portalInfo = null }) {
  const isSpecPortal = portalInfo?.portalType === 'specialist';
  const filteredCreds = portalInfo
    ? demoCredentials.filter((c) => (isSpecPortal ? c.role === 'SPECIALIST' : c.role !== 'SPECIALIST'))
    : demoCredentials;
  const peerUrl = portalInfo?.peerUrl || '';
  return `
    <div class="login-backdrop">
      <div class="login-shell">
        <!-- Left: USAA Claims Demo Brand & Sign-in Form -->
        <section class="login-card" aria-label="Sign in to USAA Claims Demo Portal">
          <div class="login-brand">
            <div class="usaa-shield" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
                <path d="m9 12 2 2 4-4"/>
              </svg>
            </div>
            <div>
              <div class="login-brand-name">USAA Claims <span class="badge ${isSpecPortal ? 'badge-emerald' : 'badge-gold'}">${esc(portalInfo?.label || 'Demo Portal')}</span></div>
              <div class="login-brand-sub">${isSpecPortal ? `Live Specialist Queue & WebRTC Voice Answering (:${esc(portalInfo?.specialistPort || 9000)})` : `Customer Auto Claims & Live WebRTC Voice (:${esc(portalInfo?.customerPort || 3000)})`}</div>
            </div>
          </div>

          <h1 class="login-title">Sign in to your account</h1>
          <p class="login-desc">
            Enter one of the synthetic demo credentials on the right to explore <strong>USAA Claims Home</strong>, the <strong>Voice Claims AI (FNOL)</strong>, <strong>Support Chatbot</strong>, and <strong>Specialist Handoff Console</strong>.
          </p>

          <div class="login-notice" role="note">
            <strong>Simulation Notice:</strong> This is a local demonstration prototype using <strong>no real USAA accounts or personal data</strong>. Do not enter real passwords or personal information.
          </div>

          ${loginError ? `<div class="login-error" role="alert">⚠️ ${esc(loginError)}</div>` : ''}

          <form id="loginForm" class="login-form" novalidate>
            <div class="field-group">
              <label for="loginUsername" class="field-label">Username</label>
              <input
                id="loginUsername"
                type="text"
                class="input"
                placeholder="e.g. ananya.rao"
                value="${esc(loginUsername)}"
                autocomplete="username"
                required
              />
            </div>

            <div class="field-group">
              <label for="loginPassword" class="field-label">Password</label>
              <div class="password-wrap">
                <input
                  id="loginPassword"
                  type="${showPassword ? 'text' : 'password'}"
                  class="input"
                  placeholder="Enter demo password"
                  autocomplete="current-password"
                  required
                />
                <button type="button" class="pw-toggle" id="btnTogglePw" aria-label="Toggle password visibility">
                  ${showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            <button type="submit" class="btn btn-navy login-submit" id="btnLoginSubmit">
              Sign In to USAA Claims →
            </button>
          </form>
        </section>

        <!-- Right: Visible Synthetic Demo Credentials -->
        <aside class="creds-card" aria-label="Synthetic demo login credentials">
          <div class="creds-header">
            <h2 style="margin:0;font-size:15px">Demo Login Credentials</h2>
            <span class="badge badge-sim">Synthetic Only</span>
          </div>
          <p style="margin:6px 0 12px;font-size:12.5px;color:rgba(255,255,255,0.8)">
            Click any account card to auto-fill credentials, or press <strong>Fill &amp; Sign In</strong>.
          </p>

          <div class="creds-list">
            ${filteredCreds.map((c) => `
              <div class="cred-item">
                <div class="cred-top">
                  <div>
                    <div class="cred-name">${esc(c.displayName)}</div>
                    <div class="cred-role">${esc(c.roleLabel)} · <span class="mono">${esc(c.policyId)}</span></div>
                  </div>
                  <span class="badge ${c.role === 'SPECIALIST' ? 'badge-gold' : 'badge-cred'}">${esc(c.role)}</span>
                </div>
                <div class="cred-kv">
                  <span>User: <code>${esc(c.username)}</code></span>
                  <span>Pass: <code>${esc(c.password)}</code></span>
                </div>
                <div class="cred-desc">${esc(c.description)}</div>
                <div class="cred-actions">
                  <button type="button" class="btn btn-sm cred-fill-btn" data-action="fill-cred" data-username="${esc(c.username)}" data-password="${esc(c.password)}">
                    Fill
                  </button>
                  <button type="button" class="btn btn-sm cred-login-btn" data-action="quick-login" data-username="${esc(c.username)}" data-password="${esc(c.password)}">
                    Fill &amp; Sign In →
                  </button>
                </div>
              </div>
            `).join('')}
          </div>
          ${peerUrl ? `
            <div style="margin-top:14px;padding-top:12px;border-top:1px solid rgba(255,255,255,0.16);font-size:12px;color:rgba(255,255,255,0.82);display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
              <span>${isSpecPortal ? 'Are you a policyholder?' : 'Are you a claims specialist?'}</span>
              <a href="${esc(peerUrl)}" style="color:#fef3c7;font-weight:700;text-decoration:none">
                ${isSpecPortal ? 'Open Customer Portal →' : 'Open Specialist Portal →'}
              </a>
            </div>
          ` : ''}
        </aside>
      </div>
    </div>
  `;
}
