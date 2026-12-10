# Eval results

Run: 2026-12-10T20:51:05.494Z · model `claude-haiku-5-5` · 17 snapshots (17 with labels)

Cost: $0.0155 for 17 calls (92631 input / 12410 output tokens) · $0.00091 per site
Invalid AI output after retry: 0 · needed a retry: 0

Labels: 17 × DRAFT by Claude, not yet checked by Gabriel

> **Caution:** some labels are an AI draft that no human has reviewed yet. Accuracy below compares one AI against another and may overstate it. Review `evals/labels/*.json` and run again.


| Check | Source | Accuracy (decided vs labels) | Labelled | Unsure (labelled) | Unsure (all) |
|---|---|---|---|---|---|
| Tap-to-call in the first screen | rule | 100% | 17 | 0% | 0% |
| Booking, quote or contact action in the first screen | rule+ai | 100% | 17 | 12% | 12% |
| One clear primary call to action | ai | 85% | 17 | 24% | 24% |
| Location or service area stated | ai | 100% | 16 | 0% | 0% |
| Reviews, ratings or trust signals visible | rule+ai | 100% | 16 | 0% | 6% |
| Opening hours visible | rule+ai | 87% | 15 | 0% | 0% |
| Contact form has 4 fields or fewer | rule | — | 0 | — | 76% |
| LocalBusiness structured data | rule | — | 0 | — | 0% |

Accuracy counts only decided answers (pass/fail) against labels; unsure answers are reported separately and not scored either way.

## Confidence threshold

The AI always picks pass or fail; below the threshold the answer is shown as unsure. Same answers, different thresholds (accuracy · unsure rate, labelled sites):

| Threshold | Booking, quote or contact action in the first screen | One clear primary call to action | Location or service area stated | Reviews, ratings or trust signals visible | Opening hours visible |
|---|---|---|---|---|---|
| 0.5 | 100% · 6% unsure | 82% · 0% unsure | 100% · 0% unsure | 100% · 0% unsure | 87% · 0% unsure |
| 0.6 | 100% · 6% unsure | 82% · 0% unsure | 100% · 0% unsure | 100% · 0% unsure | 87% · 0% unsure |
| 0.7 (live) | 100% · 12% unsure | 85% · 24% unsure | 100% · 0% unsure | 100% · 0% unsure | 87% · 0% unsure |
| 0.8 | 100% · 18% unsure | 88% · 53% unsure | 100% · 0% unsure | 100% · 13% unsure | 87% · 0% unsure |

## Where the run and the labels differ

4 wrong · 6 unsure. Either the checker or the label is wrong: open the snapshot and the label file for each one.

| Check | Site | Label | Run said | AI leaned (confidence) | Evidence from the run |
|---|---|---|---|---|---|
| Booking, quote or contact action in the first screen | barberhood | fail | unsure | pass (0.60) | Visible button 'ENTRAR NA BARBEARIA' on the first screen. It likely leads to bookings, but no candidate element matches it. |
| Booking, quote or contact action in the first screen | clinica-medis | pass | unsure | pass (0.60) | Header shows a calendar icon beside PT \| EN and the menu; the candidate list marks 'Marcar Consulta' as a first-screen booking element. |
| One clear primary call to action | clinica-ferreira-borges | pass | fail | — | Two 'Book Appointment' actions are visible on the first screen (hero button and floating bar), plus an 'Our Treatments' button competing for attention. |
| One clear primary call to action | rei-da-canalizacao | pass | fail | — | Two full-width buttons of near-equal prominence: solid blue "Ligar: 916 232 709" and outlined "Pedir um orçamento", so no single dominant CTA. |
| One clear primary call to action | clinica-das-conchas | pass | unsure | pass (0.60) | "MARCAÇÃO ONLINE" is the largest solid button on screen. The phone and map icons are smaller secondary controls, and the WhatsApp button is a floating icon. |
| One clear primary call to action | eletricista-carlos | fail | unsure | fail (0.60) | Two large full-width buttons compete: yellow 'LIGAR AGORA' and green 'FALAR PELO WHATSAPP', plus floating call and WhatsApp buttons. |
| One clear primary call to action | neuroclin | pass | unsure | fail (0.60) | Two booking buttons are visible on the first screen (MARCAÇÕES header button and FAZER MARCAÇÃO), plus a chat bubble widget, so no single dominant CTA is clearl |
| One clear primary call to action | novaphysio | pass | unsure | pass (0.60) | The hero has one prominent 'Quem Somos' pill button with an arrow. The menu button is secondary, and no candidate elements were provided to cite. |
| Opening hours visible | clinica-girassol | fail | pass | — | Page text lists class times: 'Biodanza Quartas: 20 às 22h, Sextas: 19h30 às 21h30' and 'Yoga Quartas: 19h às 20h, Quintas: 19h30 às 20h30'. |
| Opening hours visible | rei-da-canalizacao | pass | fail | — | Visible text shows "Atendimento 24h" and "Atendimento urgente" but no explicit days and times of opening; only structured data mentions opening hours. |
