# Administrator manual steps

Record owner, date, outcome and evidence in the change ticket for each applicable step. The scripts do not perform these Setup and business decisions automatically.

## Before assessment

- Confirm the source data model, package namespace/version, licenses, sandbox identity and current runtime/designer settings. This toolkit's mutation path expects Foundation plus standard objects and enabled OmniStudio Metadata API.
- Confirm API/metadata access, test/deployment rights, and the OmniStudio permission-set licenses and permission sets required for administrators, internal users and Experience Cloud users. Test guest access separately.
- Freeze the relevant source/configuration for the assessment window. Back up definitions, related metadata, settings and any affected data through the appropriate tools; verify that restoration is possible.
- Inventory retained versions and active definitions, generated bundles, custom LWC/Apex dependencies, page hosts, integrations, document-generation features and saved sessions. Decide what is in scope before the first Migrate-mode run.

## Before migration

- In Setup, open **Omni Interaction Configuration**. Create or review `EnableParentCompile` with value `true`.
- In **Translation Language Settings**, enable Translation Workbench; configure the required languages and translators. Check label capacity against existing labels plus the expected clones; arrange any limit increase before the run.
- Review supported features and the pre-migration manual task guidance. Resolve failures and required manual intervention. Review package-specific rollback settings deliberately; record before/after values rather than toggling them during assessment.
- Confirm a compatible runtime customization bundle is available for all converted LWC imports. Check mixins, chart components and transitive application dependencies. Do not replace missing components with empty stubs.
- Review direct generated-LWC embeddings in Lightning pages, Experience pages, Aura and custom LWCs. The assistant returning zero page changes does not establish compatibility. Plan supported wrappers, activation and page updates where required.
- For FlexCard custom elements, review the documented `action` attribute-key conflict and dependent references.
- Agree on an existing saved-session/resume-URL strategy, integration credentials and endpoints, guest permissions, document-generation compatibility, and the UAT acceptance criteria.

The configuration items in this section follow [Salesforce migration prerequisites](https://help.salesforce.com/s/articleView?id=xcloud.os_migrate_oma_prereq.htm&language=en_US&type=5). Consult [Pre-Migration Steps](https://help.salesforce.com/s/articleView?id=xcloud.os_pre_migration_steps_oma.htm&language=en_US&type=5) for the current manual task list.

## During the single migration attempt

1. Confirm the change window, exact sandbox ID, backup hashes and reviewed assessment.
2. An authorized operator reads and responds to Salesforce's consent prompts.
3. Select the prepared migration working copy when the assistant asks for an existing project. Use the path printed by the wrapper.
4. Confirm any target Apex namespace question according to the actual target org. For a normal unnamespaced custom application, keep the unnamespaced target; do not guess a package namespace.
5. Answer **n** to automatic deployment for this runbook. This preserves a separate review/validation/deployment stage; the assistant still changes runtime-related org configuration and migration data.
6. Save native reports and inspect individual failures. A returned command is not proof that every task succeeded. Preserve the local attempt marker even on failure.

## After migration and deployment

- Verify runtime, Metadata API, designer, interaction and ExperienceBundle settings against the agreed target state. If runtime was enabled before the run, do not describe it as newly enabled.
- Review converted Apex `Callable` dispatch and output/error behavior. Adapt the application's tests for every remote method; no project Apex tests are distributed here.
- Install/deploy prerequisite runtime components through the supported procedure, then validate/deploy the reviewed custom components. Resolve unrelated application dependencies before deploying affected bundles.
- Activate the intended OmniScript and FlexCard versions. Update/review host components and page references; publish affected Experience sites after validation and approval under the release process.
- Verify labels and localizations separately. Count the API result statuses: a localization response entry is not necessarily a translation created.
- Run internal, authenticated portal and guest journeys, navigation/validation/error paths, data access, IP/Data Mapper execution, saved-session resume, integrations, file uploads, document output, styling and accessibility checks.
- Obtain UAT/business sign-off, close outstanding actions, and publish only the intended status report. Keep original assessment and migration snapshots unchanged.

## Release and recovery

Rehearse the approved component deployment and tests in a separate testing sandbox. Prepare the production rollout using the applicable Salesforce migration phases and your change process; sandbox scripts are not a production deployment procedure.

Document a restoration plan covering metadata **and** data/settings. Redeploying the baseline ZIP alone does not undo cloned labels, record transformations or runtime changes. For another full Migrate-mode attempt use a fresh development sandbox as directed by the [Foundation migration guide](https://help.salesforce.com/s/articleView?id=xcloud.os_migrate_phase1_step3_migrate_foundation_std_dm_std_runtime.htm&language=en_US&type=5).
