# Migration runbook and commands

Commands below are PowerShell, run from the toolkit root unless stated otherwise. They are instructions for a future operator; assembling this toolkit does not execute a migration. Replace example aliases and IDs with the values in `config.local.json`.

## 1. Capture the actual starting state

```powershell
$cfg = Get-Content ./config.local.json -Raw | ConvertFrom-Json
$targetOrg = $cfg.targetOrg
$expectedOrgId = $cfg.expectedOrgId
$work = [IO.Path]::GetFullPath((Join-Path $PWD $cfg.workDir))
New-Item -ItemType Directory -Path $work -Force
node scripts/preflight.cjs
```

Read `work/preflight.json`. Resolve collection errors. Confirm the actual org ID, `IsSandbox`, installed package, data model, current runtime/Metadata API settings, permissions, `EnableParentCompile`, labels, saved-session count and missing base components. These are evidence, not permission to switch settings. Before re-running preflight, archive the prior snapshot under a dated folder in private working storage.

## 2. Retrieve and preserve the metadata baseline

Create a new project under the working directory. This generated Salesforce project is local evidence and is never part of the published toolkit.

```powershell
sf project generate --name backup-project --output-dir $work
Push-Location (Join-Path $work 'backup-project')
sf project retrieve start --target-org $targetOrg --api-version $cfg.apiVersion --metadata ApexClass --metadata LightningComponentBundle --metadata AuraDefinitionBundle --metadata FlexiPage --metadata ExperienceBundle --metadata OmniScript --metadata OmniIntegrationProcedure --metadata OmniDataTransform --metadata OmniUiCard --metadata CustomLabels --metadata 'Settings:OmniStudio' --metadata 'Settings:ExperienceBundle' --metadata 'Settings:Language' --wait 60 --json | Out-File ../backup-retrieve-result.json -Encoding utf8
Pop-Location
node scripts/snapshot-backup.cjs
```

Inspect the retrieve result for success, warnings and missing types before snapshotting. Some orgs use different available metadata/site types; adapt retrieval to the confirmed org, and include any additional application dependencies needed for compilation or recovery. A metadata retrieve is not a business-data backup. Export relevant migration data/definitions through the supported tool for the source data model and protect it separately. Do not overwrite the baseline with post-migration source.

The snapshot command refuses to replace an existing archive/inventory. Retain the archive and SHA-256 inventory outside the workstation as part of the private change evidence.

## 3. Assess with official and supplemental checks

```powershell
node scripts/read-org.cjs
node scripts/analyze-org.cjs
node scripts/assess-local.cjs
node scripts/assess-hosts.cjs
node scripts/run-official-assess.cjs --related
node scripts/verify-state.cjs --expect-unchanged
```

The core assessment calls the pinned assistant; related Apex/LWC/FlexiPage/site analysis runs directly on the retrieved backup. This avoids the assistant's related-site prerequisite path that may temporarily change ExperienceBundle settings even in Assess mode. Known metadata write methods are blocked in the wrapper. This is a version-specific guard, not a general Salesforce read-only security boundary.

Output: `official-core-result.json`, `official-full-result.json`, `official/assessment_reports/`, supplemental JSON/CSV inventories and `verification.json`. Inspect every failure, warning and manual-action item. Supplemental heuristics can flag candidates for review; they do not prove runtime compatibility. Pay particular attention when the official core report skips definitions because Metadata API is already enabled.

The equivalent direct CLI assessment is shown for reference; **choose the wrapper above for this workflow**:

```powershell
sf omnistudio migration assess --target-org $targetOrg --allversions --relatedobjects apex,lwc,flexipage,expsites
```

The direct command uses the installed CLI plugin version and may prompt for settings/project actions. It does not inherit the wrapper's metadata guards.

## 4. Build and validate the proposed related-component changes

```powershell
node scripts/prepare-validation.cjs
Push-Location (Join-Path $work 'validation-project')
sf project deploy start --target-org $targetOrg --manifest package.xml --dry-run --test-level NoTestRun --wait 60 --json | Out-File ../check-only-result.json -Encoding utf8
Pop-Location
```

