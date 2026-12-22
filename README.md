# USAA Claims (Demo Portal) — Voice-Native Auto Claims Assistant

Local zero-dependency web application demonstrating a **Login Portal with RBAC member isolation**, **USAA Claims Home**, **Floating Support Chatbot**, **In-App Voice Call / Callback / Toll-Free PIN**, **02.D1 Voice Claims Experience (FNOL)**, **Human Claims Specialist Console**, and **02.D2 Evidence, Controls & Value Brief**.

> **Important:** Uses **100% synthetic demo credentials, policies, claims, SMS OTPs, uploads, calls, and repair networks**. Zero real personal data or live USAA integration.

## Quick Start (Windows / Local)

Double-click **`start.bat`** inside this folder, or run:

```powershell
cd C:\Users\GenAICHNSIRUSR85\Desktop\voice-claims-assistant
node server.js
```

Open **http://localhost:3000** in **Google Chrome** (recommended for native Web Speech API microphone STT + TTS).

> **Note:** Requires Node.js 18+ (`npm install` is not required).

## Run in GitHub Codespaces

Use GitHub Codespaces to run this demo "in GitHub" with a browser-exposed port:

1. Click the badge below to open in Codespaces. It will create a Codespace, auto-start the server, and forward port 3000.

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/mathavanmc/claim_portal?quickstart=1)

2. If the server doesn’t start automatically, run: `node server.js` in the Terminal.
3. Codespaces will auto-forward port 3000 and open the URL in a new browser tab. If not, open the forwarded link that looks like `https://3000-<your-codespace>.app.github.dev`.

If port 3000 is busy in the codespace, run with a different port: `PORT=3001 node server.js` and open the forwarded 3001 link.

## Synthetic Demo Login Credentials

| Username | Password | Role | Access Scope |
| --- | --- | --- | --- |
| `ananya.rao` | `ClaimDemo@2026` | Policyholder | `POL-1001` only (Scenario A — straightforward collision) |
| `vikram.mehta` | `ClaimDemo@2026` | Policyholder | `POL-1002` only (Scenario B — flood / water-ingress exclusion) |
| `priya.nair` | `ClaimDemo@2026` | Policyholder | `POL-1003` only (Scenario C — open claim `CLM-49820`) |
| `specialist` | `AdminDemo@2026` | Specialist | Full access: all policies, Specialist Console, live calls & D2 brief |

## Complete Features Built

1. **Login Page & Role-Based Access Control (RBAC)**
   - Entry login gate with salted `scrypt` password checks (`POST /api/login`, `GET /api/auth/me`, `POST /api/logout`), Show/Hide password toggle, and one-click Demo Credential cards.
   - Strict **member-only data isolation** enforced on both UI and REST APIs (members only see their own policy, claims, calls, and chatbot actions; cross-member requests return `403`).

2. **USAA Claims Home Page**
   - Navy & gold hero banner welcoming the signed-in member with live profile summary (policy ID, OTP status, consent status).
   - KPI strip, quick-action cards, 4-step workflow overview, and member-scoped policy summary (or scenario launchers for specialists).

3. **Floating Support Chatbot (`POST /api/support-bot`)**
   - Accessible on every logged-in screen with quick-reply chips and compact inline action pills.
   - Answers questions on filing FNOL claims, claim status (OTP-gated), photo checklist, deductibles/coverage, garage/rental info (*information only — not booked*), emergency guidance, call options, and live specialist transfer.

4. **In-App Voice Call & Customer Care Connection Options (`POST /api/calls`)**
   - **In-App Voice Call**: Floating bottom-left softphone with Web Audio ringback tone, call timer, `Mute`, 12-key **DTMF Keypad**, and `End Call`.
   - **Schedule a Callback**: Time-slot selection with confirmation ID (`CALL-XXXXXX`).
   - **Toll-Free + Pre-Verified PIN**: Generates a 4-digit session PIN tied to the member's summary for fictional `1800-000-DEMO`.
   - Linked directly to the **Specialist Console** live call queue (`Answer Call` → `CONNECTED` + linked handoff `CONNECTED TO SPECIALIST`).

5. **02.D1 Voice Claims Experience (FNOL)**
   - Chrome Web Speech API STT + SpeechSynthesis TTS with animated waveform canvas and **barge-in interruption** (`Interrupt / Barge-in` button or `Esc` key).
   - AI disclosure notice, DPDP Rules 2025 aligned consent, and step-up **OTP verification** (`403 OTP_REQUIRED` before unlock).
   - Idempotent FNOL submission (`POST /api/claims/fnol` with `Idempotency-Key`), simulated photo upload & validation, and honest connected journey badges (`COMPLETED`, `PENDING`, `NOT BOOKED`, `INFO ONLY`, `SIMULATED`).

6. **Human Claims Specialist Console** *(Specialist role only)*
   - Incoming In-App Calls & Scheduled Callbacks queue (`Answer Call` / `End`).
   - Transfer queue with structured handoff dossier (customer context, OTP/consent status, cited clauses, transcript snapshot, recommended warm greeting) and **Accept Transfer & Join Call**.

7. **02.D2 Evidence, Controls & Value Brief** *(Specialist role only)*
   - **Failure Injection Lab**: Live toggles for ASR outage, Policy API `503`, Claims API `503`, and Document Upload `503`.
   - **Policy Grounding (RAG) Explorer**: Hybrid keyword + semantic retrieval over versioned synthetic clauses.
   - **Decision-Quality Checks**, **Live API / Auth / Consent Audit Trail** (expandable JSON + idempotency replays), evaluation metrics, and regulatory alignment brief (IRDAI 2024 & DPDP Rules 2025).

## REST API Endpoints

- Auth: `GET /api/auth/demo-credentials` · `POST /api/login` · `GET /api/auth/me` · `POST /api/logout`
- Support Bot: `POST /api/support-bot`
- Calls & Callbacks: `GET /api/calls` · `POST /api/calls` · `POST /api/calls/:callId/answer` · `POST /api/calls/:callId/end`
- Session & State: `GET /api/bootstrap` · `GET /api/state` · `POST /api/session/switch` · `POST /api/session/reset` · `POST /api/reset-all`
- Consent & OTP: `POST /api/consent` · `POST /api/auth/otp` · `POST /api/auth/verify`
- Policies & RAG: `GET /api/policies/:policyId` · `POST /api/policies/:policyId/rag`
- Voice Chat & Claims: `POST /api/chat/turn` · `POST /api/claims/fnol` · `POST /api/claims/:claimId/upload-link` · `POST /api/claims/:claimId/photos` · `GET /api/claims/:claimId/status`
- Handoff & Ops: `POST /api/handoff/transfer` · `POST /api/handoff/:handoffId/accept` · `POST /api/faults` · `GET /api/audit`

## Disclaimer
All customer profiles, credentials, policies, claims, OTP codes, uploads, calls, and repair networks are fictional simulation data. Outputs are informational explanations only and do not constitute binding claim approval or repair/rental booking.
