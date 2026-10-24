# P6.5 Standard Historical Dataset Report

Generated: 2026-10-24T15:53:02.234Z
Version: standard-dataset-v0.1.0

## Dataset Summary

| Metric | Value |
|--------|-------|
| Total records | 847 |
| Model training eligible | 0 |
| Model feature eligible | 163 |
| Trend analysis eligible | 183 |
| Descriptive eligible | 257 |
| Excluded | 244 |

## Records by Statistical Unit

| Unit | Count |
|------|-------|
| School-level | 20 |
| Department-level | 0 |
| Program-level | 827 |
| Unknown | 0 |

## Records by Qualification

| Qualification | Count |
|---------------|-------|
| Model training | 0 |
| Model feature | 163 |
| Trend | 183 |
| Rule reconstruction | 0 |
| Descriptive | 257 |
| Excluded | 244 |

## Excluded Reasons

| field issues: quota=null; no confirmed cross-year mapping; SHA verification not available | 244 |

## Recommendations

- 0 records qualify for model training: historical data lacks official-tier verified records with complete quota/admitted fields
- 163 records qualify as model features but lack label completeness for supervised training
- 183 records qualify for historical trend analysis (department-level with confirmed mappings)
- 244 records are excluded from all research uses; review exclusion reasons
- School-level records must not be aggregated with department-level records for trend analysis
- Model training requires official-tier sources with evidence_verified status; currently 0 records qualify

## Policy

- 0 records qualify for model training due to lack of official-tier verified sources.
- University-tier records can serve as model features but not labels.
- Third-party sources never auto-promote to official.
- No production schema changes or data writes.
