# Two Pockets

A money tracker for students who live on two kinds of money: what the family sends for studies, and their own.

**Open it: https://edualmcle.github.io/two-pockets/**

- **Study** and **Personal** pockets, each with its own balance, categories and insights
- **Cycles** of any length: name a semester, a summer or an exchange, and entries fall into it by date
- **Plan**: how much is needed for the next stretch, from real monthly averages, one-off costs and a safety cushion
- **Report**: a PDF in English or Spanish to send home. Personal money is left out unless you include it
- **Invest**: each fund, account or share separately, with where it is held, what is inside it and how it has developed
- **Follow a link**: give an investment the web page or factsheet of its fund, and the app reads the price and works out what your money is worth. By hand works too
- **Repeating entries** such as rent: added automatically, as a reminder, or paused
- balance checks against the bank, CSV export
- Works offline and can be added to a phone's home screen

## Your data

There is no account with this app and no server of its own. Data stays in your browser, or in a file if you run it on your Mac. Syncing is optional and uses a private GitHub repository that belongs to you.

## Syncing

1. Create a **private** GitHub repository, for example `two-pockets-data`. The app refuses public ones.
2. In the app, open Settings, "Sync between devices", and follow the steps. You create an access key that can only open that repository and paste it once on each device.

Entries are merged one by one. If the same entry was edited on two devices, the newer edit wins, and an edit beats a deletion. Every sync is a commit, so the repository also keeps the full history. The data is not encrypted beyond what GitHub does. The key is kept in the browser's storage, so do not connect on shared computers.

On an iPhone, add the page to the home screen first and connect from there: the home screen app has its own storage, separate from Safari.

## Running it on a Mac

Needs [Node.js](https://nodejs.org) 22 or newer.

```
git clone https://github.com/edualmcle/two-pockets.git
cd two-pockets
npm ci
npm run mac-app
```

Then double-click **Two Pockets** in the folder. The first time, macOS asks to let it use the folder. It stays in the Dock while it runs; click it there to open the page again, or quit it to stop. It opens in your browser, but the data is kept in `data/two-pockets.json`, with daily copies for 30 days in `data/backups`. The `data` folder is never uploaded with the code.

For syncing, the Mac version uses the [GitHub CLI](https://cli.github.com) sign-in (`gh auth login`) and needs a file `data/config.json`:

```
{ "repo": "your-name/two-pockets-data" }
```

To get a newer version, run `npm run update` in the folder and open the app again.

## Following a link

Under Invest, open an investment and choose "Add a link or document". The app looks for the price per unit (NAV, VNI, Inventarwert, price and so on), its date, earlier prices and the ISIN, on the page itself or on a page embedded in it. It does not depend on the layout. If a page changes so much that nothing is found, or shows another ISIN, another currency or a jump of more than 25%, nothing is changed and the app says so.

Each payment grows with the price from its own day on. Fees and payouts are not known, so entering the exact value now and then keeps it precise.

Browsers do not let one website read another, so links are read by the Mac version, when it is open. The result reaches other devices by syncing. Documents (PDF, CSV, saved web pages) can be read anywhere, and stay on the device.

## Development

```
npm install
npm run dev
npm test
npm run build
```

React, TypeScript and Vite. The calculations are in `src/calc.ts`, and syncing in `src/merge.ts` and `src/engine.ts`, and reading pages and documents in `src/reader.ts`, all with tests. `server/server.mjs` is the small local server for the Mac version. Pushing to `main` deploys to GitHub Pages.
