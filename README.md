# Familiens Kokebok (v6)

Digitaliser håndskrevne familieoppskrifter, samle dem i digitale kokebøker, planlegg ukemeny og handleliste, og del med familie og venner.

## Kjernefunksjoner
- **AI Oppskrifts-skanner (drevet av lokal T3 Code-agent):** Last opp bilder av håndskrevne oppskrifter eller kokeboksider fra mobil/PC, og la din lokale T3 Code-agent transkribere og legge oppskriften rett inn i kokeboka.
- **Oppskrifter:** Søk, kategorier, favoritter, originalbilder (zoom/roter), inline porsjonsskalering, **Kokemodus** (steg-for-steg med skjerm på og koketimer), utskrift og deling.
- **Digitale kokebøker:** Omslagsbilde, eier/årstall, digital bokleser, HTML-utskrift, JSON import/eksport og deling med venner.
- **Ukemeny & Handleliste:** 7-dagers middagsplan som genererer en ren handleliste med ett klikk.
- **Matkammer:** Hold styr på råvarer og utløpsdatoer, og se *«Hva kan jeg lage?»* mot dine egne oppskrifter.
- **Flerbruker & Tilgangskontroll:** Google-innlogging, deling med familie/venner i appen, og egen eierstyring for hvem som får bruke den lokale AI-skanneren.

## Utvikling og drift

```powershell
npm.cmd install
npm.cmd run dev          # Lokal utviklingsserver
npm.cmd test             # Enhetstester (Vitest)
npm.cmd run typecheck    # TypeScript-sjekk
npm.cmd run build        # Produksjonsbygg til dist/
```

### Deploy til Firebase Hosting & Firestore Rules
```powershell
npx firebase-tools login
npm.cmd run deploy
```

### Start lokal T3 Code AI-agent
Se [agent/README.md](./agent/README.md) for engangsoppsett med Service Account og T3 Code, deretter:
```powershell
powershell -ExecutionPolicy Bypass -File .\agent\Start-KokebokAgent.ps1
```
