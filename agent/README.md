# Lokal T3 Code AI-agent for Familiens Kokebok

Denne broen kobler Firebase Firestore (`aiJobs`) direkte til din lokale **T3 Code**-server (`0.0.0.0:3773`) slik at du og godkjente familiemedlemmer kan laste opp bilder av håndskrevne eller trykte oppskrifter fra mobil eller PC, og få dem automatisk tolket og lagt inn i kokeboka — uten åpne porter og uten ekstra API-kostnader.

## Engangsoppsett på PC-en

1. **Last ned Firebase Service Account-nøkkel:**
   - Åpne [Firebase Console → kokebok-c5c07 → Project Settings → Service accounts](https://console.firebase.google.com/project/kokebok-c5c07/settings/serviceaccounts/adminsdk).
   - Klikk **Generate new private key** og lagre filen som:
     `d:\bærbar pc\Kokebok\agent\service-account.json`
   - Filen er allerede i `.gitignore` og blir aldri committet til Git.

2. **Registrer Kokebok som prosjekt i T3 Code:**
   - Åpne T3 Code og legg til mappen `d:\bærbar pc\Kokebok` som prosjekt (slik at `kokebok-oppskrift`-workflowen kan kjøre agenter der).

3. **Aktiver deg som AI-eier i webappen:**
   - Åpne Familiens Kokebok i nettleseren → **Innstillinger** → **Lokal T3 Code AI-agent** → klikk **Aktiver meg som AI-eier**.
   - Der kan du også legge til e-postadressene til familie og venner som skal få bruke AI-skanneren.

4. **Start broen:**
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\agent\Start-KokebokAgent.ps1
   ```
   Skriptet synkroniserer automatisk `workflows/kokebok-agent.ts` til `C:\Users\hat\.t3\workflows\kokebok-agent.ts`, installerer `firebase-admin` ved første kjøring og starter sanntidslytteren.
