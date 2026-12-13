# Backups and restoring a company's data

There are three layers. Each one covers a different kind of problem.

| Layer | What it keeps | Where | How long | Restore |
|---|---|---|---|---|
| **Restore points** | Each web/app company's whole data, every day before its first change, plus any saved by hand and one before every restore | Supabase table `k_backups` | Daily: 35 days. Others: 180 days | Owner: Settings → Your data → Restore points. You: /admin → Backups |
| **Nightly backup** | Every company's data (and, with `SUPABASE_DB_URL`, the full database: schema, photos, licences), encrypted | GitHub → Actions → Nightly backup → artifact | 90 days | `scripts/backup-restore.mjs` (one company) or `database.sql` (everything) |
| **Pen drive copies** | The records file, once a day (at start and on closing) | `backups\daily` on the drive and `%LOCALAPPDATA%\Karobar360\backups\daily` on the laptop | Last 7 days in each place | Settings → Your data → Daily copies. Updates also keep a copy before installing |

Photos and documents are stored once and never deleted, so restore points only hold their ids.

## One-time setup

1. **Supabase → SQL editor:** run `db/2026-12-13-backups.sql`. Restore points start with each company's next change.
2. **GitHub → Settings → Secrets and variables → Actions → New repository secret:**
   - `K360_SECRET`: copy it from Vercel → Settings → Environment Variables.
   - `BACKUP_PASSPHRASE`: make a long passphrase and keep it in your password manager. **Without it the nightly backups cannot be opened.**
   - Optional `SUPABASE_DB_URL`: Supabase → Connect → Session pooler connection string (with the database password). Adds the full database and its schema.
3. **GitHub → Actions → Nightly backup → Run workflow** once to check it works. After that it runs every night at 02:07 India time.

## Restoring one company from a nightly backup

```bash
# 1. Download the artifact for the day you want from GitHub Actions and unzip it, then:
openssl enc -d -aes-256-cbc -pbkdf2 -iter 300000 -in sankhyaos-backup-2026-12-20.tgz.enc -out backup.tgz -pass pass:'YOUR PASSPHRASE'
mkdir backup && tar -xzf backup.tgz -C backup
# 2. Find the company id in backup/2026-12-20/orgs.json, then preview and restore:
node scripts/backup-restore.mjs backup/2026-12-20 <company id>
K360_SECRET=… node scripts/backup-restore.mjs backup/2026-12-20 <company id> --yes
```

## Rebuilding the whole database

With `SUPABASE_DB_URL` set, each nightly backup also holds `schema.sql` and `database.sql`. Run `database.sql` with `psql` into a new Supabase project, then point `K360_SUPABASE_URL`, `K360_SUPABASE_KEY` and `K360_SECRET` on Vercel at it.

## Test a restore every month

Open /admin → Backups, pick a test company, restore yesterday's point, check it, then restore the "Before a restore" point to undo.
