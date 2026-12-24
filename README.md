# Pocket Split

New installs start with no income, limits or buckets. Add your first bucket on Home, or choose Gift or Subscription. Set your income in Settings. Existing device data is preserved.

New buckets default to no limit. Set a positive amount or percentage to pin a fixed payment. New buckets carry into future months.



## GitHub Pages

1. Extract the ZIP. Copy the contents of pocket-split, including .github and .gitignore, into your local repository root. Keep index.html at the root. Keep private previews and backups outside the repository.
2. In the GitHub repository, open Settings → Pages → Build and deployment and choose GitHub Actions as the source.
3. Push to main. The workflow runs tests and publishes only the app assets. For an existing push, use Actions → Test and publish Pocket Split → Run workflow.
4. Open the URL from the successful deployment in Safari. Choose Share → Add to Home Screen. Launch it once online before using it offline.

## Data and use

Use one tab at a time. Run node test.mjs before pushing. Monthly shortcuts follow the budget when income changes. Export a backup before changing browsers or resetting site data.

This release starts a separate empty budget even on previously used devices. To recover earlier records on the same device, use Settings → Backup & restore → Export previous version’s data. Restoring a backup replaces the current budget.
