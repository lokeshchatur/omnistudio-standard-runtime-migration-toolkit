# Troubleshooting and recovery

## Missing standard-runtime LWC modules

Symptoms can include missing `c:omniscriptBaseMixin` or `c:omniscriptStepChartItems` during check-only deployment. Converted imports can be correct while their runtime base components are absent.

Confirm the installed Foundation version and compatible customization bundle through the [Salesforce setup procedure](https://help.salesforce.com/s/articleView?id=sf.os_standard_set_up_your_environment_for_customizing_omniscript_elements.htm&language=en_US&type=5). Install/deploy the supported runtime dependencies first, then revalidate the affected custom bundles and their transitive dependencies. The pinned assistant's bundle version is an implementation detail, not a compatibility guarantee. Keep downloaded Salesforce resources outside this repository.

An unrelated missing application dependency (configuration, Apex, other LWC, permissions) is a separate prerequisite. Resolve it from the owning application's source/release process. Do not include that application resource in the reusable toolkit or bypass it with a stub.

## Label migration failed because localization tooling was unavailable

This recovery was created for failures involving Translation Workbench / `ExternalStringLocalization` availability. First inspect the original native migration report and confirm that this is the actual failure.

1. Confirm the migration was attempted once in the intended sandbox. Preserve its native report and state marker.
2. Enable Translation Workbench in Setup, add required languages/translators and confirm label capacity. Alternatively run `fix-language-prerequisite.cjs --apply --confirm-org <org-id>`, then finish language/user configuration manually.
3. Confirm the scoped recovery is appropriate for the installed assistant/API. This helper uses the same two Connect API operations as the original workflow; it is not a general repair for arbitrary label errors.
4. Copy `templates/label-recovery-review.example.json` to `work/label-recovery-review.json`. Set the sandbox `orgId`, reviewer, and `failedSteps` to only the operations confirmed failed in the original report: `clone-custom-labels` and/or `clone-custom-label-localizations`. Reference a preserved failure evidence file using a path relative to `work/`, and record its lowercase SHA-256 as `failureEvidenceSha256` (`(Get-FileHash <file> -Algorithm SHA256).Hash.ToLowerInvariant()`). Then run:

```powershell
node scripts/retry-label-step.cjs --apply --confirm-org YOUR_18_CHARACTER_ORG_ID
```

It POSTs only the reviewed failed operations to `/services/data/v<api-version>/connect/omni-runtime/omniscript/`, with `namespace` from configuration. When both are selected, labels run before localizations. Results are saved after each operation. Unknown or unsuccessful statuses stop execution. It refuses to overwrite earlier retry evidence. If a request fails or partially succeeds, inspect saved and org-side outcomes before taking further action; do not delete evidence to blindly retry.

5. Verify created/skipped/failed label statuses and actual translations in the org. The localization result-entry count must not be called a count of translations created.
6. Add the later recovery to the current status panel with its saved evidence; leave the original migration report unchanged.

## Empty or skipped assessment results

With standard objects and Metadata API already enabled, the pinned assistant can skip core assessment work. Use the supplemental inventory and feature/dependency checks, investigate missing data collection, and record coverage limitations. Zero automatic Lightning/Experience page changes does not establish that direct generated-component embeddings are safe.

`read-org.cjs` records per-object failures rather than inventing empty data. `analyze-org.cjs` stops if critical arrays are missing. Saved-session inventory collects IDs only; it does not test existing saved JSON or resume behavior.

## Assessment diff no longer matches the backup

Stop and identify the exact baseline used for the assessment. Do not force a patch onto changed source. Preserve the old assessment, retrieve into a separate baseline if appropriate, and regenerate/review the assessment. The validation helper verifies the full original text before applying each diff; it never modifies the backup.

## Assistant returned, but migration is incomplete

Inspect the native HTML and CSV reports, post-migration action items, actual deployment results, installed runtime dependencies and UAT record. The returned JSON can have an empty result array; that is not proof of success. Automatic deployment being declined means converted files still need a separate deployment. A quick deploy relies on prior validation and does not rerun tests.

## Attempt marker already exists

The guard intentionally blocks the next run after any recorded attempt, including an interruption or declined consent. Keep `.migration-state/` with the private change evidence. Do not remove it to bypass the guard. Use supported individual recovery or a fresh development sandbox, as prescribed by the [Foundation migration procedure](https://help.salesforce.com/s/articleView?id=xcloud.os_migrate_phase1_step3_migrate_foundation_std_dm_std_runtime.htm&language=en_US&type=5).

Current markers distinguish preparation from native invocation. Label recovery accepts `assistantInvoked: true` and completed older markers whose phase starts `Assistant returned;` and has a valid finish timestamp. Preparation-only attempts and ambiguous older failure markers require investigation of the original report/org state; the recovery helper does not guess that migration ran.

## Readiness review or backup verification failed

Follow the readiness section of the [runbook](MIGRATION_RUNBOOK.md). Earlier assessment output may lack collection status, parse-error arrays or the interaction-configuration comparison; regenerate those through the hardened helpers and review the results. Preserve old evidence privately. Do not label an older report as complete by manually adding missing fields. Added/changed backup files require investigation and a new deliberate baseline, not overwriting its saved hashes.

## Offline reports do not behave as expected

Use the static attachment when scripts/downloads are blocked. The builder expects report filenames and DOM structure from the pinned assistant. New tool versions or renamed/customized companion assets require an adapter review. Test report selection, code comparisons and CSV export after any change. Never send the whole private work folder as a workaround.
