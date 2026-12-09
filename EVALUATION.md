# Evaluation plan

ClarityScan prioritizes precision over finding volume. A possible issue is useful only when a reviewer can reproduce it from the cited source passages.

## Release benchmark

Build a reviewed set of at least 15 page pairs or page states:

- five genuine inconsistencies or material omissions;
- five harmless wording or translation differences;
- three explicitly stale current-year references;
- two broken or unreachable links.

Every case must record its source URLs, capture date, expected outcome and reviewer rationale. Cases derived from live pages should preserve only the minimum quotation needed for reproducibility.

## Metrics

- **Finding precision:** confirmed findings divided by all findings raised.
- **False positives:** findings dismissed by reviewers.
- **Citation validity:** findings whose quotations are exact substrings of both stored snapshots.
- **Scan completion:** processed sources divided by registered sources.
- **Scan duration:** completion time minus start time.
- **AI workload:** changed comparison pairs sent to the model per scan.

Recall is intentionally secondary during the prototype stage because an incomplete quiet monitor is safer than a noisy system that erodes reviewer trust.

## Promotion rule

Do not widen AI comparison to another topic until its reviewed benchmark reaches at least 90% precision with 100% citation validity. Fine-tuning should be considered only after review decisions provide enough representative labelled examples to outperform prompt and retrieval improvements.
