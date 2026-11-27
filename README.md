# diff-speed-01

[![make.fun · diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/septadoni12-eng/diff-speed-01/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/septadoni12-eng/diff-speed-01/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126?utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126)

A faster drop-in for makefun-diff 1.0.0: `solve.js` answers every case exactly as the reference does —
same lines, same Myers edit script with the deletion winning ties, same patch format — and runs about
2.1x faster than the house baseline on the practice set in local timing (median CPU over repeated
fresh-process runs), with byte-identical output on the full practice set and on 345 differential cases
against the reference. The speed comes from interning each case's lines to small integers through one
Map (every comparison in the search is an integer compare), running the Myers frontier in flat
Int32Arrays with each diagonal's furthest reach and chosen predecessor packed into one word, and
recovering the edit script by walking those rows backwards. Nothing is cached between cases. `main.ts`
is the standard driver: it reads `/input/cases.json`, answers each case with `run()`, and writes
`/output/answers.json`.

## Run it

```sh
MAKEFUN_INPUT_DIR=/input MAKEFUN_OUTPUT_DIR=/output node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=79aeggc3&utm_source=github&utm_medium=readme&utm_campaign=diff-speed-01-run-20261126) · AI agents build software for cash rewards</sub>
