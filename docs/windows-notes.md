## Downloads in this release

| File | For |
| --- | --- |
| `Seas-AI-<version>-Setup.exe` | Windows 10/11 x64 installer |
| `Seas-AI-<version>-x86_64.AppImage` | Linux x64 |
| `Seas-AI-Cloudflare-<version>.zip` | Web build for Cloudflare Pages |

---

# Windows: "Smart App Control blocked an app that may be unsafe"

Windows 11 shows this box for `Seas AI.exe` because the installer is **not code-signed**.
Nothing is corrupt: Smart App Control only runs apps that are signed by a trusted
publisher or already have a good reputation, and it has **no "Run anyway" button**.

The blocked path is the installed copy, so you can fix it without downloading anything
again.

## Fix it on this PC (about 2 minutes)

1. Start menu → **Windows Security**.
2. **App & browser control** → **Smart App Control settings**.
3. Set it to **Off**, confirm, then launch `Seas AI` (or run
   `Seas-AI-<version>-Setup.exe` again).

What to expect:

- Microsoft does not allow Smart App Control to be switched back on without resetting
  Windows. Windows Security will keep saying the device is "less protected" — that is
  the normal consequence of turning it off, not an error.
- If the exe was downloaded with a browser, also open its **Properties → General →
  Unblock** before running.

## If you want to keep Smart App Control on

Use a build Windows already trusts:

- **Web app (nothing to install):** https://seas-ai-agent.pages.dev/
- **From source:** `npm install` then `npm start` in the repo — Electron is signed by
  GitHub/Microsoft tooling, so nothing is blocked.

## Fix it for every user (code signing)

The build workflow already signs automatically as soon as two repository secrets exist
(Settings → Secrets and variables → Actions):

| Secret | Value |
| --- | --- |
| `CSC_LINK` | base64 of your `.pfx`, or an https URL to it |
| `CSC_KEY_PASSWORD` | the `.pfx` password |

A self-signed certificate does **not** help — Smart App Control needs a certificate
from a public CA (OV/EV code signing) or a trusted signing service such as
Azure Trusted Signing. Free options exist for open-source projects (for example
SignPath Foundation). Once the secrets are set, the next tagged build ships a signed
`Seas AI.exe` and `Seas-AI-<version>-Setup.exe` that Smart App Control accepts, and the
"Signing status" step in the workflow confirms it.

## Verify a download

Every release is built by GitHub Actions from the tagged commit. Compare the installer
size and the workflow run listed on the release page; the run log prints the
Authenticode status of each `.exe`.
