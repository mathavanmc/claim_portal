'use strict';

/**
 * Synthetic customer-policy profiles & versioned policy wording clauses.
 * ZERO real personal data. All names, registration numbers, phone numbers,
 * policy IDs and claim histories are completely fictional.
 */

const POLICIES = [
  {
    policyId: 'POL-1001',
    policyVersion: 'MOTOR-COMP-2026.1',
    effectiveDate: '2026-01-15',
    expiryDate: '2027-01-14',
    status: 'ACTIVE',
    customer: {
      id: 'CUST-A',
      label: 'Customer A — Straightforward Collision',
      name: 'Ananya Rao (Synthetic)',
      phoneMasked: '+91-90000-••101',
      phoneLast4: '0101',
      city: 'Chennai',
      preferredLanguage: 'en-IN',
      vehicle: 'Synthetic Hatchback · TN-01-XX-1001 (2024)'
    },
    structured: {
      planType: 'Comprehensive (Own Damage + Third-Party)',
      insuredDeclaredValue: 680000,
      compulsoryDeductible: 2000,
      voluntaryDeductible: 0,
      currency: 'INR',
      ncbPercent: 20,
      addons: [
        { code: 'ZERO_DEP', name: 'Zero Depreciation Cover', active: true },
        { code: 'ROADSIDE_ASSIST', name: '24x7 Roadside Assistance', active: true },
        { code: 'ENGINE_PROTECT', name: 'Engine & Hydrostatic Lock Protect', active: false },
        { code: 'RENTAL_COURTESY', name: 'Loss of Use / Courtesy Rental', active: false }
      ],
      requiredPhotos: [
        'Front view with registration plate',
        'Rear view showing damaged bumper',
        'Left and right side 45-degree angles',
        'Close-up of impact area',
        'Odometer / dashboard reading'
      ],
      cashlessGaragesNearCity: [
        { name: 'Synthetic Auto Care — Guindy (Demo)', distanceKm: 4.2, cashless: true },
        { name: 'Demo Motors Workshop — Velachery (Demo)', distanceKm: 6.8, cashless: true }
      ]
    },
    claimHistory: [],
    clauses: [
      {
        clauseId: 'POL-1001-OD-01',
        section: 'Section I · Own Damage Cover',
        version: 'MOTOR-COMP-2026.1',
        title: 'Accidental External Means',
        keywords: ['accident', 'collision', 'rear', 'bumper', 'hit', 'damage', 'cover', 'covered', 'own', 'repair', 'claim', 'car', 'vehicle', 'impact'],
        text: 'The insurer will indemnify the insured against loss or damage to the insured vehicle caused by accidental external means, including collision with another vehicle, subject to policy terms, conditions, exceptions, and assessment by an appointed surveyor.'
      },
      {
        clauseId: 'POL-1001-DED-02',
        section: 'Policy Schedule · Deductibles',
        version: 'MOTOR-COMP-2026.1',
        title: 'Compulsory & Voluntary Deductible',
        keywords: ['deductible', 'excess', 'pay', 'entire', 'full', 'cost', 'amount', '2000', 'rs', 'inr', 'payable', 'out of pocket', 'own share'],
        text: 'A compulsory deductible of ₹2,000 applies to every admissible own-damage claim under this policy. Voluntary deductible is ₹0. The final payable amount is determined only after physical/digital damage assessment and verification of applicable exclusions.'
      },
      {
        clauseId: 'POL-1001-ADD-03',
        section: 'Endorsement · Zero Depreciation',
        version: 'MOTOR-COMP-2026.1',
        title: 'Zero Depreciation Add-on (Active)',
        keywords: ['depreciation', 'zero', 'dep', 'plastic', 'bumper', 'parts', 'addon', 'add-on', 'endorsement'],
        text: 'Zero Depreciation endorsement is active on POL-1001. Admissible replacement parts including plastic and fibre components (such as bumper panels) are assessed without standard depreciation deduction, subject to the ₹2,000 compulsory deductible and claim limits.'
      },
      {
        clauseId: 'POL-1001-EX-04',
        section: 'General Exceptions',
        version: 'MOTOR-COMP-2026.1',
        title: 'Conditions & Non-Binding Notice',
        keywords: ['exclusion', 'approve', 'approval', 'guarantee', 'binding', 'promise', 'alcohol', 'license', 'commercial'],
        text: 'First Notice of Loss (FNOL) registration does not constitute admission of liability or claim approval. Coverage remains subject to valid driving licence, non-commercial private use, absence of intoxication, and standard policy exclusions.'
      },
      {
        clauseId: 'POL-1001-RENT-05',
        section: 'Optional Add-ons · Rental',
        version: 'MOTOR-COMP-2026.1',
        title: 'Courtesy Rental Vehicle (Not Included)',
        keywords: ['rental', 'courtesy', 'replacement', 'car', 'taxi', 'alternate', 'cab', 'garage', 'repair'],
        text: 'Courtesy / loss-of-use rental vehicle cover is NOT included in POL-1001. Cashless repair network information can be shared for convenience, though repair booking and garage authorization occur only after surveyor review and explicit customer confirmation.'
      },
      {
        clauseId: 'POL-1001-DOC-06',
        section: 'Claim Procedure (IRDAI 2024 Aligned)',
        version: 'MOTOR-COMP-2026.1',
        title: 'Consolidated Document Requirement',
        keywords: ['photo', 'photos', 'document', 'documents', 'upload', 'picture', 'evidence', 'checklist', 'submit', 'next'],
        text: 'To avoid piecemeal document requests, please submit all initial intake evidence together where possible: vehicle photographs (front/rear/sides/impact close-up/odometer), policy details, and driving licence copy when requested during assessment.'
      }
    ]
  },
  {
    policyId: 'POL-1002',
    policyVersion: 'MOTOR-COMP-2026.2',
    effectiveDate: '2026-03-01',
    expiryDate: '2027-02-28',
    status: 'ACTIVE',
    customer: {
      id: 'CUST-B',
      label: 'Customer B — Uncertain Coverage (Flood)',
      name: 'Vikram Mehta (Synthetic)',
      phoneMasked: '+91-90000-••202',
      phoneLast4: '0202',
      city: 'Mumbai',
      preferredLanguage: 'en-IN',
      vehicle: 'Synthetic Sedan · MH-02-XX-2002 (2023)'
    },
    structured: {
      planType: 'Comprehensive (Own Damage + Third-Party)',
      insuredDeclaredValue: 940000,
      compulsoryDeductible: 2000,
      voluntaryDeductible: 1000,
      currency: 'INR',
      ncbPercent: 0,
      addons: [
        { code: 'ZERO_DEP', name: 'Zero Depreciation Cover', active: false },
        { code: 'ROADSIDE_ASSIST', name: '24x7 Roadside Assistance', active: true },
        { code: 'ENGINE_PROTECT', name: 'Engine & Hydrostatic Lock Protect', active: false },
        { code: 'RENTAL_COURTESY', name: 'Loss of Use / Courtesy Rental', active: false }
      ],
      requiredPhotos: [
        'Front & rear views with registration plate',
        'Damaged bumper impact close-up',
        'Waterline / flooding evidence on vehicle exterior/interior',
        'Engine bay view (do NOT crank engine if water entered)',
        'Odometer / dashboard warning indicators'
      ],
      cashlessGaragesNearCity: [
        { name: 'Synthetic Motors — Andheri East (Demo)', distanceKm: 5.1, cashless: true },
        { name: 'Demo Auto Clinic — Bandra Kurla (Demo)', distanceKm: 7.4, cashless: true }
      ]
    },
    claimHistory: [
      {
        claimId: 'CLM-40112',
        date: '2026-05-14',
        type: 'WINDSHIELD_CRACK',
        status: 'CLOSED_SETTLED',
        note: 'Previous windshield chip replacement (synthetic historical record).'
      }
    ],
    clauses: [
      {
        clauseId: 'POL-1002-OD-01',
        section: 'Section I · Own Damage Cover',
        version: 'MOTOR-COMP-2026.2',
        title: 'Accidental Impact & External Damage',
        keywords: ['accident', 'bumper', 'collision', 'impact', 'hit', 'damage', 'cover', 'covered', 'own', 'claim'],
        text: 'Accidental impact damage to the insured vehicle (such as bumper deformation from a collision) is covered under Section I, subject to compulsory deductible (₹2,000), voluntary deductible (₹1,000), and surveyor assessment.'
      },
      {
        clauseId: 'POL-1002-EX-02',
        section: 'Section I · Specific Exclusions',
        version: 'MOTOR-COMP-2026.2',
        title: 'Water Ingress & Consequential Engine Loss Exclusion',
        keywords: ['flood', 'flooded', 'water', 'engine', 'hydrostatic', 'lock', 'rain', 'submerged', 'stall', 'stopped', 'consequential', 'ingress', 'excluded', 'exclusion'],
        ambiguityRisk: 'HIGH',
        text: 'Consequential loss or mechanical/electrical breakdown caused by water ingress or hydrostatic lock — including damage resulting from attempting to start or drive a vehicle through waterlogged roads — is EXCLUDED from base own-damage cover unless the Engine & Hydrostatic Lock Protect add-on is listed as active on the policy schedule.'
      },
      {
        clauseId: 'POL-1002-ADD-03',
        section: 'Policy Schedule · Add-on Status',
        version: 'MOTOR-COMP-2026.2',
        title: 'Engine Protect Add-on (NOT Active)',
        keywords: ['engine', 'protect', 'addon', 'add-on', 'hydrostatic', 'water', 'endorsement', 'schedule', 'included', 'flood'],
        ambiguityRisk: 'HIGH',
        text: 'Engine & Hydrostatic Lock Protect add-on is NOT active on POL-1002 (MOTOR-COMP-2026.2). Because both accidental bumper damage and subsequent engine failure in a flooded road are reported, determining proximate cause requires human claims specialist and surveyor review.'
      },
      {
        clauseId: 'POL-1002-DED-04',
        section: 'Policy Schedule · Deductibles',
        version: 'MOTOR-COMP-2026.2',
        title: 'Compulsory & Voluntary Deductibles',
        keywords: ['deductible', 'excess', 'pay', 'cost', 'amount', '2000', '1000', '3000', 'payable'],
        text: 'POL-1002 carries a compulsory deductible of ₹2,000 plus a voluntary deductible of ₹1,000 (₹3,000 combined per admissible claim). Standard depreciation applies because Zero Depreciation is not active.'
      },
      {
        clauseId: 'POL-1002-HIST-05',
        section: 'Policy Record · Claim History',
        version: 'MOTOR-COMP-2026.2',
        title: 'Prior Claim History',
        keywords: ['history', 'previous', 'prior', 'claim', 'old', 'ncb', 'bonus'],
        text: 'One previous claim is recorded on POL-1002: CLM-40112 (2026-05-14, Windshield Crack, Closed). Current NCB is 0%.'
      }
    ]
  },
  {
    policyId: 'POL-1003',
    policyVersion: 'MOTOR-COMP-2026.1',
    effectiveDate: '2026-02-01',
    expiryDate: '2027-01-31',
    status: 'ACTIVE',
    customer: {
      id: 'CUST-C',
      label: 'Customer C — Specialist Request (Open Claim)',
      name: 'Priya Nair (Synthetic)',
      phoneMasked: '+91-90000-••303',
      phoneLast4: '0303',
      city: 'Bengaluru',
      preferredLanguage: 'en-IN',
      vehicle: 'Synthetic SUV · KA-03-XX-3003 (2025)'
    },
    structured: {
      planType: 'Comprehensive (Own Damage + Third-Party)',
      insuredDeclaredValue: 1420000,
      compulsoryDeductible: 1000,
      voluntaryDeductible: 0,
      currency: 'INR',
      ncbPercent: 25,
      addons: [
        { code: 'ZERO_DEP', name: 'Zero Depreciation Cover', active: true },
        { code: 'ROADSIDE_ASSIST', name: '24x7 Roadside Assistance', active: true },
        { code: 'ENGINE_PROTECT', name: 'Engine & Hydrostatic Lock Protect', active: true },
        { code: 'RENTAL_COURTESY', name: 'Loss of Use / Courtesy Rental', active: true }
      ],
      requiredPhotos: [
        'Front and rear vehicle views',
        'Side panel damage close-ups',
        'Odometer reading'
      ],
      cashlessGaragesNearCity: [
        { name: 'Synthetic SUV Hub — Whitefield (Demo)', distanceKm: 3.9, cashless: true }
      ]
    },
    claimHistory: [
      {
        claimId: 'CLM-49820',
        date: '2026-12-12',
        type: 'SIDE_SCRAPE',
        status: 'PENDING_APPRAISAL',
        note: 'Open claim — awaiting surveyor appraisal slot confirmation (synthetic record).'
      }
    ],
    clauses: [
      {
        clauseId: 'POL-1003-OD-01',
        section: 'Section I · Own Damage Cover',
        version: 'MOTOR-COMP-2026.1',
        title: 'Comprehensive Cover Summary',
        keywords: ['cover', 'coverage', 'comprehensive', 'deductible', '1000', 'addon', 'policy', 'own', 'damage'],
        text: 'POL-1003 provides comprehensive own-damage cover with ₹1,000 compulsory deductible and active Zero Depreciation, Engine Protect, Roadside Assistance, and Courtesy Rental add-ons (subject to policy limits).'
      },
      {
        clauseId: 'POL-1003-OPEN-02',
        section: 'Claim Record · Open Claim',
        version: 'MOTOR-COMP-2026.1',
        title: 'Active Claim CLM-49820',
        keywords: ['status', 'open', 'existing', 'claim', 'appraisal', 'inspection', 'update', 'manager', 'waiting', 'called'],
        text: 'Open claim CLM-49820 (filed 2026-12-12, side scrape) is currently in PENDING_APPRAISAL status. Appraisal booking is not yet finalized. Escalations or repeated follow-ups should be routed directly to a senior claims specialist with full context.'
      }
    ]
  }
];

function getPolicyById(policyId) {
  return POLICIES.find((p) => p.policyId.toUpperCase() === String(policyId || '').toUpperCase()) || null;
}

function listPublicProfiles() {
  return POLICIES.map((p) => ({
    policyId: p.policyId,
    policyVersion: p.policyVersion,
    status: p.status,
    customerId: p.customer.id,
    label: p.customer.label,
    name: p.customer.name,
    phoneMasked: p.customer.phoneMasked,
    city: p.customer.city,
    vehicle: p.customer.vehicle,
    deductibleSummary: `₹${p.structured.compulsoryDeductible.toLocaleString('en-IN')} compulsory` +
      (p.structured.voluntaryDeductible ? ` + ₹${p.structured.voluntaryDeductible.toLocaleString('en-IN')} voluntary` : ''),
    claimHistoryCount: p.claimHistory.length,
    openClaims: p.claimHistory.filter((c) => c.status !== 'CLOSED_SETTLED').length,
    engineProtect: Boolean(p.structured.addons.find((a) => a.code === 'ENGINE_PROTECT' && a.active))
  }));
}

module.exports = {
  POLICIES,
  getPolicyById,
  listPublicProfiles
};
