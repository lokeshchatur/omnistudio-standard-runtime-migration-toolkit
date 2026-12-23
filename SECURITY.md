# Security

Never post Salesforce access tokens, Support NPM keys, `.npmrc`, org exports, private source or generated reports in issues or pull requests. If a credential is exposed, revoke or rotate it through its issuing service; removing the visible text does not revoke it.

Report suspected toolkit vulnerabilities through the repository's private vulnerability reporting option when available, or contact the maintainer privately. Share a sanitized reproduction and affected commit. Salesforce product vulnerabilities and repository-access problems should also go through Salesforce's supported channels.

Only the latest `main` is maintained. Dependency compatibility and sandbox behavior must be reviewed before use. Run `npm audit` when installing; a dated clean audit does not guarantee future safety. The toolkit's local write gates are operational safeguards, not an org-wide authorization or rollback boundary. See [hardening and validation](docs/HARDENING.md) for their scope.
