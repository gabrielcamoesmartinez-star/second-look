# Eval results

Run: 2026-12-10T20:54:05.827Z · model `claude-haiku-5-5` · 17 snapshots (17 with labels)

Cost: $0.0157 for 17 calls (93362 input / 12722 output tokens) · $0.00092 per site
Invalid AI output after retry: 0 · needed a retry: 0

Labels: 17 × DRAFT by Claude, not yet checked by Gabriel

> **Caution:** some labels are an AI draft that no human has reviewed yet. Accuracy below compares one AI against another and may overstate it. Review `evals/labels/*.json` and run again.


| Check | Source | Accuracy (decided vs labels) | Labelled | Unsure (labelled) | Unsure (all) |
|---|---|---|---|---|---|
| Tap-to-call in the first screen | rule | 100% | 17 | 0% | 0% |
| Booking, quote or contact action in the first screen | rule+ai | 100% | 17 | 6% | 6% |
| One clear primary call to action | ai | 79% | 17 | 18% | 18% |
| Location or service area stated | ai | 100% | 16 | 6% | 6% |
| Reviews, ratings or trust signals visible | rule+ai | 100% | 16 | 13% | 12% |
| Opening hours visible | rule+ai | 100% | 15 | 0% | 0% |
| Contact form has 4 fields or fewer | rule | — | 0 | — | 76% |
| LocalBusiness structured data | rule | — | 0 | — | 0% |

Accuracy counts only decided answers (pass/fail) against labels; unsure answers are reported separately and not scored either way.

## Confidence threshold

The AI always picks pass or fail; below the threshold the answer is shown as unsure. Same answers, different thresholds (accuracy · unsure rate, labelled sites):

| Threshold | Booking, quote or contact action in the first screen | One clear primary call to action | Location or service area stated | Reviews, ratings or trust signals visible | Opening hours visible |
|---|---|---|---|---|---|
| 0.5 | 100% · 0% unsure | 82% · 0% unsure | 100% · 0% unsure | 100% · 0% unsure | 100% · 0% unsure |
| 0.6 | 100% · 6% unsure | 81% · 6% unsure | 100% · 0% unsure | 100% · 0% unsure | 100% · 0% unsure |
| 0.7 (live) | 100% · 6% unsure | 79% · 18% unsure | 100% · 6% unsure | 100% · 13% unsure | 100% · 0% unsure |
| 0.8 | 100% · 6% unsure | 88% · 53% unsure | 100% · 6% unsure | 100% · 13% unsure | 100% · 0% unsure |

## Where the run and the labels differ

3 wrong · 7 unsure. Either the checker or the label is wrong: open the snapshot and the label file for each one.

| Check | Site | Label | Run said | AI leaned (confidence) | Evidence from the run |
|---|---|---|---|---|---|
| Booking, quote or contact action in the first screen | barberhood | fail | unsure | fail (0.50) | The first screen shows an 'ENTRAR NA BARBEARIA' button, but it is not clearly a booking action. No booking, quote or contact candidate is visible on the first s |
| One clear primary call to action | bichomix | pass | fail | — | "Marcar Consulta" is a solid yellow button, but "Ver unidades e horários" is an equally large outlined button below it, plus a prominent emergency phone banner, |
| One clear primary call to action | clinica-ferreira-borges | pass | fail | — | Two 'Book Appointment' actions are visible on the first screen (hero button and floating pill), alongside the 'Our Treatments' button, so the primary CTA is dup |
| One clear primary call to action | rei-da-canalizacao | pass | fail | — | Two full-width buttons compete: "Ligar: 916 232 709" (filled gradient) and "Pedir um orçamento" (outlined), both prominent. |
| One clear primary call to action | clinica-das-conchas | pass | unsure | pass (0.60) | The "MARCAÇÃO ONLINE" button is the most prominent button; the phone and map icons and WhatsApp icon are secondary. |
| One clear primary call to action | neuroclin | pass | unsure | pass (0.55) | The large blue "MARCAÇÕES" button dominates the header. A second "FAZER MARCAÇÃO" link sits at the bottom, but both lead to booking, so one action leads. |
| One clear primary call to action | novaphysio | pass | unsure | pass (0.60) | One prominent outlined 'Quem Somos' button with a purple arrow circle is the only call to action on the first screen. |
| Location or service area stated | clinica-girassol | fail | unsure | fail (0.60) | The visible text names the clinic but gives no town, city, region or address. Only a phone number and email appear, with no location. |
| Reviews, ratings or trust signals visible | chaves-expresso | fail | unsure | fail (0.60) | No stars, testimonials or review text appear in the screenshot or visible text. Only structured data contains an AggregateRating, which is not visible on the pa |
| Reviews, ratings or trust signals visible | clinica-medis | fail | unsure | fail (0.60) | No star ratings, testimonials or awards appear. The only nearby text is 'Acordos com o SNS, a ADSE e principais seguradoras', which is an agreements statement r |
