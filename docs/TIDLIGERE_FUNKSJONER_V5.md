# Tidligere funksjoner fra Familiens Kokebok v5.0.0

Dette dokumentet gir en fullstendig oversikt over alle funksjoner som fantes i **v5.0.0** (bevart i Git-historikken på commit `5534280`), og viser hva som ble **beholdt/forbedret i v6**, og hva som ble **fjernet i oppryddingen** slik at du enkelt kan plukke frem igjen funksjoner senere ved behov.

---

## 1. Beholdt og forbedret i v6

| Funksjon | Status i v6 | Merknad |
|---|---|---|
| Google-innlogging & flerbruker (Firebase Auth + Firestore) | ✅ Beholdt & forbedret | Modulær Firebase SDK v11, strammere `firestore.rules`. |
| Oppskrifter (opprett, rediger, søk, kategorier, favoritter, tags) | ✅ Beholdt & forbedret | Nytt responsivt nordisk design, ren TypeScript-kode. |
| Originalbilder med zoom og permanent 90° rotasjon | ✅ Beholdt & forbedret | Automatisk bildekomprimering under Firestore-grensen. |
| Porsjonsskalering (`½×`, `1×`, `1½×`, `2×`, `3×`) | ✅ Beholdt & forbedret | Støtter norske desimaler og brøker, direkte til handleliste. |
| Kokemodus (steg-for-steg + skjerm våken) | ✅ Beholdt & forbedret | Fullskjerm med Wake Lock, avkryssing av ingredienser og innebygd timer. |
| Digitale kokebøker (omslag, eier/år, digital bokleser) | ✅ Beholdt & forbedret | Sidevending, utskriftsklar HTML-eksport og JSON import/eksport. |
| Ukemeny + én samlet Handleliste | ✅ Beholdt & forbedret | Slått sammen til én ren visning uten duplikater eller tomme rader. |
| Koketimer med forhåndsvalg & flytende nedtelling | ✅ Beholdt & forbedret | Varig over visninger + lydvarsel. |
| Matkammer (råvarer + utløpsdato + «Hva kan jeg lage?») | ✅ Beholdt & forbedret | Utvidet med lokal T3 Code AI kjøleskap-skanner og automatisk fratrekk. |
| Venner & Deling (oppskrifter og hele kokebøker) | ✅ Beholdt & forbedret | 1-klikks import av delte oppskrifter/bøker. |
| Eksport/Import av sikkerhetskopi (JSON) | ✅ Beholdt & forbedret | 100 % bakoverkompatibel med v5-backupfiler. |
| Mørk modus & skriftstørrelse | ✅ Beholdt & forbedret | Ren CSS-variabelstyring. |

---

## 2. Fjernet i v6 (kan enkelt gjeninnføres fra commit `5534280`)

### A. Spillmodus & Gamification (`js/07-gamification.js`, `js/08-social-push.js`)
- **XP-system og nivåer** (erfaringspoeng for å legge inn/lage oppskrifter)
- **Prestasjoner / Achievements** (merker og belønninger)
- **Daglige utfordringer** (+25 XP-kort på forsiden)
- **Daglige streaks & kokestreaks** (🔥-teller)
- **Offentlig toppliste / Leaderboard** mellom brukere (`leaderboard`-samlingen)
- **Konfetti-animasjon** (`confettiCanvas`)
- **Dagens oppskrift-kort** med «Laget i dag»-streak (erstattet av «Tilfeldig oppskrift»-knapp)
- **Dagens kokketips & «Alle kokketips»** (statisk liste med tips)

### B. Priser, budsjett og Kassal.app (`js/10-prices-ai-scanner.js`, `js/11-premium-tools.js`)
- **Kassal.app prissammenligning** *(Fjernet bl.a. fordi API-nøkkelen lå åpent i klientkoden – må ev. gå via backend/bro hvis den tas tilbake)*
- **Strekkode-oppslag via EAN** (Kassal API)
- **Prisestimat for oppskrift** og **Kostnadskalkulator**
- **Handleliste med priser**
- **Ukesbudsjett-planlegger** (`openBudgetPlanner` / `applyBudgetPlanToWeek`)

