# Hardening and validation

## Safeguards

- Collection errors persist in evidence and return a failing exit code. Failed reads are not reported as zero definitions. Missing `IsWebCompEnabled` is marked unknown for review.
- Local assessment includes `omniIntegrationProcedures`, supports snapshots without an LWC directory, and reports malformed property JSON. Org assessment also fails on malformed property JSON.
- Snapshotting requires successful retrieval evidence and nonempty metadata. Migration checks the complete baseline file set, per-file hashes and archive hash; added files, changed files and symlinks are rejected. Credentials and CLI caches are excluded.
- Migration requires a reviewed readiness record bound to the current evidence, complete collection, no parse errors or unresolved assessment failures, and no unexplained assessment-time setting changes. Runtime modules and message channels are checked in the target, including imports inferred from proposed LWC diffs. The operator must inventory transitive and declarative dependencies too.
- Only verified baseline files are copied into the assistant workspace. An exclusive per-org attempt marker distinguishes preparation from invocation and remains after interruption or failure. Native assistant connections are pinned to the expected org. A returned command is not recorded as migration success.
- Label recovery requires reviewed, hashed failure evidence and a confirmed assistant invocation. Only selected failed operations are sent. Unknown response statuses stop execution with the response saved. Completed legacy markers are supported; ambiguous legacy failures require investigation.

These records document an operator's review. They do not authenticate a reviewer, implement org-wide locking, prove full assessment coverage, or establish functional correctness. Another clone cannot know the org's migration history. Preserve private evidence with the change record and follow the one-time migration procedure and UAT requirements.

## Dependencies

The Salesforce assistant remains pinned to `2.0.0-rc.71`. XML parsing uses `@xmldom/xmldom@0.9.12`. Explicit npm overrides select `parse5@8.1.1`, `@oclif/core`'s `minimatch@11.0.22`, and `@types/shelljs`'s `glob@15.0.10` to address advisories without changing the assistant's internal interfaces. The older `minimatch` used by the assistant's legacy `shelljs`/`node-dir` dependencies is not replaced across major versions.

`parse5` 8 is ESM; synchronous loading through the pinned `jsdom` requires Node 22.12+ or Node 24+. Run a current supported patch release of your selected Node line. Overrides are toolkit compatibility choices and are not a Salesforce endorsement. Re-run parser, native adapter and report regression checks before changing them.

The registry audit on 2026-12-23 reported zero vulnerabilities after these selections. Run `npm audit --audit-level=moderate` again for your installation; advisory data changes. The fixed parser issue is documented in [GHSA-wp8c-jm64-5g84](https://github.com/advisories/GHSA-wp8c-jm64-5g84).

## Validation limits

The offline suite exercises positive and negative execution gates, immutable backups, failed collection, dependency lookup, selective recovery, source diffs, and static/interactive email reports. Native related-source adapters are checked with synthetic source. Migration and Connect API writes in tests use mocks with networking blocked. CI repeats these checks on Windows/Linux and Node 22/24, validates the publication manifest and audits dependencies.

No live migration or runtime-content deployment is part of these checks. Administrator verification, regression testing of every Integration Procedure and Remote Action, DocGen, custom LWC communication, Experience Cloud access and business-owner acceptance remain required before go-live.
