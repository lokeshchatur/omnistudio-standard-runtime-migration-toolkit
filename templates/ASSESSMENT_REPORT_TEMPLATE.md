# OmniStudio standard runtime migration readiness assessment

Status snapshot: `<date, time, timezone>`

Assessment owner: `<owner>`

Environment: `<approved display name; redact identifiers for external recipients>`

## Decision

`<Ready / ready after remediation / blocked / incomplete / validated. Explain the decision and limits of available evidence.>`

## Scope and baseline

| Item | Recorded value | Evidence |
| --- | --- | --- |
| Data model, package namespace/version | `<value>` | `<file or manual verification>` |
| Starting runtime and Metadata API settings | `<value; include already enabled state>` | `<preflight>` |
| Designer and interaction configuration | `<value>` | `<evidence>` |
| Retained versions and active definitions | `<scope>` | `<inventory>` |
| Related Apex/LWC/page/site scope | `<scope>` | `<official and supplemental reports>` |
| Saved sessions, labels, integrations, documents | `<scope>` | `<evidence>` |
| Exclusions or unavailable evidence | `<scope and consequence>` | `<evidence>` |

## Inventory and readiness

| Component category | Total / active | Assistant result | Supplemental review | Required action |
| --- | --- | --- | --- | --- |
| OmniScripts / Integration Procedures | `<counts>` | `<result or skipped>` | `<finding>` | `<action>` |
| FlexCards / Data Mappers | `<counts>` | `<result or skipped>` | `<finding>` | `<action>` |
| Apex / custom LWCs | `<counts>` | `<result>` | `<dependencies>` | `<action>` |
| Lightning / Experience / custom hosts | `<counts>` | `<result>` | `<direct generated embeddings>` | `<action>` |
| Labels / saved sessions | `<counts>` | `<result or unavailable>` | `<capacity / resume review>` | `<action>` |

## Findings and administrator work

| Priority | Finding | Evidence | Remediation / manual action | Owner | Exit criterion |
| --- | --- | --- | --- | --- | --- |
| `<priority>` | `<finding>` | `<file/record>` | `<specific step>` | `<owner>` | `<verifiable condition>` |

## Execution and verification status

| Stage | Outcome | Evidence / job ID | Remaining work |
| --- | --- | --- | --- |
| Assessment and backup | `<outcome>` | `<files / hashes>` | `<work>` |
| Migration Assistant attempt | `<not run / attempted / returned with findings>` | `<marker and native report>` | `<work>` |
| Prerequisite / label recovery | `<actual statuses>` | `<results>` | `<work>` |
| Apex deployment and tests | `<actual outcome / coverage>` | `<validation / deployment / test jobs>` | `<work>` |
| Custom LWC / page / site deployment | `<actual outcome>` | `<jobs>` | `<work>` |
| Functional / UAT verification | `<actual outcome>` | `<test record>` | `<work>` |

Commands and sequencing: `<reference the migration runbook and any approved environment-specific changes>`.

Recovery plan: `<metadata/data/settings restoration and fresh-sandbox decision; owner>`.

## Sharing and next actions

`<List the next owner/actions and decision date. Identify the static/interactive attachment filenames and snapshot time. State that reports are saved snapshots. Include no credentials.>`
