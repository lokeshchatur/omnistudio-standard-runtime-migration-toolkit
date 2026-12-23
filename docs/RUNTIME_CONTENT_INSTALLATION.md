# Install Salesforce Support runtime content

This walkthrough installs the Salesforce-provided OmniScript customization content into an explicitly selected sandbox. It covers private-registry authentication, local package installation, backup, review, deployment and verification. Run the PowerShell blocks in order in the **same PowerShell 7 session**. Windows users can open `pwsh`; on macOS/Linux, install PowerShell 7 before using these blocks. AI agents should follow the execution contract below and preserve the same variables between commands.

The package is `@omnistudio/omniscript_customization`. The example pins `254.0.0`. Confirm the exact compatible version with Salesforce Support for the target org before changing that value. The toolkit's Migration Assistant version and this customization package have independent version numbers.

Salesforce documents the private registry, Support access key, minimum recommended content version and ordered folder deployment. Its instructions are the reference for this procedure. [Salesforce customization setup](https://help.salesforce.com/s/articleView?id=xcloud.os_standard_set_up_your_environment_for_customizing_omniscript_elements.htm&language=en_US&type=5)

## Execution contract for users and AI agents

- Confirm authorization to install runtime content in the named sandbox. Obtain the expected org ID from the operator or an approved environment record, then compare it with the authenticated org before deployment.
- Obtain repository access through Salesforce Support. Users enter the key through a masked local prompt. Agents use an approved secret injection mechanism, or ask the operator to complete the masked prompt in their own terminal. Keep the key out of chat, command literals, screenshots, generated reports and source control.
- Run downloads with install scripts disabled. Keep downloaded Salesforce resources and org backups in the ignored private working directory.
- Review existing component differences and the package version before applying changes. Stop on an unexpected target, failed retrieval, missing folder, unreviewed customization conflict, or unsuccessful validation.
- Deploy one folder at a time in the documented order. Save each job ID before waiting. After a timeout or disconnection, inspect that job using `project deploy report` before considering another submission.
- Record deployment verification separately from business regression results. Report completed stages, outstanding failures, package version and evidence paths accurately.

These steps install customization content. Changing runtime/designer settings and executing Migration Assistant Migrate mode are separate operations covered by the migration runbook.

Use the toolkit prerequisites in [INSTALLATION.md](INSTALLATION.md), including a supported Node version (Node 22.12+ or Node 24+) and Salesforce CLI.

## 1. Set up a private working directory

Start at the toolkit repository root. Use an org alias and its full 18-character sandbox ID. Select an API version supported by the target org.

```powershell
$ErrorActionPreference = 'Stop'
$ToolkitRoot = (Get-Location).Path
$TargetOrg = 'YOUR_SANDBOX_ALIAS'
$ExpectedOrgId = 'REPLACE_WITH_18_CHARACTER_ORG_ID'
$ApiVersion = '68.0'
$ContentVersion = '254.0.0'
$Registry = 'https://repo.vlocity.com/repository/npm-public/'
$NpmCommand = if ($IsWindows) { 'npm.cmd' } else { 'npm' }
$SfCommand = if ($IsWindows) { 'sf.cmd' } else { 'sf' }

if ($TargetOrg -eq 'YOUR_SANDBOX_ALIAS' -or $ExpectedOrgId -notmatch '^00D[a-zA-Z0-9]{15}$') {
    throw 'Set the target alias and expected sandbox ID first.'
}
& node --version
& $NpmCommand --version
& $SfCommand --version
if ($LASTEXITCODE -ne 0) { throw 'Salesforce CLI is unavailable.' }

$RunRoot = Join-Path $ToolkitRoot ('work/runtime-content-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
if (Test-Path -LiteralPath $RunRoot) { throw 'Choose a fresh working directory.' }
New-Item -ItemType Directory -Path $RunRoot | Out-Null
$Evidence = Join-Path $RunRoot 'evidence'
$DownloadRoot = Join-Path $RunRoot 'download'
New-Item -ItemType Directory -Path $Evidence, $DownloadRoot | Out-Null
```

The repository ignores `work/`. Keep evidence and downloaded resources there or in your organization's private artifact storage. To authorize a sandbox when needed, run the following interactively and complete the browser login. Use the organization's sandbox login URL when required.

```powershell
& $SfCommand org login web --instance-url https://test.salesforce.com --alias $TargetOrg
if ($LASTEXITCODE -ne 0) { throw 'Sandbox login failed.' }
```

Define a command helper that saves JSON output and stops on CLI failure. CLI warnings may appear on stderr. Inspect saved JSON if a command fails or times out.

```powershell
function Invoke-SfJson {
    param([string[]]$Arguments, [string]$EvidenceName)
    $rawOutput = & $SfCommand @Arguments
    $commandExitCode = $LASTEXITCODE
    $jsonText = $rawOutput -join "`n"
    $jsonText | Set-Content -LiteralPath (Join-Path $Evidence $EvidenceName) -Encoding utf8NoBOM
    $response = $jsonText | ConvertFrom-Json
    if ($commandExitCode -ne 0 -or $response.status -ne 0) {
        throw "Salesforce command needs inspection. Evidence file $EvidenceName"
    }
    return $response.result
}

