# Installation and prerequisites

## Workstation

Use a current supported patch of Node.js 22 (minimum 22.12.0), or Node 24 or newer, npm 10 or newer, Git, PowerShell 7 for the documented commands, and Salesforce CLI. Node 22.12+ is required for the patched ESM parser used by the pinned HTML consumer. CI checks current Node 22/24 on Windows and Linux. The bundled assistant README lists `sf >= 2.14.0`; use a supported current CLI in your environment and record its actual version. You need network access to npm, Salesforce login and API endpoints. A browser is needed for login, Setup, UAT and report inspection.

Install Node.js from [nodejs.org](https://nodejs.org/en/download), Git from [git-scm.com](https://git-scm.com/downloads), and Salesforce CLI using the [official installation guide](https://developer.salesforce.com/docs/atlas.en-us.sfdx_setup.meta/sfdx_setup/sfdx_setup_install_cli.htm).

```powershell
node --version
npm --version
git --version
npm install --global @salesforce/cli
sf --version
```

The toolkit does not require Python, Yarn, a browser driver, the Salesforce application's npm dependencies, or a copy of the original project.

## Install the toolkit dependencies

Extract the bundle into a separate directory, then:

```powershell
Set-Location C:\migration\omnistudio-standard-runtime-toolkit
npm ci --ignore-scripts
npm test
npm run check
Copy-Item config.example.json config.local.json
```

Edit `config.local.json`. Set the sandbox alias, its full 18-character org ID, API version supported by that org, and working directory. The supplied baseline uses API `68.0`; use it only if available in the target org. `namespace` must remain `omnistudio` for these adapters. The CLI project and manifest examples below also use `68.0`; change those consistently if necessary.

`npm ci` installs the assistant locally. The wrapper scripts load that local version directly. Installing the CLI plugin is optional for wrappers, but needed for the direct `sf omnistudio` commands shown for reference:

```powershell
sf plugins install @salesforce/plugin-omnistudio-migration-tool@2.0.0-rc.71
sf plugins
sf omnistudio migration assess --help
sf omnistudio migration migrate --help
```

Do not silently upgrade the local assistant: related-assessment/report generation uses its internal modules. A separately installed CLI plugin can have a different version; inspect `sf plugins` before using the direct commands.

Install from the committed lockfile. It includes explicit parser and transitive dependency overrides while preserving the assistant version; see [hardening and validation](HARDENING.md). Run `npm audit --audit-level=moderate` and review new findings rather than using a forced assistant upgrade.

## Authenticate and confirm the sandbox

```powershell
sf org login web --instance-url https://test.salesforce.com --alias MigrationSandbox
sf data query --target-org MigrationSandbox --query "SELECT Id, Name, IsSandbox FROM Organization" --json
sf org list --json
```

Use your sandbox My Domain URL for login when required by your organization. Enter the actual ID returned by the query in the local configuration. Do not use `sf org display --verbose` in report attachments; it can expose authentication details. The scripts use existing Salesforce CLI authentication and do not require passwords or tokens in configuration.

## Install the Salesforce runtime-content package

Follow [Install Salesforce Support runtime content](RUNTIME_CONTENT_INSTALLATION.md) for the complete user and AI-agent walkthrough. It includes registry-scoped authentication, masked or injected key input, pinned npm installation, sandbox identity checks, backup, ordered deployment with recorded job IDs, verification and recovery. Run that procedure in a private working directory. The toolkit dependency installation above and the runtime-content installation have separate purposes.

## Org and administrator prerequisites

Have an administrator confirm licenses, permission-set licenses, access to standard OmniStudio objects, metadata/API permissions, deployment rights, Apex testing rights, and the intended designer/runtime settings. Plan separate development and testing sandboxes and a production release process. The full manual list is in [ADMINISTRATOR_STEPS.md](ADMINISTRATOR_STEPS.md).

Custom base-component imports such as `c/omniscriptBaseMixin` require compatible runtime customization components in the org. The pinned assistant deployer references `@omnistudio/omniscript_customization@250.0.0`; Support's guidance for this workflow is `254.0.0` or a higher confirmed-compatible version. Resolve compatibility with Support rather than inferring it from the assistant's hard-coded version. Open a Salesforce Support case to obtain the required NPM registry access key; the public GitHub repository does not provide that key or access entitlement. Follow the complete walkthrough linked above. Do not redistribute the downloaded bundle in this repository.

Some Salesforce guidance and release notes differ about whether Support-provided deployment access is needed. The pinned implementation still accepts `OMA_AUTH_KEY`; determine requirements for the specific tool/bundle in use. See [the Foundation procedure](https://help.salesforce.com/s/articleView?id=xcloud.os_migrate_phase1_step3_migrate_foundation_std_dm_std_runtime.htm&language=en_US&type=5) and [the release-note correction](https://help.salesforce.com/s/articleView?id=release-notes.rn_change_log.htm&language=en_US&release=260&type=5). Use [the Support request template](../templates/SUPPORT_REQUEST.md) when access or version compatibility remains unresolved.

When a key is required, inject it only into the current process from an approved secret manager. In PowerShell 7 a hidden prompt can be used:

```powershell
$env:OMA_AUTH_KEY = Read-Host 'Repository access key' -MaskInput
# Complete only the approved dependency installation/deployment procedure.
Remove-Item Env:OMA_AUTH_KEY
```

Never put the key into a command literal, Git, `.npmrc` in the repository, report evidence, transcripts, or an email. The manual-deployment path in this toolkit does not automatically download or deploy the customization bundle.
