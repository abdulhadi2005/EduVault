# EduVault Audit Report

## Critical issues

- Admin resource rejection trusted `subject` from the request body. Impact: an admin could act outside assigned subject scope if a request was tampered with. Fix: use `assigned_subject` from the verified admin token.
- Uploads relied mostly on extension checks. Impact: executable or spoofed content could be stored and served. Fix: validate extension, MIME type, size, safe filename, and resolved file path.
- Environment variables were not validated and weak/missing secrets could start the app. Impact: JWT/admin secrets may be absent or unsafe. Fix: startup env validation and `.env.example`.

## High priority issues

- JWT parsing was duplicated in several routes. Impact: inconsistent auth behavior and harder security review. Fix: central auth middleware with role checks.
- Login had no brute-force protection. Impact: password guessing risk. Fix: auth rate limit plus failed-attempt lockout.
- Schema did not match route behavior. Impact: deployment failures and hidden data integrity bugs. Fix: updated schema and migration.
- No centralized error handling or structured logging. Impact: noisy errors and weak auditability. Fix: error middleware and Winston logs.

## Medium priority issues

- Resource listing lacked pagination and rating aggregation caused extra client/API work. Impact: slower list views at scale. Fix: optional pagination metadata and joined rating summary.
- Search used unbounded LIKE scans. Impact: slower responses as resource count grows. Fix: added subject/title/topic indexes and lightweight result ranking. Proposed future upgrade: MySQL FULLTEXT index/querying for title, description, and topic after approval.
- Direct static upload serving lacked hardening headers. Impact: MIME sniffing and path safety concerns. Fix: safe static config with nosniff.

## Low priority issues

- Frontend hard-codes the production API URL. Impact: local/staging deployments require manual page edits. Recommended fix: introduce a small static runtime config file.
- No existing automated tests. Impact: regressions are harder to catch. Fix: added API smoke/validation tests and Jest setup.
- No CI or deployment documentation. Impact: manual deployments are inconsistent. Fix: docs, Docker, and GitHub Actions workflow.