function Assert-TargetSandbox {
    param([string]$Checkpoint)
    $identity = Invoke-SfJson -Arguments @(
        'data', 'query', '--target-org', $TargetOrg,
        '--query', 'SELECT Id, Name, IsSandbox FROM Organization', '--json'
    ) -EvidenceName ("identity-$Checkpoint.json")
    if ($identity.records.Count -ne 1 -or
        $identity.records[0].Id -ne $ExpectedOrgId -or
        $identity.records[0].IsSandbox -ne $true) {
        throw 'Authenticated target does not match the expected sandbox.'
    }
}

Assert-TargetSandbox -Checkpoint 'initial'
```

Review OmniStudio licenses, permissions and current runtime settings using the administrator checklist. Record whether standard runtime was already enabled. If settings require changes, address them through the migration preparation process before continuing. [Administrator steps](ADMINISTRATOR_STEPS.md)

## 2. Authenticate to the private registry and install the package

The documented registry expects the Support-provided key in registry-scoped `_auth`. Use the key exactly as supplied. If Support provides a different registry or authentication format, use those specific instructions. The `.npmrc` below contains an environment-variable reference. npm resolves it in the child process. [npm configuration reference](https://docs.npmjs.com/cli/v11/configuring-npm/npmrc/)

```powershell
$NpmConfig = Join-Path $DownloadRoot 'runtime.npmrc'
@'
registry=https://repo.vlocity.com/repository/npm-public/
//repo.vlocity.com/repository/npm-public/:_auth="${OMA_AUTH_KEY}"
'@ | Set-Content -LiteralPath $NpmConfig -Encoding ascii

@{ name = 'private-runtime-content-download'; version = '1.0.0'; private = $true } |
    ConvertTo-Json | Set-Content -LiteralPath (Join-Path $DownloadRoot 'package.json') -Encoding utf8NoBOM

