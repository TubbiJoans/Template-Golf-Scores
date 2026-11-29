# Fairway Club

A premium golf scoring web app template: World Handicap System handicaps, events, hole-by-hole scoring in every common format, live leaderboards and past rounds, synced through Firestore.

No build step. Plain HTML, CSS and ES modules, so it deploys to Firebase Hosting (or any static host) as is.

## Run it

```bash
npm start          # serves the folder at http://localhost:5173
npm test           # handicap and format maths
```

With no Firebase config the app runs in **demo mode**: a sample club is loaded, data stays in the browser, and live updates sync between tabs of the same browser. Open a leaderboard in one tab and score in another to see it, or press **Simulate live play** on a live board.

## Connect Firestore

1. Create a Firebase project, add a Web app, enable **Firestore** and **Authentication → Anonymous**.
2. Paste the web config into `src/firebase-config.js` (and set `APP_NAME`).
3. Deploy the rules and the site: `firebase deploy`.
4. Open the app, go to **More → Load sample data** if you want the sample club, or add your own players and courses.

`firestore.rules` is a starter that lets any signed-in (anonymous) user read and write. Tighten it before real use.

### Collections

| Collection | Holds |
| --- | --- |
| `players` | name, optional starting index |
| `courses` | pars, stroke indexes, tees (course rating, slope) |
| `events` | name, date, course, tee, format, field, status |
| `rounds` | one group's scorecard: cards (players or teams with playing handicaps), scores per hole, status |
| `scores` | handicap score records: adjusted gross, rating, slope, differential |
| `feed` | birdie-or-better pings shown live to everyone |

## What is in it

- **Home**: your Handicap Index with trend, resume-round shortcut, main menu (Handicaps, Events, Enter scores, Leaderboards), live highlights, past rounds.
- **Handicaps**: index for every player, score record with the counting differentials marked, course and playing handicap calculator, manual score posting.
- **Events**: create a competition, pick the field, send out groups, one shared leaderboard.
- **Enter scores**: course and tees, 18 or 9 holes, format, players or teams, then tap the result on each hole (Eagle, Birdie, Par, Bogey…).
- **Leaderboards**: live positions, movement arrows, highlighted rows and pings when someone scores a birdie or better, tap a row for the hole-by-hole card.
- **Celebrations**: full-screen animation, sound and haptics for birdie, eagle, albatross and hole in one for the scorer; a ping for everyone else. Preview them under **More**.

### Formats

Stroke play, Stableford, Modified Stableford, Par/Bogey, Maximum Score, Match Play, Skins, Four-Ball Better Ball (stroke, Stableford and match), Foursomes, Greensomes, Chapman/Pinehurst and Scramble (teams of 2 to 4). Handicap allowances follow the WHS recommended values and are defined at the top of `src/formats.js`.

### Handicap rules implemented (`src/whs.js`)

- Score differential `(113 / slope) × (adjusted gross − course rating − PCC)`
- Net double bogey hole cap for the adjusted gross score
- Best 8 of the last 20 differentials, with the table and adjustments for 3 to 19 scores
- Exceptional score reduction (−1 at 7.0, −2 at 10.0 better than the index)
- Soft cap and hard cap against the 12-month low index, maximum index 54.0
- Course handicap `index × slope / 113 + (course rating − par)` and playing handicap allowances

Simplifications to be aware of: PCC is always 0; 9-hole scores are scaled to 18 with an approximate expected score rather than the official table; 9-hole rounds use half the 18-hole course rating; only individual formats post to the handicap record. Check your national association's rules before using the numbers officially.

## Structure

```
index.html            entry page
assets/styles.css     design tokens (dark and light) and all styles
src/main.js           shell, routing, live feed watcher
src/store.js          Firestore adapter + local demo adapter
src/domain.js         app actions (start round, save score, finish, boards)
src/whs.js            handicap maths
src/formats.js        formats, cards, leaderboards
src/celebrate.js      animations, sounds, pings
src/views-*.js        screens
src/seed.js           sample club
```
