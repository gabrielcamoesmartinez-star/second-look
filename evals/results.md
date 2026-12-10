# Eval results

Run: 2026-12-10T20:09:55.491Z · model `claude-haiku-5-5` · 17 snapshots (17 with labels)

Cost: $0.0158 for 17 calls (92728 input / 13144 output tokens) · $0.00093 per site
Invalid AI output after retry: 0 · needed a retry: 0

Labels: 17 × DRAFT by Claude, not yet checked by Gabriel

> **Caution:** some labels are an AI draft that no human has reviewed yet. Accuracy below compares one AI against another and may overstate it. Review `evals/labels/*.json` and run again.


| Check | Source | Accuracy (decided vs labels) | Labelled | Unsure (labelled) | Unsure (all) |
|---|---|---|---|---|---|
| Tap-to-call in the first screen | rule | 100% | 16 | 0% | 0% |
| Booking, quote or contact action in the first screen | rule+ai | 100% | 16 | 6% | 6% |
| One clear primary call to action | ai | 91% | 16 | 31% | 29% |
| Location or service area stated | ai | 94% | 16 | 0% | 0% |
| Reviews, ratings or trust signals visible | rule+ai | 100% | 15 | 13% | 18% |
| Opening hours visible | rule+ai | 92% | 15 | 13% | 12% |
| Contact form has 4 fields or fewer | rule | — | 0 | — | 65% |
| LocalBusiness structured data | rule | — | 0 | — | 0% |

Accuracy counts only decided answers (pass/fail) against labels; unsure answers are reported separately and not scored either way.
