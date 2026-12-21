# Clarion Hybrid 18.0 — 2B Edition

Version 18.0.0. From Documents to Decisions.

The Hybrid application keeps local checks and Qwen inference distinct. New features include a revision-based investigation, supplier disruption comparison, routed offline rehearsal, interrupted-job history, advisory financial queue, statement reconciliation, grouped exposure, due-date schedules and owner-managed synthetic model evaluation. The native background job shares company state. No payment service, new database or live cloud endpoint is installed.

Use Windows x64 and the complete Clarion-Hybrid folder. See HYBRID-INSTALL.md. Quit previous tray processes before starting. Separate folders can share the same per-user data and browser origin. Use separate Windows profiles for rehearsal and production data. Preserve the previous folder and verified encrypted backup. Never use real records for competition rehearsals.

## Build and verify

Extract the source ZIP into an empty directory. Use Windows PowerShell with .NET Framework 4.x compiler and PowerShell 7 available. Run `./build.ps1 -Destination "$PWD/build/Clarion-Hybrid.exe"` and `./build-update.ps1 -Destination "$PWD/build/Clarion-Update.exe"`. Follow AUDIT-WITNESS.md for the optional witness. Keep the supplied models, runtime and AI-DEPENDENCIES.json alongside the launcher for inference. prepare-hybrid.ps1 is a separate dependency preparation utility. The archive omits model weights and Windows binaries. Local release testing used Node, playwright-core with Chrome, PowerShell and Python. Test upgrades require the earlier executable in build/previous-17.0.exe.

Model Qwen3.5-2B Q4_K_M from bartowski/Qwen_Qwen3.5-2B-GGUF revision `7d26695454df6de5fbcce2e58681e62dae06ce43`. File `models/Qwen_Qwen3.5-2B-Q4_K_M.gguf`. SHA-256 `57a1085840f497d764a7fc5d346922dbde961efb54cc792ea81d694fd846a1d8`. Apache-2.0 as declared in metadata. The bundled llama.cpp CPU runtime is MIT licensed. Retain all third-party notices and review redistribution separately. Payment Watch is user-supplied.

Local release hashes cover every file except the manifest itself. The clean build compares managed method bodies and embedded files. Whole PE hashes may differ between builds. The legacy managed name and data paths preserve migration compatibility.
