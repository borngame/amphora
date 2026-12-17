# Working on Amphora

## Privacy: no real names, anywhere

Never write a real person's name in this repo or around it: not in code, comments,
tests, commit messages, PR titles or descriptions, issues, or project notes. That
includes the owner and anyone whose chart is used for testing.

Use made-up names instead (Alex, Sam, and so on). Describe test charts by
what they are ("a 1993 synastry pair", "a chart with Uranus conjunct Neptune"),
never by whose they are. Birth details of real people never go in the repo either.

## Workflow

- Every change goes in through a pull request; never push to `main`.
- `npm run build` must pass before a PR is opened.
- Deploying is `npm run deploy` (hosting and Firestore rules), done by the owner after merging.
