# SIET Department Management System

Repository target: https://github.com/Gnanesh488/CSE-SIET

This is the requirements and architecture design documentation baseline only. No application, database, authentication service or deployment is included.

- [Software Requirements Specification](docs/SRS.md)
- [Requirements register (CSV)](docs/requirements-register.csv)
- [Role-permission matrix](docs/design/role-permissions.md) and [machine-readable matrix](docs/design/role-permissions.csv)
- [System architecture](docs/design/system-architecture.md)
- [Logical database design and ER diagrams](docs/design/database/database-design.md)
- [API specification](docs/design/api/api-specification.md) and [OpenAPI contract](docs/design/api/openapi.json)
- [UI/UX architecture](docs/design/ui/ui-architecture.md) and [page inventory](docs/design/ui/page-inventory.csv)
- [Testing and QA design](docs/design/testing/test-strategy.md) and [requirement test trace](docs/design/testing/requirements-test-trace.csv)
- [Technical design finalization](docs/design/technical/readiness-review.md): [physical database](docs/design/technical/physical-database-specification.md), [API supplement](docs/design/technical/api-contract-refinement.md), [development plan](docs/design/technical/development-plan.md)
- [Changelog](CHANGELOG.md)

The register contains traceability entries, not a deduplicated count of unique features. Priority labels reflect internal milestones; dependent dashboard and automation capabilities belong to the milestone of their underlying module as well.

Next: separate explicit authorization to begin synthetic-only P1 development. The technical design readiness review documents remaining feature-specific implementations and institutional dependencies; do not deploy or activate official computations before validation. Official VTU/SIET regulations, report templates, operational constraints and authorization remain pending. Use only synthetic records during development.

GitHub write access has been verified; public repository visibility is explicitly approved. Never commit production records, credentials, secrets, backups, private keys, or real user data. Do not overwrite any existing repository files without inspecting them.
