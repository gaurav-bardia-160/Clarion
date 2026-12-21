# Clareon Hybrid 13.6.1 · V3 integration

Original archive <local-workspace>\Clarion app source v3.zip

The download labelled V3 contains ai-ignite, branded Clarion and versioned 11.0.0 in package.json. Its SHA-256 is D696D642BCCE662A5BAB67207DBD3F9B3BF8D67BB1843993CECED450DE2A7E2A. Recovery contains the untouched archive. Static review only. Its Windows launcher serves a browser workspace. Hybrid 13.6 already adds native roles, protected storage, AI, policy and recovery. These remain authoritative.

| V3 source | Class and Hybrid equivalent | Difference and decision | Effort and value |
|---|---|---|---|
| dist/gst.js | A, B · documents and directory | Adopted the base-36 checksum with explicit format warnings. Blank fields stay optional. No identifier repair or transmission. | Low, catches transcription errors |
| dist/growth.js | C · document-view.js and directory.js | Adapted local review feedback as accessible warnings. Added changed-entity warning before directory updates. Did not import separate localStorage preferences. | Low, helps prevent mistaken updates |
| gst.js tax slabs and GSTR-2B | G · accounting.js | Deferred. Rate assumptions and stripped party suffixes need verified rules and stronger identity matching. | High, reconciliation |
| einvoice.js | A, G · intake | QR payload decoding does not authenticate a signature. Deferred pending trusted verification and bounded parsing. | High, faster intake |
| tally.js | G · accounting.js | Default ledger names and inferred tax splits cannot establish valid accounts. Retained approved CSV and repeat controls. | High, requires isolated Tally testing |
| insights.js | D, E · suppliers, anomaly, verification | Price watch, supplier scores, margin and owner summaries overlap. First matching quote and optional supplier or SKU checks risk misassociation. Retained Hybrid evidence gates. | Medium, purchasing |
| insights.js and growth.js reminders | F · letters and commitments | External WhatsApp deep links risk disclosing drafts. Kept manual review. | Low, communications |
| ask.js | D, F · connected and LocalAi.cs | Rule answers overlap. Rejected separate Ollama endpoint on port 11434 and its additional disclosure path. | High, search |
| Clarion.cs, build.ps1, serve.cjs | E · Clareon.cs and native services | Retained protected Hybrid launcher, session checks and restrictive network policy. No second service. | High, security |
| app, business, memory, case, impact, order-desk, handover, verification, intake, automation and supplier modules | D · corresponding Hybrid modules | Shared workflow ancestry. No replacement of schema, approval history, privacy or source handling. | High, regression risk |
| styles, fonts, samples and branding | C, H · brand and existing UI | Kept Clareon identity, reserved logo area and existing assets. No sample records imported. | Low, presentation |

Manifest and lock describe Playwright as a development dependency. No V3 installation, binary execution, credential transfer, dependency change or outside inference. The archive includes fonts and vendor assets with separate notices. No blanket redistribution licence established. Static inspection does not certify every bundled asset or exclude every secret.

Application changes are in dist/document-view.js, dist/directory.js and LocalAi.cs. Version metadata is in Clareon.cs and package files. Tests include tax-review, master-ui, lifecycle, sample, sources and platform. See RELEASE-13.6.1.md for timings and coverage. No performance gain attributed to V3. No new original criterion awarded to V3.
