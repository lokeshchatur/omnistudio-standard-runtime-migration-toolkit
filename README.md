# Salesforce OmniStudio standard runtime migration toolkit

Reusable helpers and operating instructions created for assessing and facilitating a move from the OmniStudio managed package runtime to Salesforce's OmniStudio standard runtime.

This bundle contains tooling only: no Salesforce project metadata, Apex classes, LWC bundles, OmniStudio definitions, org exports, backups, generated reports, credentials, or third-party runtime resources. Its `package.json` and lockfile install the helper dependencies; they are not an application project. All org-specific working files belong in the ignored `work/` directory.

The implemented path is **OmniStudio Foundation (`omnistudio` namespace), standard data model, Metadata API already enabled, sandbox rehearsal**. Standard runtime may already be enabled: record that starting state instead of assuming the migration enabled it. Custom-data-model migrations and production cutover require their corresponding Salesforce procedures. The helpers deliberately reject production orgs.

## Start here

1. Follow [installation and prerequisites](docs/INSTALLATION.md).
2. Have the administrator complete [manual preparation](docs/ADMINISTRATOR_STEPS.md).
3. Follow the [migration runbook and command sequence](docs/MIGRATION_RUNBOOK.md).
4. Generate shareable reports using [ASSESSMENT_REPORT_GENERATION.md](ASSESSMENT_REPORT_GENERATION.md).
5. Use [troubleshooting and recovery](docs/TROUBLESHOOTING.md) for failed individual steps.
6. Read [hardening and validation limits](docs/HARDENING.md) and use [the contribution process](CONTRIBUTING.md) for improvements.

For private-registry authentication, local package installation, ordered sandbox deployment and verification, follow [Install Salesforce Support runtime content](docs/RUNTIME_CONTENT_INSTALLATION.md).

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
| `verify-state.cjs` | Compare before/after runtime, ExperienceBundle settings and interaction configuration | Reads |
| `run-migration-once.cjs` | Require reviewed evidence, verified backup and runtime dependencies; record a local per-org attempt marker and invoke Salesforce's assistant interactively | **Writes** |
| `fix-language-prerequisite.cjs` | Enable Translation Workbench if needed | **Writes** |
| `retry-label-step.cjs` | Recover only reviewed failed label Connect API operations after a confirmed migration invocation | **Writes** |
| `build-email-reports.cjs` | Combine existing reports into static and interactive offline HTML copies | Local files |

Run helpers from the toolkit root, for example `node scripts/preflight.cjs`. Configure `config.local.json` first. Mutation helpers require `--apply --confirm-org <18-character-org-id>` and verify the actual sandbox. Native assistant consent prompts still require an operator's response.

Migration also requires `work/readiness-review.json`, created from the supplied template after reviewing collection, assessment, backup and dependency evidence. Label recovery uses a separate reviewed failure record. Follow the [runbook](docs/MIGRATION_RUNBOOK.md) for these required gates. Collection and parsing errors return failure and must be resolved before proceeding.

The write guards and attempt marker are local safeguards, not org-wide locks or a complete transaction rollback mechanism. A new clone or another computer cannot know the org's migration history. Keep the attempt evidence with the change record.

## Compatibility and limits

The internal assistant adapters are pinned to `@salesforce/plugin-omnistudio-migration-tool@2.0.0-rc.71`, the version used to build these workflows. They call internal APIs and must be reviewed before changing that version. The [component inventory](COMPONENTS.md) explains adaptations and exclusions.

An assessment can skip core definitions on an org whose standard data model and Metadata API are already enabled. Supplemental scans address that visibility gap, but remain heuristics. A successful CLI exit, a readiness count, a check-only deployment, and a completed functional migration are separate facts.

Salesforce's Foundation migration guide specifies a single Migrate-mode run per development sandbox; repeating it can overwrite previously migrated components. Use a fresh development sandbox when another complete run is required. See the [Foundation migration procedure](https://help.salesforce.com/s/articleView?id=xcloud.os_migrate_phase1_step3_migrate_foundation_std_dm_std_runtime.htm&language=en_US&type=5).

## Salesforce Support guidance: Core Runtime migration

The following guidance was supplied by the maintainer from a Salesforce Support conversation. It describes the migration and LWC communication scenarios discussed with Support; confirm applicability to your org, installed packages and supported component versions. “Core Runtime” below refers to the Salesforce standard runtime.

### OmniScripts created with the managed package

Support advised that OmniScripts created in the managed package runtime are generally deployable into Core Runtime orgs, provided they are not tightly coupled to managed-package-only components or objects. The main areas requiring adjustment are:

- Embedded custom LWCs.
- `omnistudio__` namespace references.
- Managed-package DocGen components.
- Managed-package object references.
- Permission dependencies.

Direct dependencies on managed-package `omnistudio__` data-model objects can require additional migration work. After deployment, deactivate/reactivate the affected OmniScripts and validate Integration Procedures, Apex Remote Actions, DocGen execution flows and Experience Cloud runtime access. Support strongly recommended regression testing **all Integration Procedures and Remote Actions** after deployment.

