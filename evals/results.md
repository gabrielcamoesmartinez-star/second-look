# Eval results

Run: 2026-12-10T20:45:53.891Z · model `claude-haiku-5-5` · 17 snapshots (17 with labels)

Cost: $0.0158 for 17 calls (92631 input / 13020 output tokens) · $0.00093 per site
Invalid AI output after retry: 0 · needed a retry: 0

Labels: 17 × DRAFT by Claude, not yet checked by Gabriel

> **Caution:** some labels are an AI draft that no human has reviewed yet. Accuracy below compares one AI against another and may overstate it. Review `evals/labels/*.json` and run again.


| Check | Source | Accuracy (decided vs labels) | Labelled | Unsure (labelled) | Unsure (all) |
|---|---|---|---|---|---|
| Tap-to-call in the first screen | rule | 100% | 17 | 0% | 0% |
| Booking, quote or contact action in the first screen | rule+ai | 100% | 17 | 6% | 6% |
| One clear primary call to action | ai | 93% | 17 | 18% | 18% |
| Location or service area stated | ai | 100% | 16 | 0% | 0% |
| Reviews, ratings or trust signals visible | rule+ai | 100% | 16 | 6% | 12% |
| Opening hours visible | rule+ai | 92% | 15 | 13% | 12% |
| Contact form has 4 fields or fewer | rule | — | 0 | — | 76% |
| LocalBusiness structured data | rule | — | 0 | — | 0% |

Accuracy counts only decided answers (pass/fail) against labels; unsure answers are reported separately and not scored either way.

## Confidence threshold

The AI always picks pass or fail; below the threshold the answer is shown as unsure. Same answers, different thresholds (accuracy · unsure rate, labelled sites):

| Threshold | Booking, quote or contact action in the first screen | One clear primary call to action | Location or service area stated | Reviews, ratings or trust signals visible | Opening hours visible |
|---|---|---|---|---|---|
| 0.5 | 100% · 6% unsure | 88% · 0% unsure | 100% · 0% unsure | 100% · 0% unsure | 93% · 0% unsure |
| 0.6 | 100% · 6% unsure | 88% · 0% unsure | 100% · 0% unsure | 100% · 0% unsure | 93% · 0% unsure |
| 0.7 (live) | 100% · 6% unsure | 93% · 18% unsure | 100% · 0% unsure | 100% · 6% unsure | 92% · 13% unsure |
| 0.8 | 100% · 12% unsure | 100% · 59% unsure | 100% · 6% unsure | 100% · 6% unsure | 92% · 13% unsure |

## Where the run and the labels differ

2 wrong · 7 unsure. Either the checker or the label is wrong: open the snapshot and the label file for each one.

| Check | Site | Label | Run said | AI leaned (confidence) | Evidence from the run |
|---|---|---|---|---|---|
| Booking, quote or contact action in the first screen | barberhood | fail | unsure | pass (0.70) | Visible button "ENTRAR NA BARBEARIA" in the hero of the first screen; no candidate element matches it exactly. |
| One clear primary call to action | clinica-ferreira-borges | pass | fail | — | Two 'Book Appointment' actions are visible on the first screen (hero button and floating bar), plus the 'Our Treatments' secondary button, so the primary CTA is |
| One clear primary call to action | clinica-das-conchas | pass | unsure | pass (0.60) | "MARCAÇÃO ONLINE" is the largest solid button on screen, though phone and map icons and a WhatsApp button also appear. |
| One clear primary call to action | neuroclin | pass | unsure | fail (0.60) | Two booking buttons compete on the first screen: a large blue "MARCAÇÕES" button at the top and "FAZER MARCAÇÃO" at the bottom, plus a chat bubble. |
| One clear primary call to action | novaphysio | pass | unsure | pass (0.60) | The hero has one prominent button, 'Quem Somos' with an arrow, besides the menu icon. It is not a booking action. |
| Reviews, ratings or trust signals visible | clinica-medis | fail | unsure | fail (0.60) | No star ratings, testimonials or reviews appear. The only related text is 'Acordos com o SNS, a ADSE e principais seguradoras', which describes coverage rather  |
| Opening hours visible | clinica-girassol | fail | pass | — | Hours in the page text: "Quartas: 20 às 22". |
| Opening hours visible | rei-da-canalizacao | pass | unsure | pass (0.60) | Page text states "Atendimento 24h" and "Disponíveis todos os dias para emergências e agendamentos", which indicates availability, though no explicit opening-hou |
| Opening hours visible | vetoeiras | pass | unsure | pass (0.60) | First screen shows 'ABERTO 24H', which states availability, though no specific days or times are given. |
