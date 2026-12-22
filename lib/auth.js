'use strict';

const crypto = require('crypto');

const SALT = 'usaa-claims-demo-salt-2026';

function hashPassword(plain) {
  return crypto.scryptSync(String(plain), SALT, 32);
}

/**
 * Fictional demo accounts mapped to our synthetic policy profiles.
 * Zero real user credentials or personal data.
 */
const DEMO_USERS = [
  {
    username: 'ananya.rao',
    passwordHash: hashPassword('ClaimDemo@2026'),
    demoPasswordHint: 'ClaimDemo@2026',
    displayName: 'Ananya Rao (Synthetic)',
    role: 'POLICYHOLDER',
    roleLabel: 'Policyholder · Scenario A',
    policyId: 'POL-1001',
    defaultScenarioId: 'scenario-a',
    description: 'Comprehensive cover, ₹2,000 deductible, no prior claims.'
  },
  {
    username: 'vikram.mehta',
    passwordHash: hashPassword('ClaimDemo@2026'),
    demoPasswordHint: 'ClaimDemo@2026',
    displayName: 'Vikram Mehta (Synthetic)',
    role: 'POLICYHOLDER',
    roleLabel: 'Policyholder · Scenario B',
    policyId: 'POL-1002',
    defaultScenarioId: 'scenario-b',
    description: 'Flood/water-ingress exclusion case (no Engine Protect).'
  },
  {
    username: 'priya.nair',
    passwordHash: hashPassword('ClaimDemo@2026'),
    demoPasswordHint: 'ClaimDemo@2026',
    displayName: 'Priya Nair (Synthetic)',
    role: 'POLICYHOLDER',
    roleLabel: 'Policyholder · Scenario C',
    policyId: 'POL-1003',
    defaultScenarioId: 'scenario-c',
    description: 'Open claim CLM-49820 awaiting appraisal · specialist transfer.'
  },
  {
    username: 'specialist',
    passwordHash: hashPassword('AdminDemo@2026'),
    demoPasswordHint: 'AdminDemo@2026',
    displayName: 'Meera Krishnan (Demo Specialist)',
    role: 'SPECIALIST',
    roleLabel: 'Claims Specialist & Reviewer',
    policyId: 'POL-1001',
    defaultScenarioId: 'scenario-a',
    description: 'Full access to Claims Home, Voice FNOL, Specialist Queue & D2 Brief.'
  }
];

const authSessions = new Map(); // token -> { username, createdAt }

function sanitizeUser(u) {
  return {
    username: u.username,
    displayName: u.displayName,
    role: u.role,
    roleLabel: u.roleLabel,
    policyId: u.policyId,
    defaultScenarioId: u.defaultScenarioId,
    description: u.description
  };
}

function listDemoCredentials() {
  return DEMO_USERS.map((u) => ({
    username: u.username,
    password: u.demoPasswordHint,
    displayName: u.displayName,
    role: u.role,
    roleLabel: u.roleLabel,
    policyId: u.policyId,
    description: u.description
  }));
}

function authenticate(username, password) {
  const uname = String(username || '').trim().toLowerCase();
  const user = DEMO_USERS.find((u) => u.username === uname);
  if (!user) return null;
  const candidate = hashPassword(password || '');
  if (!crypto.timingSafeEqual(user.passwordHash, candidate)) return null;
  const token = crypto.randomBytes(24).toString('hex');
  authSessions.set(token, { username: user.username, createdAt: new Date().toISOString() });
  return { token, user: sanitizeUser(user) };
}

function getSessionUser(token) {
  if (!token) return null;
  const clean = String(token).replace(/^Bearer\s+/i, '').trim();
  const entry = authSessions.get(clean);
  if (!entry) return null;
  const user = DEMO_USERS.find((u) => u.username === entry.username);
  return user ? sanitizeUser(user) : null;
}

function logout(token) {
  if (!token) return false;
  const clean = String(token).replace(/^Bearer\s+/i, '').trim();
  return authSessions.delete(clean);
}

module.exports = {
  authenticate,
  getSessionUser,
  logout,
  listDemoCredentials
};
