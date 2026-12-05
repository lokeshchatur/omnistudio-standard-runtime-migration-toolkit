# GitHub repository handoff

The prepared folder is an independent repository payload. No remote URL is configured, and no commit or push is performed by preparing it. Use the repository URL supplied later. Do not initialize or publish the surrounding Salesforce workspace.

## Verify the payload

```powershell
npm ci
npm test
npm run check
npm run bundle
```

`bundle-files.txt` is the explicit publication allowlist. `npm run check` checks listed files, local Markdown targets, syntax, prohibited paths and known org-specific content patterns. `npm run bundle` writes a sibling ZIP and `BUNDLE-MANIFEST.json` with file sizes and SHA-256 hashes. Dependencies, private work and runtime artifacts are not added to that ZIP. The checker is a practical packaging check; review the staged diff as well.

## Empty destination repository

In a **separate extracted toolkit directory**, after receiving the URL:

```powershell
git init --initial-branch=main
git add --pathspec-from-file=bundle-files.txt
git add BUNDLE-MANIFEST.json
git diff --cached --stat
git diff --cached
git status --short
git commit -m "Add OmniStudio standard runtime migration toolkit"
git remote add origin YOUR_GITHUB_REPOSITORY_URL
git push --set-upstream origin main
```

These commands are future publication steps. Choose an appropriate repository visibility and organizational license before publishing. The toolkit does not set a license on your behalf.

## Existing destination repository

Clone the supplied repository into a new directory, copy only allowlisted toolkit files plus `BUNDLE-MANIFEST.json`, and use a new branch following that repository's contribution process. Preserve existing content and history. Do not force-push or overwrite an existing README/branch without reviewing how the toolkit should fit the repository.

Before committing, confirm that the staged diff contains only the toolkit. Generated assessment HTML can contain proprietary diffs and org details even with full-source embedding off; it belongs in approved private evidence storage, not this reusable repository.
