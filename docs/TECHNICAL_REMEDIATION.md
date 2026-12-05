# Reviewing the generated component changes

The assistant supplies the proposed source transformations; this repository distributes the helpers that review/assemble them, not the application's converted classes or bundles. Use the official diffs plus the application's tests to validate each change.

## Apex remote actions

Identify classes that implement managed `VlocityOpenInterface` / `VlocityOpenInterface2` or directly call managed runtime classes. Review the proposed move to `System.Callable`:

- The runtime calls `call(String action, Map<String,Object> args)`. Inspect the `input`, `output` and `options` maps, method dispatch and returned value expected by the caller.
- Preserve each supported remote method's behavior, output keys, validation, exceptions and security checks. A new interface alone does not establish compatibility.
- Check any `invokeMethod` entry point used by other application code before removing/changing it. Review managed interfaces/classes that have no direct standard replacement.
- Run baseline tests, then test each converted action, invalid action/input, successful output and error behavior. Use mocks for callouts and explicitly test relevant access paths.

No application Apex or adapter test class is supplied here. Add tests in the owning private Salesforce project and include their real names in the validation commands.

## Custom and generated LWCs

Review the assistant's changed imports, runtime namespace metadata and base-component usage. Managed imports such as `omnistudio/omniscriptBaseMixin` can become local `c/` dependencies; those local components must actually be installed/deployed. Chart, Save for Later, state-management and other customization dependencies need equivalent checks.

Validate changed templates, navigation, validation messages, custom styles, event handling, JSON propagation and component state. Keep application-specific dependencies, including configuration and external document/file integrations, in their owning source repository.

Generated OmniScript/FlexCard LWCs represent source definitions and activation state. Do not treat a global namespace search/replace across generated bundles as a complete migration. Review the source definition, regenerate/activate through the supported process and test its hosts.

## Hosts, Integration Procedures and Data Mappers

`assess-hosts.cjs` detects direct references to generated bundles in retrieved Lightning pages, Experience JSON and custom LWC tags. This is supplemental coverage; inspect Aura, Flow, dynamic names and URLs separately where applicable. Review supported standard wrappers, activation/version selection and Experience-site publication even when the official report proposes zero page changes.

Use `org-review-signals.csv`, `local-review-signals.csv` and the dependency inventories to examine remote actions, embedded scripts, formulas, preprocessing, supported features and unresolved Data Mapper names. A string-based unresolved reference is a review signal, not definitive proof of a missing component: confirm naming/version rules in the actual org.

Package-namespace updates in IP calls, templates or integration references require contextual review. Verify the expected target API/record names and behavior; avoid a repository-wide blind substitution.

## Final acceptance

Review the exact deployment manifest against the final source and recorded scope. Compilation checks, Apex tests and end-to-end journeys answer different questions. Record each outcome separately, retain unresolved custom LWC/page/site work, and complete the [administrator/UAT checks](ADMINISTRATOR_STEPS.md) before declaring the transition complete.