### DocGen components

Support identified these references as managed-package components:

```text
omnistudio__clmOsDocxGenerateDocument
omnistudio__clmSelectableItems
```

In the Core Runtime production scenario described to Support, these components were unavailable and the references would not resolve. Reconfigure the affected OmniScript elements to use Core-native DocGen components where applicable. Validate every DocGen flow end to end after migration: namespace issues may appear only during runtime execution.

### Permission sets and Experience Cloud users

In the production scenario discussed, managed-package `omnistudio__` objects were absent. Custom permission sets granting access or field-level security (FLS) to those objects therefore could not be reused as-is. Support recommended:

- Assign the appropriate OmniStudio permission set licenses (PSLs).
- Use the standard OmniStudio User/Admin permission sets appropriate to the target org.
- Create supplemental custom permission sets for custom objects/components where required.
- Review additional runtime permissions for Experience Cloud users according to the portal architecture.

### Custom LWC communication after removing OmniScriptBaseMixin

Support explained that, in the reported configuration where removing `OmniscriptBaseMixin` was required, the previous runtime bridge allowing custom LWCs to control OmniScript execution was no longer active. Events such as `omninextstep` and `omniupdatedatabynode` were still being emitted, but the OmniScript runtime was no longer registering the corresponding DOM-event listeners.

Support attributed that behavior to the missing runtime bridge, rather than incorrect event names, payloads or dispatch implementation. This diagnosis is specific to the reported configuration; it is not an instruction to remove the mixin from every custom LWC.

#### Path A: Restore the runtime bridge to unblock the release

Support recommended deploying the OmniStudio customization components to supply the runtime assets, message channels and integration layer required for the existing OmniScript–LWC communication model:

1. Obtain the required NPM repository access. See [installation prerequisites](docs/INSTALLATION.md) and the [Support request template](templates/SUPPORT_REQUEST.md).
2. Install `@omnistudio/omniscript_customization@254.0.0`, or a higher version confirmed compatible with the target org.
3. Deploy the package folders in this order: **`/labels` → `/messageChannels` → `/lwc`**.
4. Re-test OmniScript behavior and custom LWC communication after deployment.

This is the short-term workaround proposed by Support. The pinned Migration Assistant in this toolkit references bundle version `250.0.0`; the supplied guidance recommends `254.0.0` or higher. Resolve that compatibility difference with Support before installation. The README guidance does not change the pinned assistant, download the bundle or deploy these resources automatically.

#### Path B: Refactor to a Core-native interaction model

For long-term Core alignment, Support recommended that the OmniScript control its own execution flow while custom LWCs handle UI and data input. The suggested refactoring directions were:

| Existing mechanism | Support's suggested Core-native direction |
| --- | --- |
| `omniNextStep()` | OmniScript Navigation Action element |
| `omniPrevStep()` | Built-in step navigation configuration |
| `omniUpdateDataJson()` | Set Values element or Data Mapper step |
| `omniApplyCallResp()` | Integration Procedure action within the OmniScript |
| `pubsub` | Lightning Message Service (LMS) or a supported OmniStudio messaging layer |

These are architectural refactoring directions, not automatic one-for-one API replacements. Preserve the original data, navigation and response behavior when redesigning each flow.

In this model, the LWC reads `@api omniJsonData`, captures user input and passes data back through the supported declarative interaction mechanism configured for the target runtime. The OmniScript owns navigation and execution. Support recommended **Path A to unblock the current release** and **Path B for long-term stability and Core alignment**.

### Recommended regression testing before go-live

- All custom LWCs and their data/state behavior.
- Event-driven OmniScript communication.
- OmniScript activation/deactivation and reactivation after deployment.
- All Integration Procedures.
- All Apex Remote Actions.
- Every DocGen generation flow, end to end.
- Experience Cloud runtime access and permissions.
- LMS/pubsub communication flows.

Record the results and remaining blockers in the assessment/migration status. Continue working with Support if refactoring or runtime testing exposes additional blockers.

## Local verification

```powershell
npm ci --ignore-scripts
npm test
npm run check
npm audit --audit-level=moderate
npm run bundle
node scripts/check-bundle.cjs --manifest
```

These checks and packaging commands make no Salesforce calls. The ZIP is built from an explicit file allowlist; `work/`, local configuration and migration state are excluded even when present.

CI runs the offline checks on Windows/Linux and Node 22/24. See [hardening and validation](docs/HARDENING.md) for dependency overrides, tested behavior and remaining live-org acceptance work.

## License and contributions

This toolkit's authored code and documentation are available under the [MIT license](LICENSE). Salesforce's customization content and other third-party packages retain their own licenses and access terms; they are not distributed here. This is a community toolkit and does not imply Salesforce endorsement.

Contribute through a pull request using [CONTRIBUTING.md](CONTRIBUTING.md). Handle sensitive reports using [SECURITY.md](SECURITY.md). Maintainers can follow [repository handoff and release checks](docs/REPOSITORY_HANDOFF.md).
