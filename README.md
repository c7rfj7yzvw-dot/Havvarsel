# Havvarsel

Universelt sjøvær for fiskere langs norskekysten og bankene. Appen viser live vind, kast, bølger, havstrøm, tidevann, farevarsler og værvinduer — uten fangstlogg eller kvoter.

## Kjøre lokalt

```bash
npm install
npm run dev
```

Åpne [http://localhost:3000](http://localhost:3000).

## Statisk eksport (GitHub Pages)

Appen bygges som Next.js static export. Nettleseren henter live data direkte:

- MET Locationforecast 2.0 complete
- MET Oceanforecast 2.0 complete
- MET MetAlerts 2.0 `current.json`
- Kartverket Tide API
- Kartverket Stedsnavn
- Kartverket sjøkart-WMTS

```bash
NEXT_PUBLIC_BASE_PATH=/Havvarsel npm run build
npx serve out
```

Produksjonsadressen er `https://c7rfj7yzvw-dot.github.io/Havvarsel/`. Workflowen `.github/workflows/pages.yml` bygger med `NEXT_PUBLIC_BASE_PATH=/Havvarsel` og publiserer `./out`.

## Merknad

Båtprofil og grenser er personlige planleggingsverdier, ikke offisielle sikkerhetskrav. Følg alltid gjeldende farevarsler og eget sjømannskap.
