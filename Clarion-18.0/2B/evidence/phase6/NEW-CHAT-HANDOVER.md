# Clarion Hybrid · Competition handover · 21 December 2026

The approved pre-competition baseline is 17.0.0. Use the verified portable folder. The project was previously named Clareon. The tagline remains From Documents to Decisions.

- Release directory `<local-workspace>\outputs\17.0`
- Launcher `Clarion-Hybrid\Clarion-Hybrid.exe` and companion `Clarion-Hybrid\Clarion-Update.exe`
- Recovery release `..\16.0` remains intact. Keep it separate. Back up the company before any change.
- Source `Clarion-17.0-source.zip`. Check RELEASE-SHA256.txt and archive-verification.txt before rebuilding. The local development folder is `..\..\work\phase6`. Treat build and generated browser images as disposable development output.

## Verified scope

40/40 local Phase 6 checks and 39/39 regression groups passed. See PHASE6-ACCEPTANCE.md, REGRESSION.md and PERFORMANCE.md. Review SCREENSHOTS.md and COMPETITION-DEMO.md before presenting. The automated AI segment took 16.245 seconds on this host. Allow additional time for reading and review.

The new shell and reusable components live in dist/surface.js and dist/surface.css. The working case, business records, protected company and synthetic demo have distinct scopes. Keep confirmation and authority checks in the original business and native paths. Do not change the legacy signed schema, assembly identity, encrypted storage root, Windows user context, browser keys, protocol headers or backup formats simply to rename them.

## Build and validation

Use Windows x64, the installed .NET Framework compiler, PowerShell, Node, Chrome and Playwright Core. From a fresh extracted folder, run build.ps1 -Destination with the full Clarion-Hybrid.exe path and build-update.ps1 -Destination with the full Clarion-Update.exe path. Preserve the approved models and runtime beside the launcher. There is no need to fetch dependencies. AuditWitness is a separate auditor utility. Use the evidence checks listed in REGRESSION.md.

The initial vault test rejected a changed review and passed unchanged on a fresh fixture. Investigate if it recurs. Never bypass freshness validation. The signed updater rejects ambiguous dual filenames. Old shortcuts still launch the previous directory. Protected demo activity may leave audit metadata.

## Stopping point

No approved local redesign items remain. Independent validation, live provider authorisation, signing custody and deployment remain separate. See EXTERNAL-BLOCKERS.md. Stop at Phase 6. No Phase 3, Phase 4, Payment Watch, model changes, publication or live cloud activity are authorised by this handover.
