# Two Pockets

A money tracker for students who live on two kinds of money: what the family sends for studies, and their own.

**Open it: https://edualmcle.github.io/two-pockets/**

- **Study** and **Personal** pockets, each with its own balance, categories and insights
- **Cycles** of any length: name a semester, a summer or an exchange, and entries fall into it by date
- **Plan**: how much is needed for the next stretch, from real monthly averages, one-off costs and a safety cushion
- **Report**: a PDF in English or Spanish to send home. Personal money is left out unless you include it
- Repeating entries, balance checks against the bank, investments, CSV export
- Works offline and can be added to a phone's home screen

## Your data

There is no account and no server. Everything is kept in your browser's storage on your device, so download a backup from Settings now and then. Load that file on another device to move there.

## Development

```
npm install
npm run dev
npm test
npm run build
```

React, TypeScript and Vite. The calculations are in `src/calc.ts`, with tests in `src/calc.test.ts`. Pushing to `main` deploys to GitHub Pages.
