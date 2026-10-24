# P6.4 Dry-Run Import Report

Generated: 2026-10-24T15:28:29.207Z
Version: dryrun-import-v0.1.0

## Summary

| Metric | Value |
|--------|-------|
| Total candidates | 827 |
| Eligible | 0 |
| Excluded | 827 |

## By Disposition

| eligible | 0 |
| excluded_test_data | 0 |
| excluded_not_official | 827 |
| excluded_not_verified | 0 |
| excluded_mapping_uncertain | 0 |
| excluded_duplicate | 0 |
| excluded_conflict | 0 |

## By Year

| 111 | Eligible: 0 | Excluded: 273 |
| 112 | Eligible: 0 | Excluded: 177 |
| 113 | Eligible: 0 | Excluded: 187 |
| 114 | Eligible: 0 | Excluded: 190 |

## By Tier

| university | Eligible: 0 | Excluded: 827 |

## Recommendations

- 827 candidates excluded; review exclusion reasons before any import consideration
- No historical year is import-eligible to formal tables without evidence_verified sources and confirmed mappings
- Third-party sources never auto-promote to official tier

## Policy

- No production database writes (dry-run only).
- Third-party sources never auto-promote to official.
- Evidence-verified sources and confirmed mappings required for import.
