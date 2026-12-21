# Opsal Family Mission Control

A phone-first, horizontal side-scrolling family board. Six color-coded decks cover doable wins, money, meals, homeschool, countdowns, and the bot squad.

The board stays locked until the server verifies `MISSION_CONTROL_PASSWORD`. Board data is served only after unlock, with an HttpOnly session cookie.

Taps, checkmarks, added to-dos, overtime shifts, and decision votes persist in `localStorage` on the device.

## Run

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
npm start
```
