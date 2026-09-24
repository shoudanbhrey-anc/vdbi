# vdbi

Baseline project layout for managing, validating, and refactoring archived repository content.

## Purpose

This repository started with a single promotional Markdown document at the root. The current milestone establishes a clean, auditable structure so that legacy content is preserved verbatim while new source code, configuration, scripts, documentation, and tests can evolve safely.

The migrated document is kept strictly as historical source material. Its promotional links and claims are **not** endorsed, resolved, or published as active site content.

## Directory layout

| Path | Responsibility |
| --- | --- |
| `config/manifest.json` | Machine-readable manifest of directories and archived legacy sources with SHA-256 digests |
| `src/` | Core manifest loading, path safety, and integrity verification logic |
| `scripts/` | Executable maintenance and verification entry points |
| `docs/legacy/` | Byte-identical archive of the original root Markdown document |
| `docs/` | Project documentation and legacy archive |
| `tests/` | Node.js built-in test runner suites |
| `README.md` | Project purpose, layout, and command reference |
| `CHANGELOG.md` | Versioned change history |

## Commands

Run from the repository root with Node.js 22 or newer.

```bash
# Verify archived legacy sources against config/manifest.json
node scripts/verify-legacy.ts

# Run all unit tests
node --test tests/*.test.ts

# [Upcoming] Lint and format checks
# [Upcoming] Build / packaging pipeline
```

Command placeholders above will be replaced with concrete tooling in later milestones.

## Integrity model

Each entry in `config/manifest.json` records the original root path, current archived path, byte length, and SHA-256 digest. `node scripts/verify-legacy.ts` fails with a non-zero exit code when a file is missing, truncated, or modified, or when the manifest itself is malformed or contains unsafe paths.
