# Component inventory and provenance

Only migration facilitation code and instructions authored for the workflow are distributed. Helpers are generalized adaptations of the earlier assessment/migration scripts; they are not copies of Salesforce application metadata.

| Component | Included behavior / adaptation |
| --- | --- |
| Preflight and standard-object collection | Org pinning, sandbox verification, runtime/settings/permission inventories, source-interface scan and paginated reads; identifiers replaced by local configuration |
| Supplemental local/org/host analysis | Definition inventory, customization and remote-action signals, Data Mapper references, custom LWC namespace usage and generated-component host detection; project-specific names removed |
| Official assessment adapter | Version-pinned Salesforce assistant invocation, known metadata-write blocking, direct related assessment against a local backup and native report generation |
| Baseline snapshot | Successful retrieval required; exact file-set and source/archive hash validation; refusal to overwrite a previous baseline |
| Validation assembly | Matching assessment/source text, separate changed-source project, Apex/LWC manifest and change hashes; no automatic page/site rewrite |
| Single-attempt runner | Hash-bound readiness/dependency review, per-org exclusive local marker distinguishing invocation from preparation, live sandbox/baseline checks, verified mutable working copy and interactive Salesforce consents |
| Language and label recovery | Scoped Translation Workbench update; reviewed selection of failed label Connect API requests, explicit write flags and saved/validated responses |
| State comparison | Read-only settings and interaction-configuration comparison, with an assessment-time unchanged check |
| Offline report packaging | Original report navigation, static native disclosures and interactive filters/CSV bridge; generic operator-written status, optional migration input and source embedding; no CDN resources distributed |
| Documentation and templates | Prerequisites, installation, exact command sequence, administrator tasks, validation/recovery, assessment Markdown, report status and email/Support templates |
| Local tests and packaging | Positive/negative execution guards, native adapter/parser/report checks, explicit archive allowlist and verifiable SHA-256 manifest; offline Windows/Linux Node 22/24 CI |

## Excluded

- All `force-app` content, application Apex/tests, custom or generated LWCs, Aura, Lightning pages, Experience sites, permissions, labels and static resources.
- Retrieved/validation/migration Salesforce projects, their `sfdx-project.json` files and org-specific deployment manifests.
- Existing project reports, assessment exports, backups, logs, deployment/test results, component inventories, org IDs/URLs/usernames and the original Support request.
- Salesforce CLI auth/cache, `.sf`, `.sfdx`, local configuration, environment variables, npm credentials and repository-access keys.
- `node_modules`, the Salesforce plugin source, runtime customization bundles, third-party CSS/fonts/assets and generated report companion resources.
- The old report scripts' project-specific findings/status text and bespoke application adapters/tests. Write application-specific tests in the owning project.

The old bespoke assessment report builder contained fixed business findings, so it is replaced here by a Markdown assessment template and evidence-writing procedure. The email packager generates the portable HTML from current official reports. PDF output is an optional manual print/export of the reviewed static report.

## Third-party dependencies

The package manifest installs Salesforce's assistant, Salesforce Core, XML/HTML parsers and ZIP tooling. Their code and licenses remain with those packages. Pinning the assistant reproduces the adapter interface, not an endorsement of that prerelease for every future org. Keep dependency updates deliberate and verify the adapters before changing versions. No distribution license for application or Salesforce resources is implied by this toolkit.