### C. Overlappende handle- og planleggingsverktøy (`js/11-premium-tools.js`, `js/12-calculators-planners.js`, `js/15-collections-misc.js`)
- **Handlemodus** (egen butikk-visning i tillegg til vanlig handleliste)
- **Hurtig-legg til** og **Smart handleliste** (kategorisert handleliste)
- **Smart Handlehjelp (AI)** og **AI Måltidsplan** (erstattet av Kjøkken-AI Chat i v6)
- **Mine samlinger** (overlappet med Kokebøker og Kategorier)
- **Batch Cooking-planlegger** og **Meal Prep-assistent**
- **Rester-hjelper** (erstattet av Kjøkken-AI Chat + Matkammer-match)

### D. Kjøkkenverktøy, guider og kalkulatorer (`js/12-calculators-planners.js`, `js/13-nutrition-voice-stats.js`, `js/14-guides-converters.js`)
- **Kjøkkenutstyr-oversikt** (`js/09-equipment-pantry.js`, samlingen `users/{uid}/equipment` – eksisterende data i Firestore er ikke slettet!)
- **Mål og vekt-konverterer** og **Kjøkken-kalkulator**
- **Egen «Skalér oppskrift»-modal** (overlappet med inline porsjonsskalering på oppskriftssiden)
- **Næringsinnhold-estimator** (grovt estimat fra nøkkelord)
- **Ingrediens-erstatter** (statisk oppslagstabell – nå håndtert bedre av Kjøkken-AI)
- **Steketemperatur-guide** (kjernetemperatur for kjøtt/fisk)
- **Sesongkalender** (norske råvarer i sesong)
- **Vinanbefaling** (statiske drikkeforslag)
- **Kokemusikk / spilleliste**
- **Stemmekommandoer** (Web Speech API)
- **QR-kode-deling**

### E. Statistikk, historikk og sporingsverktøy (`js/11-premium-tools.js`, `js/12-calculators-planners.js`, `js/13-nutrition-voice-stats.js`)
- **Statistikk-dashboard** og **Kokebok-statistikk** (to separate visninger i v5)
- **Matkalender / Kokehistorikk** (dagbok over når oppskrifter ble laget)
- **Stjernevurdering (1–5) & egne kokkenotater** per oppskrift (vanlig notatfelt er beholdt)
- **Toppratede oppskrifter**
- **Matsvinn-tracker**
- **Ukerapport**

### F. Eksternt søk, import og ekstra innstillinger (`js/05-search-mealplan.js`, `js/10-prices-ai-scanner.js`, `js/11-premium-tools.js`, `js/08-social-push.js`)
- **TheMealDB-søk med ord-for-ord norsk oversettelse** *(Erstattet i v6 av ekte norsk søk og 1-klikks import fra **MatPrat.no**!)*
- **AI-nøkler i nettleseren (OpenAI/Gemini i localStorage)** *(Erstattet i v6 av din lokale T3 Code AI-agent)*
- **Generell URL-import & «Lim inn oppskrift»-modal** *(Erstattet av MatPrat-import + AI-skanner med tekstfelt)*
- **Allergi-filter** og **Husstand-velger**
- **Flerspråk-velger (NO/EN/SV/DA/DE)**
- **Web Push-abonnement & ukentlig IndexedDB-autobackup** *(Manuell JSON backup/restore beholdt i v6)*
- **Deling til Facebook / X / Pinterest / e-post-knapper** *(Erstattet av innebygd enhetsdeling + kopier tekst + venner i appen)*

---

## Hvordan hente frem gammel kode ved behov

Hele den opprinnelige v5-koden ligger urørt i Git-historikken:
```powershell
git show 5534280:js/14-guides-converters.js
```
Der kan du hente ut f.eks. steketemperatur-tabellen eller mål-og-vekt-konverteren og porte den rent inn som en React-komponent i v6 hvis du savner noe senere.
