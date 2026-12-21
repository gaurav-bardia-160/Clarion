# Portable startup · 18.0.0

1. Keep 17.0 intact. Take and verify an encrypted backup before changing an existing company. Quit the current tray instance. Opening another copy while it is running may simply reopen the old workspace.
2. Keep Clarion-Hybrid.exe beside Clarion-Update.exe, models, runtime and AI-DEPENDENCIES.json. Open the launcher as the normal Windows user. The browser uses the local loopback workspace. Use the same browser profile and default port for existing personal data. No separate service or administrator install is required.
3. From the tray, choose Company sign-in for protected data. New companies create an owner first. Enable local AI only after review. Qwen3.5-2B is bundled. The default policy remains Strict Local. Do not run a standalone model server.
4. Use Add Clarion Hybrid to Start if wanted. The shortcut points to this folder, so recreate it after relocation. The tray’s Pause desktop automation stops scheduled Gmail, protected scanning and browser automation. Individual pauses survive resume.

The name change does not move records. Keep the same Windows user, existing Clareon storage directory, browser profile and port. Existing shortcuts still point to the older binary. Start the new folder directly and confirm About Clarion shows 18.0.0.

## Optional company folder selection

Quit Clarion. Start Clarion-Hybrid.exe with --choose-company-folder. Inspect the current folder, enter a new suffix of up to 40 letters, digits, underscores or hyphens beginning with a letter or digit, then confirm. Blank selects the original Company name. This moves the private company and Incoming folder together within %LOCALAPPDATA%\Clareon. Use the newly displayed Incoming path. Personal browser data, separate Gmail export folders and downloaded backups stay where they are.

Existing targets, links, traversal and ambiguous interrupted moves are rejected. If startup reports ambiguous folders, preserve both directories and the location files for recovery. Never merge team.bin files or remove the journal manually. A failed move before commit rolls back to the old selection. Releases predating the location selector do not understand custom locations. To return to an older program, preserve the current data first and restore a version-compatible backup in a separate profile. Never overwrite a newer company with an older executable.

See RECOVERY.md for retention and restore limits. See runtime-sha256.txt in the release folder to verify bundled components.

## Optional unattended extraction

Use a dedicated authorised test company. Inspect existing Incoming jobs first. Enable Local AI and folder watching, then Enable queued extraction. Leave the tray running. Refresh Company for status. Review proposed fields against the source. Disable queued extraction to revoke ongoing authority. Pausing the folder or desktop also interrupts an active queue attempt. Retry manually after review. The launcher shares one model worker across attended and unattended jobs.

## Setup

Use Company sign-in in the Windows tray. Register the owner once. Choose a private passphrase of at least 14 characters. Save the company name now or in Company profile. Generate and store a recovery code separately. The five milestones resume from saved work. Cancel clears the unsubmitted form. Sign out to pause after registration. Add staff in Employee access and grant only the role needed. Staff should change initial passphrases in Account before working.

Use the section index on desktop or Go to setting in narrow windows. Company profile provides the business type, industry, new sales threshold currency, setup guidance in English, Hindi or Gujarati, support contact and a low CPU setting. Menus remain in English. Existing invoices and saved thresholds retain their currencies. Review financial rules and choose sources separately. No live service is connected by registration.

For a synthetic walkthrough open Overview and select Try a linked example. Check for the Example workspace label before resetting it. Return to working records to leave the example. Use a separate synthetic company for the protected AI walkthrough. See [recovery](RECOVERY.md) and [local updates](SECURE-UPDATES.md).
