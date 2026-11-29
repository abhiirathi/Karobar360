# Karobar360 pen drive edition

A Windows app that runs the offline edition (`/stone/offline`) from a pen drive. It works without internet. The business data is saved in a `data` folder next to `Karobar360.exe`, which means it stays on the drive.

## Making the EXE

On GitHub, open **Actions**, choose **Pen drive EXE**, then **Run workflow**. When the run finishes, download **Karobar360-pen-drive** from its Artifacts. It contains:

- `Karobar360-<version>-x64.zip`: unzip this onto the pen drive. It starts quickly and is the recommended way.
- `Karobar360-<version>-portable.exe`: a single file. It unpacks itself every time it opens, so it starts more slowly.

To build on a Windows machine yourself: `npm ci && (cd desktop && npm ci) && node desktop/pack.mjs && (cd desktop && npx electron-builder --win)`.

## Preparing each pen drive

1. Unzip the build onto the drive. The drive should then hold `Karobar360.exe`, `resources/` and the other files.
2. Put an activation-code card in the box. Codes are made in `/admin` → *Activation codes* and can be downloaded for printing.
3. On first run, the customer fills in their company, email and mobile, and the 14-day trial starts.
   - If the laptop is online, the drive registers with its serial and appears in the `/admin` master sheet.
   - If it is offline, the trial runs on the drive and the drive registers the next time it is online.
4. After the trial, the customer enters the code from the card, or one you send on WhatsApp after payment, and the app opens for a year.
   - A drive that never goes online can be activated with a licence file instead: in `/admin`, open the install and choose *Make licence file*.

## How the code is protected

- **Obfuscation:** every page, API route and browser bundle is run through javascript-obfuscator (`desktop/pack.mjs`). The output has no readable names, the strings are encoded, and no source maps are shipped. The build stops if anything that looks like a secret ends up in it.
- **No server secrets:** the desktop build carries no database keys or signing key. It only talks to the public licence API.
- **Signed licence:**
  - Each licence is signed by the server with an Ed25519 key that never leaves the server, and it names the pen drive's hardware serial.
  - Copying the folder to another drive or laptop does not copy the licence.
  - Editing the files does not extend it, because the signature would no longer match.
  - Setting the clock back locks the app until it goes online.

No installed software can be made completely uncopyable. These layers make copying the drive useless and reading the code impractical.
