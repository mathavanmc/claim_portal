import { esc } from './experience.js';

export function renderCustomersView(ctx) {
  const customers = ctx.directoryCustomers || [];

  return `
    <div style="margin-bottom:14px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px">
      <div>
        <h1 style="margin:0;font-size:19px">Customer Directory (Read-Only)</h1>
        <div style="font-size:12.5px;color:var(--ink-muted)">
          View policyholder details, deductibles, active add-ons, vehicle records, and claims — without entering the customer's self-service portal.
        </div>
      </div>
      <span class="badge badge-emerald">Specialist View · Synthetic Data Only</span>
    </div>

    ${customers.length === 0 ? `
      <div class="card"><div class="empty-state">Loading customer directory…</div></div>
    ` : `
      <div style="display:flex;flex-direction:column;gap:14px">
        ${customers.map((item) => `
          <section class="card">
            <div class="card-header">
              <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">
                <h2 class="card-title">${esc(item.customer.name)}</h2>
                <span class="badge badge-blue mono">${esc(item.policyId)} (${esc(item.policyVersion)})</span>
                <span class="badge badge-emerald">${esc(item.status)}</span>
              </div>
              <div style="display:flex;gap:6px;flex-wrap:wrap">
                ${item.openHandoffs ? `<span class="badge badge-rose">${item.openHandoffs} Pending Transfer(s)</span>` : ''}
                <span class="badge badge-slate">${item.activeClaims.length} Live FNOL</span>
                <span class="badge badge-slate">${item.callCount} Call(s)</span>
              </div>
            </div>

            <div class="card-body">
              <div class="evidence-grid" style="margin-bottom:0">
                <div>
                  <h3 style="margin:0 0 8px;font-size:13px">Policy &amp; Vehicle Details</h3>
                  <div class="kv-grid">
                    <div class="kv-label">Member ID</div>
                    <div class="kv-val mono">${esc(item.customer.id)}</div>
                    <div class="kv-label">Phone</div>
                    <div class="kv-val mono">${esc(item.customer.phoneMasked)}</div>
                    <div class="kv-label">City</div>
                    <div class="kv-val">${esc(item.customer.city)}</div>
                    <div class="kv-label">Vehicle</div>
                    <div class="kv-val">${esc(item.customer.vehicle)}</div>
                    <div class="kv-label">Coverage Period</div>
                    <div class="kv-val">${esc(item.effectiveDate)} → ${esc(item.expiryDate)}</div>
                    <div class="kv-label">Deductible</div>
                    <div class="kv-val">
                      ₹${item.structured.compulsoryDeductible.toLocaleString('en-IN')} compulsory
                      ${item.structured.voluntaryDeductible ? ` + ₹${item.structured.voluntaryDeductible.toLocaleString('en-IN')} voluntary` : ''}
                    </div>
                  </div>
                </div>

                <div>
                  <h3 style="margin:0 0 8px;font-size:13px">Add-ons &amp; Claims History</h3>
                  <div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:10px">
                    ${item.structured.addons.map((a) => `
                      <span class="badge ${a.active ? 'badge-emerald' : 'badge-slate'}">
                        ${a.active ? '✓' : '✕'} ${esc(a.name)}
                      </span>
                    `).join('')}
                  </div>

                  <div style="font-size:12px;font-weight:700;margin-bottom:5px;color:var(--ink-secondary)">Live / Historical Claims:</div>
                  ${(item.activeClaims.length === 0 && item.claimHistory.length === 0) ? `
                    <div style="font-size:12px;color:var(--ink-muted)">No active or prior claims recorded.</div>
                  ` : `
                    <div style="display:flex;flex-direction:column;gap:5px">
                      ${item.activeClaims.map((clm) => `
                        <div style="padding:6px 9px;border:1px solid var(--emerald-border);background:var(--emerald-soft);border-radius:7px;font-size:12px">
                          <strong class="mono">${esc(clm.claimId)}</strong> · <strong>${esc(clm.statusLabel)}</strong>
                          <span style="color:var(--ink-muted)"> · ${esc(clm.incidentType)} (${esc(clm.incidentDate)})</span>
                        </div>
                      `).join('')}
                      ${item.claimHistory.map((h) => `
                        <div style="padding:6px 9px;border:1px solid var(--border);background:var(--surface-alt);border-radius:7px;font-size:12px">
                          <strong class="mono">${esc(h.claimId)}</strong> · ${esc(h.status)} · ${esc(h.type)} (${esc(h.date)})
                        </div>
                      `).join('')}
                    </div>
                  `}
                </div>
              </div>
            </div>
          </section>
        `).join('')}
      </div>
    `}
  `;
}
