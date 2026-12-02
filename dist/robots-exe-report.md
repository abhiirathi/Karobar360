# SankhyaOS pen drive EXE: robot test report

2026-12-01 18:14 UTC · C:/Users/USER/AppData/Local/Temp/claude/bc94938e67fa0a2e/c01dd04e-6aaf-4e07-8623-898c25bdff6a/scratchpad/exe121

**27 of 27 robots passed · 106 of 106 checks passed**

## Start

- ✅ **SankhyaOS.exe opens its window (server packages present)** (2 checks)

## Setup

- ✅ **Setup screen: Distribution ticked, password asked** (4 checks)
- ✅ **Depot set up with no internet: no sample data, no Tally, trial 14 days** (10 checks)
  - Note: Modules on: trading, depot
  - Note: With no internet the window tried: https://karobar360-ecru.vercel.app/api/install/register

## Password

- ✅ **Asked on every start; wrong one refused** (3 checks)
- ✅ **Forgotten password: the admin password opens it, owner sets a new one** (7 checks)
- ✅ **Change password in Settings** (4 checks)

## Records

- ✅ **Records kept after closing; invoice numbering on a new depot** (2 checks)
- ✅ **Masters and ledgers: Excel import, receipt, Export to Excel** (2 checks)

## Licence

- ✅ **Trial over: lock screen with both numbers, data kept** (4 checks)
- ✅ **Trial once per serial: data wiped and set up again stays locked** (2 checks)
  - Note: Trial start kept outside the data folder in: C:\.karobar360\t-27899663feeda3f5, C:\Users\USER\AppData\Local\Karobar360\t-27899663feeda3f5
- ✅ **Trial once per serial: backup restored into a fresh setup stays locked** (1 checks)
- ✅ **Clock set back 5 days** (1 checks)
- ✅ **Forged licence file refused** (2 checks)

## Accidents

- ✅ **Program killed (pen drive pulled) right after saving** (2 checks)
  - Note: 4 hard kills right after a save: 0 unreadable, 0 lost that last save.

## Screens

- ✅ **Menu and links fit a pen drive: Dashboard, no website links, no Pricing/Team/Tally** (7 checks)
- ✅ **Manufacturing unit: no QR labels; Settings: Package, pinned Save** (5 checks)

## Requests

- ✅ **Contact us and service requests with no internet: WhatsApp and call the provider** (5 checks)

## Packages

- ✅ **A Silver code on a 3-firm drive is refused before it is sent** (3 checks)
- ✅ **Over the package: view only until firms are chosen; a chosen firm works** (7 checks)

## Storage

- ✅ **Records saved in a file on the drive; a drive from the old version moves over** (7 checks)
- ✅ **25 MB of records with photos: saves, opens again, and still takes changes** (4 checks)
  - Note: records file: 23.9 MB
- ✅ **A save cut short (half-written file) opens from the last good copy** (2 checks)

## Updates

- ✅ **Update from a file: data backed up, new version installed, records and licence unchanged** (9 checks)
- ✅ **An update not signed by SankhyaOS is refused** (2 checks)
- ✅ **A damaged update file is refused** (2 checks)
- ✅ **A new version that does not open: the drive goes back to the one before by itself** (4 checks)
- ✅ **Online: the drive sees a new version on the website and updates with one click** (3 checks)
