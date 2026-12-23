# Contributing

Fork the repository and open a pull request against `main`. Keep changes focused and describe the problem, resulting behavior, compatibility assumptions and verification. The maintainer reviews changes before merging. CODEOWNERS supplies reviewer ownership; branch protection in GitHub must enforce the desired reviews and CI checks.

Use a supported Node version from [installation prerequisites](docs/INSTALLATION.md), then:

```powershell
npm ci --ignore-scripts
npm test
npm run check
npm audit --audit-level=moderate
npm run bundle
node scripts/check-bundle.cjs --manifest
```

Update `bundle-files.txt` when adding reusable files. Commit the regenerated `BUNDLE-MANIFEST.json`. Review the staged diff; only publish tooling and generalized documentation. Keep all application resources, org data, downloaded Salesforce content, keys and generated reports outside the public payload.

Tests use synthetic fixtures, mocked org connections and a mocked migration command. They do not establish compatibility with a live org or replace sandbox UAT. Add meaningful regression coverage for execution guards and data handling. CI runs offline tests on Windows and Linux with Node 22 and 24; it has no Salesforce credentials and performs no deployment.

The assistant uses internal interfaces pinned to `2.0.0-rc.71`. Changes to that version or dependency overrides need adapter and report regression checks. See [hardening and validation](docs/HARDENING.md). Do not use `npm audit fix --force` to change the assistant implicitly.

Contributions to this toolkit are distributed under its [MIT license](LICENSE). Third-party packages and Salesforce resources keep their own terms.
