# Repository handoff and release checks

The public toolkit lives at [lokeshchatur/salesforce-omnistudio-standard-runtime-migration-toolkit](https://github.com/lokeshchatur/salesforce-omnistudio-standard-runtime-migration-toolkit). Use a dedicated clone. Never initialize or publish the surrounding Salesforce application workspace.

## Verify the payload

```powershell
npm ci --ignore-scripts
npm test
npm run check
npm audit --audit-level=moderate
npm run bundle
node scripts/check-bundle.cjs --manifest
```

`bundle-files.txt` is the publication allowlist. The checker validates listed paths, local Markdown targets, syntax and known org-specific patterns. `npm run bundle` writes a sibling ZIP and `BUNDLE-MANIFEST.json` with file sizes and SHA-256 hashes. `--manifest` verifies the saved manifest against the current files. Dependencies, private work and Salesforce runtime artifacts are excluded. Review the staged diff as well; the checker does not detect every possible secret or proprietary detail.

## Publish through a pull request

From a clean dedicated clone:

```powershell
git switch main
git pull --ff-only
git switch -c docs/describe-your-change
# Edit only the reusable tooling/documentation, then run the verification above.
git add --pathspec-from-file=bundle-files.txt
git add BUNDLE-MANIFEST.json
git diff --cached --check
git diff --cached --stat
git diff --cached
git status --short
git commit -m "Describe the toolkit change"
git push --set-upstream origin HEAD
```

Open a pull request against `main`, inspect the changed-file list and CI results, and follow the repository's required reviews. Do not force-push to `main` or disable protection to publish. See [CONTRIBUTING.md](../CONTRIBUTING.md).

## Maintainer settings

In GitHub repository Settings, keep `main` protected by a ruleset or branch-protection rule that requires pull requests. Configure the intended approving reviews, code-owner review, resolved conversations and the four `Offline / ...` CI checks after their first successful run. Restrict bypass permission according to your maintenance process. CODEOWNERS identifies the maintainer; it does not enforce these settings by itself. A sole maintainer cannot approve their own PR, so choose an additional trusted reviewer if mandatory approval would otherwise block releases.

Keep repository access least-privileged: public contributors can fork and propose PRs without write access. Enable private vulnerability reporting and available secret/dependency alerts as appropriate. Avoid making workflows that need org credentials part of public contribution checks.

## License and release evidence

The repository contains the maintainer's [MIT license](../LICENSE), and the package manifest and publication allowlist include it. It applies to authored toolkit material; Salesforce and other third-party resources retain their own terms. Do not package downloaded runtime bundles or entitlement keys.

Before community promotion, retain the reviewed commit/PR, passing CI, dependency-audit date and documented scope limitations. A GitHub release may attach the allowlisted ZIP generated from that exact reviewed commit. Generated assessment HTML, inventories and deployment reports can contain proprietary diffs and org details; keep them in approved private evidence storage.
