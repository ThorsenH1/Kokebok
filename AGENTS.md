# AGENTS.md — Familiens Kokebok

## Prosjektmål
**Familiens Kokebok (v6)** er en flerbruker PWA for å digitalisere håndskrevne familieoppskrifter med en lokal **T3 Code AI-agent**, organisere digitale kokebøker, planlegge ukemeny/handleliste, holde oversikt over matkammeret og dele med familie/venner.

## Teknologi og struktur
- **Frontend:** React 19 + TypeScript + Vite (`src/`), Firebase Modular SDK v11 (Auth + Firestore), Lucide ikoner.
- **Lokal AI-bro:** `agent/kokebok-bridge.mjs` (lytter på Firestore `aiJobs`) + `workflows/kokebok-agent.ts` (T3 Code-workflow som bruker `felles/reserve.ts`).
- **Drift:** Firebase Hosting (`kokebok-c5c07.web.app`) + Firestore Security Rules (`firestore.rules`).

## Kommandoer
- `npm.cmd run dev` — start lokal utviklingsserver
- `npm.cmd run typecheck` — TypeScript typesjekk
- `npm.cmd test` — kjør alle Vitest enhetstester
- `npm.cmd run build` — bygg produksjonsversjon til `dist/`
- `npm.cmd run deploy:rules` — rull ut `firestore.rules` og `firestore.indexes.json`
- `npm.cmd run deploy` — bygg og rull ut til Firebase Hosting

## Regler
- Aldri commit `agent/service-account.json`, `.env` eller andre nøkler/hemmeligheter.
- Behold 100 % bakoverkompatibilitet med eksisterende Firestore-samlinger under `users/{uid}/` (`recipes`, `books`, `categories`, `settings`, `pantry`, `friends`).
- Hold designet rent og fokusert på kjernefunksjonene — ikke legg til gamification, prissammenligning eller overflødige sideverktøy.
- Kjør alltid `npm.cmd run typecheck`, `npm.cmd test` og `npm.cmd run build` før commit/PR.
