# OmniStudio standard runtime migration toolkit

Reusable helpers and operating instructions created for assessing and facilitating a move from the OmniStudio managed package runtime to Salesforce's OmniStudio standard runtime.

This bundle contains tooling only: no Salesforce project metadata, Apex classes, LWC bundles, OmniStudio definitions, org exports, backups, generated reports, credentials, or third-party runtime resources. Its `package.json` and lockfile install the helper dependencies; they are not an application project. All org-specific working files belong in the ignored `work/` directory.

The implemented path is **OmniStudio Foundation (`omnistudio` namespace), standard data model, Metadata API already enabled, sandbox rehearsal**. Standard runtime may already be enabled: record that starting state instead of assuming the migration enabled it. Custom-data-model migrations and production cutover require their corresponding Salesforce procedures. The helpers deliberately reject production orgs.

## Start here

1. Follow [installation and prerequisites](docs/INSTALLATION.md).
2. Have the administrator complete [manual preparation](docs/ADMINISTRATOR_STEPS.md).
3. Follow the [migration runbook and command sequence](docs/MIGRATION_RUNBOOK.md).
4. Generate shareable reports using [ASSESSMENT_REPORT_GENERATION.md](ASSESSMENT_REPORT_GENERATION.md).
5. Use [troubleshooting and recovery](docs/TROUBLESHOOTING.md) for failed individual steps.
6. Use [repository handoff](docs/REPOSITORY_HANDOFF.md) when the GitHub URL is available.

Review the proposed Apex, LWC and host changes using [technical remediation guidance](docs/TECHNICAL_REMEDIATION.md).

## What the helpers do

| Helper | Purpose | Salesforce effect |
| --- | --- | --- |
| `preflight.cjs` | Pin sandbox identity; capture settings, inventories, permissions and runtime dependencies | Reads |
| `read-org.cjs` | Collect standard-object definition inventory and ID-only saved-session inventory | Reads |
| `analyze-org.cjs`, `assess-local.cjs`, `assess-hosts.cjs` | Supplemental feature, dependency and direct generated-component embedding review | Local files |
| `snapshot-backup.cjs` | ZIP and SHA-256 inventory of retrieved baseline | Local files |
| `run-official-assess.cjs --related` | Official assessment with metadata-write guards; related assessment against retrieved source | Reads; guards known metadata write methods |
| `prepare-validation.cjs` | Apply assessment diffs in a separate project after matching the original text | Local files |
| `verify-state.cjs` | Compare before/after runtime and ExperienceBundle settings | Reads |
| `run-migration-once.cjs` | Record a local per-org attempt marker and invoke Salesforce's assistant interactively | **Writes** |
| `fix-language-prerequisite.cjs` | Enable Translation Workbench if needed | **Writes** |
| `retry-label-step.cjs` | Recover the two label Connect API operations after a recorded migration attempt | **Writes** |
| `build-email-reports.cjs` | Combine existing reports into static and interactive offline HTML copies | Local files |

Run helpers from the toolkit root, for example `node scripts/preflight.cjs`. Configure `config.local.json` first. Mutation helpers require `--apply --confirm-org <18-character-org-id>` and verify the actual sandbox. Native assistant consent prompts still require an operator's response.

The write guards and attempt marker are local safeguards, not org-wide locks or a complete transaction rollback mechanism. A new clone or another computer cannot know the org's migration history. Keep the attempt evidence with the change record.

## Compatibility and limits

The internal assistant adapters are pinned to `@salesforce/plugin-omnistudio-migration-tool@2.0.0-rc.71`, the version used to build these workflows. They call internal APIs and must be reviewed before changing that version. The [component inventory](COMPONENTS.md) explains adaptations and exclusions.

An assessment can skip core definitions on an org whose standard data model and Metadata API are already enabled. Supplemental scans address that visibility gap, but remain heuristics. A successful CLI exit, a readiness count, a check-only deployment, and a completed functional migration are separate facts.

Salesforce's Foundation migration guide specifies a single Migrate-mode run per development sandbox; repeating it can overwrite previously migrated components. Use a fresh development sandbox when another complete run is required. See the [Foundation migration procedure](https://help.salesforce.com/s/articleView?id=xcloud.os_migrate_phase1_step3_migrate_foundation_std_dm_std_runtime.htm&language=en_US&type=5).

## Local verification

```powershell
npm ci
npm test
npm run check
npm run bundle
```

These checks and packaging commands make no Salesforce calls. The ZIP is built from an explicit file allowlist; `work/`, local configuration and migration state are excluded even when present.
