# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Planned
- Extend core business logic with boundary validation and structured error handling.
- Expand unit test coverage for new modules and failure paths.
- Replace command placeholders with concrete tooling commands.

## [0.1.0] - 2026-10-23

### Added
- `docs/legacy/2026原创导读：【億彩网】下载-亚马逊图鉴.md`: migrated the original root Markdown verbatim (SHA-256 `23844e23e6e3335178e1aa2699c52061f5137ccabf10afcceb67041516b4a4cb`, 19851 bytes) without changing its content.
- `config/manifest.json`: versioned content manifest defining directory boundaries and legacy source metadata with integrity digests.
- `src/manifest.ts`: manifest loading/validation, relative-path confinement, and SHA-256 integrity verification with typed `ManifestError` codes.
- `scripts/verify-legacy.ts`: CLI entry point for verifying archived source integrity.
- `tests/manifest.test.ts`: unit tests for manifest schema, path safety, error reporting, and integrity checks.
- `README.md` and `CHANGELOG.md`: project purpose, layout, command placeholders, and versioned changelog format.

[Unreleased]: https://example.invalid/vdbi/compare/v0.1.0...HEAD
[0.1.0]: https://example.invalid/vdbi/releases/tag/v0.1.0
