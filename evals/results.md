# Eval results

Run: 2026-12-10T20:38:33.716Z · model `claude-haiku-5-5` · 17 snapshots (17 with labels)

Cost: $0.0149 for 17 calls (92631 input / 11342 output tokens) · $0.00088 per site
Invalid AI output after retry: 0 · needed a retry: 0

Labels: 17 × DRAFT by Claude, not yet checked by Gabriel

> **Caution:** some labels are an AI draft that no human has reviewed yet. Accuracy below compares one AI against another and may overstate it. Review `evals/labels/*.json` and run again.


| Check | Source | Accuracy (decided vs labels) | Labelled | Unsure (labelled) | Unsure (all) |
|---|---|---|---|---|---|
| Tap-to-call in the first screen | rule | 100% | 17 | 0% | 0% |
| Booking, quote or contact action in the first screen | rule+ai | 100% | 17 | 6% | 6% |
| One clear primary call to action | ai | 83% | 17 | 29% | 29% |
| Location or service area stated | ai | 100% | 16 | 0% | 0% |
| Reviews, ratings or trust signals visible | rule+ai | 100% | 16 | 6% | 12% |
| Opening hours visible | rule+ai | 86% | 15 | 7% | 6% |
| Contact form has 4 fields or fewer | rule | — | 0 | — | 76% |
| LocalBusiness structured data | rule | — | 0 | — | 0% |

Accuracy counts only decided answers (pass/fail) against labels; unsure answers are reported separately and not scored either way.