The helper includes only ready, warning-free Apex and LWC proposals, and verifies that assessment diffs match the backup text. It refuses to overwrite a prior validation project. If assembly fails midway, preserve the error and partial folder for review; recreate a new validation workspace deliberately. It does not automatically apply page/site diffs.

The sandbox `NoTestRun` dry run is a dependency/compilation check. It establishes neither Apex test coverage nor business behavior. Missing `c` runtime mixins, chart components or unrelated application configuration/classes must be resolved before deploying the affected bundles. Do not silently remove a failing LWC from scope and call the overall migration complete.

Run existing baseline tests in the original sandbox before changed code is deployed, using the actual application test classes:

```powershell
sf apex run test --target-org $targetOrg --class-names YOUR_EXISTING_TEST_CLASS --result-format json --code-coverage --wait 60 --output-dir (Join-Path $work 'baseline-tests')
```

Test the converted `Callable` methods, invalid inputs, return structure and exceptions. Add application-specific tests in the private validation project. Validate a reviewed Apex-only or combined manifest with those tests:

```powershell
Push-Location (Join-Path $work 'validation-project')
sf project deploy start --target-org $targetOrg --manifest package.xml --dry-run --test-level RunSpecifiedTests --tests YOUR_ADAPTER_TEST_CLASS --tests YOUR_EXISTING_TEST_CLASS --wait 60 --json | Out-File ../check-only-apex-tests-result.json -Encoding utf8
Pop-Location
```

If deploying Apex separately, create and review a separate `apex-package.xml` containing only the intended Apex and tests; use that **same manifest** in both validation and deployment. Keep LWC/page work explicitly pending until deployed and tested.

## 5. Review readiness, complete prerequisites and run the assistant once

Complete [administrator preparation](ADMINISTRATOR_STEPS.md), compatibility checks and backups first. If Translation Workbench is still disabled, enable it manually in Setup or use the scoped helper:

```powershell
node scripts/fix-language-prerequisite.cjs --apply --confirm-org $expectedOrgId
```

Configure translators/languages in Setup afterwards. If prerequisite changes altered the assessed baseline, archive old evidence, refresh the relevant snapshots/assessments, and review again before proceeding.

Install any required standard-runtime customization content using the [authenticated registry and deployment walkthrough](RUNTIME_CONTENT_INSTALLATION.md). Support's guidance for this scenario is version `254.0.0` or a higher version confirmed compatible with the target. Review the full transitive dependency inventory, including message channels, DocGen and custom application components. A proposed import of `c/omniscriptBaseMixin` requires that component in the target before migration starts.

Create the private readiness record:

```powershell
Copy-Item ./templates/readiness-review.example.json (Join-Path $work 'readiness-review.json')
```

Have the responsible reviewer edit that file: set the actual `orgId`, `reviewedBy` and ISO `reviewedAt`; review coverage and warnings; document and resolve blockers; inventory runtime `lwcModules` and `messageChannels` by developer name. For message channel imports, include the `__c` suffix. Set `customizationBundleRequired` and the actual compatible `bundleVersion` when applicable. Mark dependency/coverage/warning review flags true and `decision` as `ready` only after that review. Empty inventory lists are valid only when no dependencies are needed. Do not treat filling out a template as evidence of readiness.

Bind that decision to the exact evidence reviewed:

```powershell
$reviewFile = Join-Path $work 'readiness-review.json'
$review = Get-Content $reviewFile -Raw | ConvertFrom-Json
foreach ($property in $review.evidenceSha256.PSObject.Properties) {
    $property.Value = (Get-FileHash (Join-Path $work $property.Name) -Algorithm SHA256).Hash.ToLowerInvariant()
}
$review | ConvertTo-Json -Depth 10 | Set-Content $reviewFile -Encoding utf8
```

