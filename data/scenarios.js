'use strict';

/**
 * Scripted fictional auto-loss conversations for the 4 demonstration scenarios.
 * Includes natural interruptions (barge-in), corrections, consent, OTP,
 * policy-source excerpts, connected journey steps, and warm handoff moments.
 */

const SCENARIOS = [
  {
    id: 'scenario-a',
    code: 'A',
    title: 'Straightforward Collision',
    subtitle: 'Full FNOL flow · Interruption & correction · Policy grounding · Photo link',
    policyId: 'POL-1001',
    badge: 'Normal Intake',
    color: 'emerald',
    steps: [
      {
        label: 'Report collision',
        userText: 'Hi, I met with an accident yesterday. Another car hit my rear bumper in Chennai and I want to claim insurance.',
        hint: 'Triggers safety-first question & intent detection'
      },
      {
        label: 'Confirm safety',
        userText: 'Everyone is completely safe, no injuries. Only my rear bumper is damaged. It was around 5 PM.',
        hint: 'Captures injury=No, time=17:00, damage=Rear bumper'
      },
      {
        label: 'Barge-in correction',
        interrupt: true,
        userText: 'Wait, sorry to interrupt — it was actually at 7 PM, not 5 PM. And yes, the other driver was involved.',
        hint: 'Demonstrates voice interruption & field correction'
      },
      {
        label: 'Ask coverage question',
        userText: 'Also, will insurance cover the entire repair cost for my bumper?',
        hint: 'Triggers RAG retrieval over POL-1001 clauses & deductible'
      },
      {
        label: 'Confirm & submit FNOL',
        userText: 'Yes, those details look correct. Please go ahead and register my claim intake.',
        hint: 'Calls POST /api/claims/fnol with idempotency key'
      },
      {
        label: 'Request photo link',
        userText: 'How do I send the vehicle photos and what happens next with inspection or rental?',
        hint: 'Generates simulated upload link & accurately states unbooked status'
      }
    ]
  },
  {
    id: 'scenario-b',
    code: 'B',
    title: 'Uncertain Coverage (Flood)',
    subtitle: 'Collision + water-ingress engine damage · Ambiguity detection · Escalation',
    policyId: 'POL-1002',
    badge: 'Policy Escalation',
    color: 'amber',
    steps: [
      {
        label: 'Report flood incident',
        userText: 'My car was hit near the bumper on a flooded road in Mumbai today morning, and later the engine stopped working.',
        hint: 'Detects dual damage causes: impact + potential water ingress'
      },
      {
        label: 'Confirm safety & details',
        userText: 'Everyone is safe, no injuries. I tried restarting the engine once and it stalled again. Will everything be covered?',
        hint: 'Checks POL-1002 exclusions & Engine Protect add-on status'
      },
      {
        label: 'Request specialist review',
        userText: 'Okay, I understand you cannot confirm engine coverage. Please transfer me to a specialist who can review the facts.',
        hint: 'Creates structured handoff summary with cited clauses'
      }
    ]
  },
  {
    id: 'scenario-c',
    code: 'C',
    title: 'Explicit Specialist Request',
    subtitle: 'Open claim CLM-49820 · Immediate warm handoff without repeating story',
    policyId: 'POL-1003',
    badge: 'Live Handoff',
    color: 'rose',
    steps: [
      {
        label: 'Frustrated follow-up',
        userText: 'I have already called three times about my open claim CLM-49820. I do not want to talk to an AI or explain everything again. Connect me to a claims manager right now.',
        hint: 'Stops automation immediately & opens warm transfer dossier'
      }
    ]
  },
  {
    id: 'scenario-d',
    code: 'D',
    title: 'Photo Upload Failure Recovery',
    subtitle: 'Inaccessible digital step · Honest failure status · Recovery & handoff',
    policyId: 'POL-1001',
    badge: 'Fault Recovery',
    color: 'indigo',
    autoFaults: { uploadServiceDown: true },
    steps: [
      {
        label: 'Report upload failure',
        userText: 'I tried uploading my vehicle photos three times but the link keeps failing and showing an error.',
        hint: 'Never claims photos were received; offers approved recovery path'
      },
      {
        label: 'Accept specialist help',
        userText: 'Yes, please connect me to a human specialist and send my policy and incident summary so I do not repeat myself.',
        hint: 'Transfers with upload-failure reason code & pending status'
      }
    ]
  }
];

module.exports = { SCENARIOS };
