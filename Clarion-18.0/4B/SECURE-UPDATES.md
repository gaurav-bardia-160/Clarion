# Local updates for Clarion Hybrid 18

Remote checks are disabled. No production key, endpoint or update package ships with this version. A release folder hash identifies bytes for local comparison. Publisher identity requires a separate trusted key.

## Owner procedure

1. Preserve the entire prior portable folder. Export an encrypted company backup, preview it in an empty test destination and back up external files. Keep any personal browser data separately. Save pending work. Allow disk space for the ZIP, staged copy, extracted payload, original file and encrypted company copies.
2. Only after independent verification, enter the approved publisher fingerprint in Company → Software updates → Trusted publisher. Confirm with your current password. Never trust a fingerprint obtained only from the incoming package. Clearing or changing trust cancels available and staged packages. The company stores the pin under the current Windows profile.
3. Place one authorised package.zip at the displayed Updates location. Choose **Check local package**, review the target and choose **Stage verified package**. Use the same portable path. A new successful check replaces the previous update selection and the single rollback slot. Finish or reverse the previous installation before a new check. A rejected check leaves the earlier selection unchanged. Review the alert and history before proceeding.
4. Quit from the tray. In a PowerShell window in the portable directory, run the appropriate line below, replacing VERSION with the exact four-part target shown in Company. Enter the owner ID and passphrase interactively. Do not put secrets in command lines.

    .\Clarion-Update.exe install VERSION
    .\Clarion-Update.exe recover VERSION
    .\Clarion-Update.exe rollback VERSION

Use **install** once for a staged target. Use **recover** after interruption during replacement or rollback. Use **rollback** only for the latest installed target. Recovery restores the earlier binary without overwriting newer business activity. A failed validation attempts immediate restoration. If recovery fails, keep the whole directory, status.bin, stage files and backup folders intact. Stop writes and verify the original release and independent backup before further action. Do not copy team.bin over a live company.

5. Reopen Clarion. Confirm the version, update status and company records. Review the activity, AI and privacy settings. Recheck the model under Health. An application package replaces only the launcher with embedded assets. Releases needing a different companion, incompatible storage or new runtime require separately reviewed distribution. There is no automatic schema downgrade.

## File compatibility

The companion recognises Clarion-Hybrid.exe and the older Clareon-Hybrid.exe. Keep only one launcher in each folder. Ambiguous dual installations are rejected. The managed identity, protocol tag, trust checks and encryption context remain unchanged. Switch major versions using a separate complete portable folder after backing up. A 16.x package cannot install 17.x.

## Package contract

An exact four-entry ZIP contains manifest.txt, payload.bin, public.blob and signature.bin. The public blob is an RSA public CSP blob. The configured pin is its SHA-256 in hexadecimal. The signature covers the exact UTF-8 manifest bytes using RSA PKCS#1 v1.5 with SHA-256 and a key of at least 2048 bits. No BOM or trailing newline. The seven fields in order are

    Clareon-Hybrid-v1|windows-x64|app|18.0.0.0|18.0.1.0|LENGTH|SHA256

The sample version is illustrative. Use canonical four-part versions, decimal payload length and lowercase payload SHA-256. The installed version must match the source. The target must be newer in the same major series. The app payload must resolve as Clareon-Hybrid with the declared version at installation. The model channel uses model in the third field and a separate counter initially 1.0.0.0. It permits only the existing 1,396,198,496-byte Qwen digest. No other weights are approved. The loader reads fixed entries without extracting archive paths. The staged archive digest, signature, payload and installed source are checked again before replacement.

The local journal uses Windows current-user data protection and the vault identity. It retains the last 30 transitions. Pre-install backup includes the original target and encrypted team store plus any fallback. Review retained update folders as protected backup material. An administrator controlling Windows or the storage can still replace files or roll back a complete profile. No independently held release key, anti-rollback hardware, public feed, distribution signature on this archive or production rollout is claimed.

## Verification

Run tests/updates.ps1 in a clean test source tree, using -Model with the absolute path to the supplied Qwen file for the model case. Allow several GB for disposable local copies. A separate test compilation uses short-lived keys and two isolated fixture assemblies. Failure injection exists only in the test build. The fixture never updates the operator's app or company. See [evidence](evidence/updates.log).