$PreviousNpmKey = [Environment]::GetEnvironmentVariable('OMA_AUTH_KEY', 'Process')
try {
    if ([string]::IsNullOrWhiteSpace($env:OMA_AUTH_KEY)) {
        $env:OMA_AUTH_KEY = Read-Host 'Salesforce Support NPM access key' -MaskInput
    }
    if ([string]::IsNullOrWhiteSpace($env:OMA_AUTH_KEY)) { throw 'A repository key is required.' }
    Push-Location $DownloadRoot
    try {
        & $NpmCommand install "@omnistudio/omniscript_customization@$ContentVersion" `
            --save-exact --ignore-scripts --no-audit --no-fund `
            --registry $Registry --userconfig $NpmConfig `
            --cache (Join-Path $RunRoot 'npm-cache')
        if ($LASTEXITCODE -ne 0) { throw 'Private package installation failed.' }
    } finally {
        Pop-Location
    }
} finally {
    if ($null -eq $PreviousNpmKey) {
        Remove-Item Env:OMA_AUTH_KEY -ErrorAction SilentlyContinue
    } else {
        $env:OMA_AUTH_KEY = $PreviousNpmKey
    }
    Remove-Variable PreviousNpmKey -ErrorAction SilentlyContinue
}
```

For agents, an injected `OMA_AUTH_KEY` avoids the interactive branch. A key created in another terminal is available only to processes launched from that terminal. Request operator help when the execution host cannot receive secret input. Avoid commands that print environment variables or npm authentication configuration.

The local download now contains `package.json`, `package-lock.json` and `node_modules`. Inspect the package identity and expected resources before copying them.

```powershell
$PackageRoot = Join-Path $DownloadRoot 'node_modules/@omnistudio/omniscript_customization'
$PackageInfo = Get-Content -LiteralPath (Join-Path $PackageRoot 'package.json') -Raw | ConvertFrom-Json
if ($PackageInfo.name -ne '@omnistudio/omniscript_customization' -or $PackageInfo.version -ne $ContentVersion) {
    throw 'Downloaded package identity or version differs from the reviewed selection.'
}
foreach ($requiredPath in @('labels', 'messageChannels', 'lwc', 'package.xml', 'LICENSE.txt')) {
    if (-not (Test-Path -LiteralPath (Join-Path $PackageRoot $requiredPath))) {
        throw "Expected package resource is missing. Check $requiredPath"
    }
}
Get-FileHash -LiteralPath (Join-Path $DownloadRoot 'package-lock.json') -Algorithm SHA256 |
    ConvertTo-Json | Set-Content -LiteralPath (Join-Path $Evidence 'download-lock-hash.json') -Encoding utf8NoBOM
```

Keep the package license and Support version guidance with the private release record. This download step installs files locally. The following stages apply them to Salesforce.

## 3. Back up the target and compare existing components

Create a dedicated backup project and retrieve the existing component types and OmniStudio settings. The retrieval provides evidence for overwritten resources and a settings baseline.

```powershell
Assert-TargetSandbox -Checkpoint 'before-backup'
$null = Invoke-SfJson -Arguments @(
    'project', 'generate', '--name', 'backup-project', '--output-dir', $RunRoot, '--json'
) -EvidenceName 'backup-project-create.json'
$BackupProject = Join-Path $RunRoot 'backup-project'
Push-Location $BackupProject
try {
    $backupResult = Invoke-SfJson -Arguments @(
        'project', 'retrieve', 'start', '--target-org', $TargetOrg, '--api-version', $ApiVersion,
        '--metadata', 'LightningComponentBundle', '--metadata', 'LightningMessageChannel',
        '--metadata', 'CustomLabels', '--metadata', 'Settings:OmniStudio', '--wait', '20', '--json'
    ) -EvidenceName 'backup-retrieve.json'
    if ($backupResult.status -ne 'Succeeded') { throw 'Backup retrieval is incomplete.' }
} finally { Pop-Location }

$BackupArchive = Join-Path $RunRoot 'before-runtime-content.zip'
Compress-Archive -Path (Join-Path $BackupProject '*') -DestinationPath $BackupArchive
Get-FileHash -LiteralPath $BackupArchive -Algorithm SHA256 |
    ConvertTo-Json | Set-Content -LiteralPath (Join-Path $Evidence 'backup-archive-hash.json') -Encoding utf8NoBOM
```

Review retrieval warnings and confirm that every existing resource the package will overwrite was backed up. If a resource cannot be retrieved, investigate it before overwriting it. Protect the archive in private storage.

Compare package LWC bundles and message channels only with their matching target resources. Compare labels by `fullName` and value. The backup may contain unrelated application resources. Account for XML element ordering, line endings and leading/trailing whitespace when reviewing raw diffs. Record new, changed and equivalent components, and resolve any application customization that would be overwritten.

## 4. Prepare a deployment project

Create a source-format project and copy the three resource folders. The `254.0.0` package ships its labels file as `CustomLabels.labels`; source format uses `CustomLabels.labels-meta.xml`. Copy the XML payload without editing label values.

```powershell
$null = Invoke-SfJson -Arguments @(
    'project', 'generate', '--name', 'runtime-project', '--output-dir', $RunRoot, '--json'
) -EvidenceName 'runtime-project-create.json'
$RuntimeProject = Join-Path $RunRoot 'runtime-project'
$RuntimeSource = Join-Path $RuntimeProject 'force-app/main/default'
New-Item -ItemType Directory -Path (Join-Path $RuntimeSource 'labels') -Force | Out-Null

$PackageLabels = Join-Path $PackageRoot 'labels/CustomLabels.labels'
if (-not (Test-Path -LiteralPath $PackageLabels)) {
    $PackageLabels = Join-Path $PackageRoot 'labels/CustomLabels.labels-meta.xml'
}
if (-not (Test-Path -LiteralPath $PackageLabels)) { throw 'Inspect the package labels layout.' }
Copy-Item -LiteralPath $PackageLabels -Destination (Join-Path $RuntimeSource 'labels/CustomLabels.labels-meta.xml')
foreach ($folder in @('messageChannels', 'lwc')) {
    Copy-Item -LiteralPath (Join-Path $PackageRoot $folder) -Destination (Join-Path $RuntimeSource $folder) -Recurse
}
'**/README.md' | Set-Content -LiteralPath (Join-Path $RuntimeProject '.forceignore') -Encoding ascii

$SourceInventory = Get-ChildItem -LiteralPath $RuntimeSource -File -Recurse |
    Where-Object { $_.Name -ne 'README.md' } |
    ForEach-Object {
        @{ file = [IO.Path]::GetRelativePath($RuntimeProject, $_.FullName)
           sha256 = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash }
    }
$SourceInventory | ConvertTo-Json -Depth 5 |
    Set-Content -LiteralPath (Join-Path $Evidence 'deployment-source-hashes.json') -Encoding utf8NoBOM
```

Review the copied metadata descriptors and the package manifest for unexpected dependencies. This walkthrough uses source-directory deployment to keep each stage scoped to one folder. Retain package-provided component API versions. Resolve source-format or dependency errors before applying a stage.

## 5. Validate and deploy in dependency order

Run **labels, messageChannels, lwc**, one stage at a time. For each stage, start an asynchronous check-only deployment, record its ID, wait for success, then start the applied deployment and record that ID. `NoTestRun` here is for this sandbox metadata installation. Business-flow regression testing follows separately.

```powershell
function Assert-DeploymentSource {
    $currentFiles = @(Get-ChildItem -LiteralPath $RuntimeSource -File -Recurse |
        Where-Object { $_.Name -ne 'README.md' } |
        ForEach-Object { [IO.Path]::GetRelativePath($RuntimeProject, $_.FullName) })
    if (Compare-Object -ReferenceObject @($SourceInventory.file) -DifferenceObject $currentFiles) {
        throw 'Deployment file set changed. Review and validate the final source.'
    }
    foreach ($entry in $SourceInventory) {
        if ((Get-FileHash -LiteralPath (Join-Path $RuntimeProject $entry.file) -Algorithm SHA256).Hash -ne $entry.sha256) {
            throw 'Deployment source changed. Review and validate the final source.'
        }
    }
}

Push-Location $RuntimeProject
try {
    foreach ($stage in @('labels', 'messageChannels', 'lwc')) {
        Assert-TargetSandbox -Checkpoint $stage
        Assert-DeploymentSource
        $sourceDirectory = "force-app/main/default/$stage"
        $commonArguments = @(
            'project', 'deploy', 'start', '--source-dir', $sourceDirectory,
            '--target-org', $TargetOrg, '--api-version', $ApiVersion,
            '--test-level', 'NoTestRun', '--async', '--json'
        )
        $validation = Invoke-SfJson -Arguments ($commonArguments + @('--dry-run')) `
            -EvidenceName "$stage-validation-start.json"
        if (-not $validation.id) { throw "Record the validation job ID for $stage before continuing." }
        $validationResult = Invoke-SfJson -Arguments @(
            'project', 'deploy', 'report', '--target-org', $TargetOrg,
            '--job-id', $validation.id, '--wait', '20', '--json'
        ) -EvidenceName "$stage-validation-result.json"
        if ($validationResult.status -ne 'Succeeded' -or
            $validationResult.success -ne $true -or $validationResult.checkOnly -ne $true) {
            throw "Validation needs inspection for $stage."
        }

        Assert-TargetSandbox -Checkpoint "$stage-before-apply"
        Assert-DeploymentSource

        $deployment = Invoke-SfJson -Arguments $commonArguments -EvidenceName "$stage-deployment-start.json"
        if (-not $deployment.id) { throw "Record the deployment job ID for $stage before continuing." }
        $deploymentResult = Invoke-SfJson -Arguments @(
            'project', 'deploy', 'report', '--target-org', $TargetOrg,
            '--job-id', $deployment.id, '--wait', '20', '--json'
        ) -EvidenceName "$stage-deployment-result.json"
        if ($deploymentResult.status -ne 'Succeeded' -or
            $deploymentResult.success -ne $true -or $deploymentResult.checkOnly -ne $false) {
            throw "Applied deployment needs inspection for $stage."
        }
    }
} finally { Pop-Location }
```

### Recover an interrupted wait

Open the corresponding `*-start.json` evidence file and read its `result.id`. Poll that same job. A timeout can occur while the server continues processing.

```powershell
$RecordedJobId = 'REPLACE_WITH_RECORDED_JOB_ID'
$jobResult = Invoke-SfJson -Arguments @(
    'project', 'deploy', 'report', '--target-org', $TargetOrg,
    '--job-id', $RecordedJobId, '--wait', '20', '--json'
) -EvidenceName 'recovered-job-result.json'
$jobResult | Select-Object id, status, success, checkOnly
```

Resume at the first unfinished stage after confirming the previous applied stages succeeded. Re-enter the loop only for the remaining stage names. If the start response itself was lost, investigate Deployment Status in the pinned sandbox to identify the submitted job before retrying. After a failed stage, preserve the component errors and resolve them before starting another deployment. Use the prior backup and reviewed rollback scope if restoration is needed.

## 6. Retrieve and verify the installed content

Create a fresh verification project. Use the package manifest to retrieve the installed metadata and compare only the package's expected resource names.

```powershell
$null = Invoke-SfJson -Arguments @(
    'project', 'generate', '--name', 'verification-project', '--output-dir', $RunRoot, '--json'
) -EvidenceName 'verification-project-create.json'
$VerificationProject = Join-Path $RunRoot 'verification-project'
Copy-Item -LiteralPath (Join-Path $PackageRoot 'package.xml') -Destination (Join-Path $VerificationProject 'package.xml')
Push-Location $VerificationProject
try {
    $retrieved = Invoke-SfJson -Arguments @(
        'project', 'retrieve', 'start', '--target-org', $TargetOrg,
        '--api-version', $ApiVersion, '--manifest', 'package.xml', '--wait', '20', '--json'
    ) -EvidenceName 'verification-retrieve.json'
    if ($retrieved.status -ne 'Succeeded') { throw 'Post-deployment retrieval is incomplete.' }
    $retrievedSettings = Invoke-SfJson -Arguments @(
        'project', 'retrieve', 'start', '--target-org', $TargetOrg,
        '--api-version', $ApiVersion, '--metadata', 'Settings:OmniStudio', '--wait', '20', '--json'
    ) -EvidenceName 'verification-settings-retrieve.json'
    if ($retrievedSettings.status -ne 'Succeeded') { throw 'Settings retrieval is incomplete.' }
} finally { Pop-Location }
Assert-TargetSandbox -Checkpoint 'final'
```

Compare the retrieved content with the deployment source and inventory. Confirm all expected labels, message channels and LWC bundles exist. Verify label values and message-channel fields. Review any source differences explicitly. If retrieval changes the capitalization of a label import, confirm it resolves to an existing target label before accepting that difference. Record both the raw differences and the accepted explanation. Compare retrieved OmniStudio settings against the backup baseline.

Record the package version, org ID, source/backup hashes, job IDs, component totals, verification outcome and remaining actions in private release evidence. Package counts vary by version; derive totals from the selected package instead of hard-coding counts from a previous installation.

Complete the regression checklist for OmniScript navigation, custom LWC input/output, LMS/pubsub communication, Integration Procedures, Apex Remote Actions, DocGen, Save for Later, authenticated Experience users and guest users where applicable. Capture business-owner acceptance for the journeys in scope. [Administrator regression checklist](ADMINISTRATOR_STEPS.md)

## Troubleshooting and restoration

| Symptom | Action |
| --- | --- |
| NPM returns 401/403 | Check key validity, scoped `_auth`, registry URL and approved repository access with Support. Keep authentication output private. |
| Package/version cannot be found | Confirm the exact package/version and registry with Support. Record the supported selection before changing it. |
| PowerShell blocks npm.ps1 | Use `npm.cmd` on Windows as shown above. |
| Missing label or message channel during LWC compilation | Check the preceding deployment job results and verify the dependency name in the target. |
| Package labels have a different layout | Inspect the selected package's manifest and supplied instructions before copying resources. |
| A deployment wait times out | Resume `project deploy report` using the recorded job ID. |
| Existing runtime resources differ materially | Review application customizations and compatibility with the owning team before overwriting them. |

For restoration, build a reviewed manifest containing only the resources this installation changed. Restore their prior definitions from the backup, applying labels, message channels and LWCs in dependency order. The backup also contains unrelated components; scope the restoration to the affected names. Newly created resources require a separate reviewed deletion decision if removal is necessary. Retain the original failed-job evidence and re-run the affected regression checks after restoration.

The reusable repository should contain this guide and tooling. Keep downloaded Salesforce package resources, actual keys, org-specific configuration, backups and deployment results in private working storage.
