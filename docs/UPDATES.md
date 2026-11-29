# Windows application updates (RC.4)

## First-time owner setup

The public repository distributes updates through GitHub Releases. The updater is enabled only in a packaged Windows x64 NSIS installation with an embedded release public key. Portable, Demo and ordinary unsigned CI builds do not install updates.

Generate the long-lived Ed25519 release key **on a trusted local computer**, never in a conversation or CI log:

    npm run update:key

The script writes public.pem and private.pem to ~/.novel-runtime-release-key outside the repository. Do not regenerate on every release. Back up the private key securely. In GitHub repository Settings:
- Secrets and variables > Actions > Variables: create NR_UPDATE_PUBLIC_KEY using public.pem.
- Environments: create release, restrict deployments to main, optionally require approval.
- In that environment's secrets: set NR_UPDATE_PRIVATE_KEY to private.pem.

Do not paste the private key into a chat, source file, issue or build log. No GitHub Token is needed by installed clients.

Merge reviewed code to main. Bump the version in package.json and package-lock.json for each release. Actions > Trusted Windows Release > Run workflow on main. This runs full regression, builds NSIS + portable + blockmap + latest.yml, verifies/signs the installer manifest in a separate protected job and uploads a draft before publishing. Existing tags/releases are not overwritten. Ordinary PR runs only produce test artifacts. Do not install an unsigned development artifact expecting automatic updates.

## Usage

Download and install Novel-Runtime-Setup-VERSION.exe from the first trusted Release. Existing app data uses the same userData directory. Preview is the default on RC builds; Stable only accepts stable versions. App checks after ten seconds and every thirty minutes while idle; GitHub discovery has no credentials. Click the corner indicator, download in the background, then explicitly save and restart. Download uses electron-updater's NSIS differential support with full-file fallback. No update runs on normal exit. An active Agent task or open editor dialog prevents installation.

## Trust and recovery

Signed manifest binds repository, version, channel, expected installer filename, size, SHA-512 and the channel metadata digest. The client checks the Ed25519 signature, validates the updater's parsed metadata and hashes the downloaded installer again just before installation. No arbitrary feed URLs or web installers. No downgrade. Ed25519 authentication does not replace Authenticode/SmartScreen or a secure initial installation. Initial install must be trusted; don't substitute an untrusted public key. Windows code signing remains optional future work. GitHub can withhold a release; this is not a guarantee of freshness.

Before installing, a verified SQLite snapshot of all existing project/branch databases is stored in userData/update-backups, alongside backup.json and titles; credentials aren't copied. The next version snapshots again before schema migration when version changes, and reopens the selected project/branch. Backups remain local, are not encrypted, and require manual retention management. Installation/OS failures are not guaranteed to be reversible automatically: download the previous portable/installer, close the app, preserve the current userData, and restore the corresponding database snapshots (including all relative paths) only if needed. Never run two versions on one data directory concurrently. Real signed-release-to-release Windows installation is a release acceptance test, not established by a mock or Linux CI.

CI additionally checks actual NSIS installer metadata against installer bytes, requires the portable and blockmap files, and extracts the public trust key from the packed application. The release signing job compares that extracted public key with its private key before publishing. Unsaved knowledge edits block installation until saved or explicitly discarded.