The runner requires complete preflight/org collection, error-free local/org parsing, full related assessment, unchanged assessment-time settings/interaction configuration, and the reviewed evidence hashes. It verifies the backup's complete file set and hashes, plus the ZIP hash. It also checks target LWC modules/message channels, including imports inferred from proposed LWC diffs. Regenerated evidence invalidates the old review; review the new results before rebinding. Missing evidence, unresolved native failures/manual-intervention items, unknown dependencies or unexplained state changes must be investigated first. Resolve issues and reassess against a newly reviewed baseline when needed; do not alter assessment results to make the gate pass.

```powershell
node scripts/run-migration-once.cjs --apply --confirm-org $expectedOrgId
```

Use the printed `migration-project` path for the existing project prompt. Read the consents. Answer **n** to automatic deployment. Do not supply the baseline or validation project as the assistant's mutable working project. Retain interactive terminal output privately without secrets.

The wrapper creates `.migration-state/<org-id>.json` exclusively before preparing the working copy, then records whether the assistant was invoked. Failed, interrupted or declined attempts still retain the marker for investigation. Do not delete it to force another run. Check org-side evidence and seek supported recovery or a fresh sandbox. Another clone/workstation bypasses this local protection, so the administrator must also check migration history. A returned assistant command still requires report, deployment and business-outcome verification.

Direct CLI equivalent, for reference only (do not run this in addition to the wrapper):

```powershell
sf omnistudio migration migrate --target-org $targetOrg --allversions --relatedobjects apex,lwc,flexipage,expsites
```

Inspect `execution/migration_report/`, not just `migration-command-result.json`: the assistant's returned object can contain an empty results array while HTML records failures. It also generates deployment manifests; inspect them because LWC changes can be omitted when automatic LWC deployment was declined.

## 6. Recover individual failures and deploy reviewed components

For the specific label failure caused by unavailable localization tooling, follow [the label recovery procedure](TROUBLESHOOTING.md). Do not rerun the entire migration.

Deploy prerequisites through Salesforce's supported customization-bundle process. See [environment setup for custom OmniScript elements](https://help.salesforce.com/s/articleView?id=sf.os_standard_set_up_your_environment_for_customizing_omniscript_elements.htm&language=en_US&type=5). Preserve the actual installed version and deployment evidence. Then review the assistant working-copy changes against the assessment proposals and deploy the final approved source. If those changes differ, rebuild/revalidate the final selection before deployment.

For a reviewed validation project whose final source and manifest match the validated payload:

```powershell
Push-Location (Join-Path $work 'validation-project')
sf project deploy start --target-org $targetOrg --manifest package.xml --test-level RunSpecifiedTests --tests YOUR_ADAPTER_TEST_CLASS --tests YOUR_EXISTING_TEST_CLASS --wait 60 --json | Out-File ../deployment-result.json -Encoding utf8
Pop-Location
```

Record the deployment job ID, actual success, test results and coverage. To inspect an asynchronous job:

```powershell
sf project deploy report --target-org $targetOrg --job-id YOUR_DEPLOYMENT_JOB_ID --wait 60 --json
```

The earlier workflow also used quick deploy after a test-bearing validation. Current CLI help recommends `project deploy start` for sandboxes, so use the deployment command above for this rehearsal. The quick-deploy reference command is `sf project deploy quick --target-org YOUR_APPROVED_RELEASE_ORG --job-id YOUR_SUCCESSFUL_VALIDATION_JOB_ID --wait 60 --json`. Use it only in a supported release procedure after confirming org eligibility, validity window and the exact validated payload. Quick deploy uses the prior validation; do not report it as a new test run. A successful ordinary sandbox dry run is not automatically an eligible quick-deploy validation.

## 7. Verify, test and report

```powershell
node scripts/verify-state.cjs
```

After migration, a changed setting may be intentional; review it against the approved target state instead of using `--expect-unchanged`. This helper checks settings, interaction configuration and identity. Review labels, definition counts, changed Apex/LWC source, activation, hosting pages and deployment evidence separately. Complete [administrator/UAT tasks](ADMINISTRATOR_STEPS.md).

Write an evidence-based status and package the offline reports using [ASSESSMENT_REPORT_GENERATION.md](../ASSESSMENT_REPORT_GENERATION.md). Outstanding dependencies or untested journeys must remain explicit. Assessment success alone must never be presented as migration completion.
