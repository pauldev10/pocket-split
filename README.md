# Pocket Split

A mobile budgeting app with offline storage and a 2027 planning template. The repository includes editable budget defaults and payment labels. Transactions stay in IndexedDB in the browser on the device you use. There is no account or cloud sync.

## GitHub Pages

1. Extract the ZIP. Copy the contents of pocket-split, including .github and .gitignore, into your local repository root. Keep index.html at the root. Keep private previews and backups outside the repository.
2. In the GitHub repository, open Settings → Pages → Build and deployment and choose GitHub Actions as the source.
3. Push to main. The workflow runs tests and publishes only the app assets. For an existing push, use Actions → Test and publish Pocket Split → Run workflow.
4. Open the URL from the successful deployment in Safari. Choose Share → Add to Home Screen. Launch it once online before using it offline.

## Data and use

The opening month is January 2027 until then, and the current month thereafter. Check the month on Home before recording payments. Entries for a month other than the current month are undated until edited. Later years use the 2027 template.

The three fixed shortcuts track their budget if income or rent changes. For a settled payment that must stay fixed, enter the actual amount manually instead. A shortcut and a manual payment cannot be combined in one bucket that month.

Use Settings → Backup & restore → Export backup regularly. An optional private JSON backup can restore previous history on the installed app. Restore replaces existing data, so export first. CSV is for reporting only. Clearing site data, changing devices or changing browsers may lose access to records. Use one tab at a time.

## Development

Use Node 22 or later for node test.mjs. Run python -m http.server 8000 and open http://localhost:8000. No build step. Change the cache version in sw.js for new releases and close all app tabs to activate an update.
