# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

Statisk HTML/CSS/JS (ingen byggprocess) som serveras av en Cloudflare Worker med D1-databas. Karta med Leaflet + OpenStreetMap. Insamling i Node via GitHub Actions. Allt på gratisnivåer.

## Users

Ägaren och några nära vänner som letar lägenhet i Linköping. Används mest på dator för en lugn genomgång med karta och lista sida vid sida, men måste fungera bra i mobilen. Ingen publik tjänst, inga konton.

## Product Purpose

Samla alla lediga lägenheter i Linköping från många källor (kommunala och privata hyresvärdar, studentbostäder, andrahandssajter, bostadsrätter till salu) på en karta. Man väljer ett område (mittpunkt + radie) och filter, och kan få mejl när nya lägenheter som matchar läggs ut. Lyckat = man missar ingen ny lägenhet i sitt område och ser direkt hur man söker den.

## Positioning

Hela lägenheter från alla källor på ett ställe, sorterade efter avstånd från en vald punkt, med tydlig etikett för hur varje lägenhet söks (vilken kö, först till kvarn, andrahand, till salu).

## Operating Context

Används när man aktivt letar bostad: återkommande koll av nya annonser, jämförelse av hyra/storlek/läge, och sedan klick vidare till originalannonsen för att anmäla intresse.

## Capabilities and Constraints

- Karta: klick sätter mittpunkt, radie 0,5–15 km, cirkel ritas.
- Filter: månadskostnad min/max (hyra eller avgift), pris max (bara bostadsrätt), kvm min/max, rum min/max, typ (hyresrätt/studentbostad/bostadsrätt).
- Bara hela lägenheter med eget kök/kokvrå; rum, korridor, inneboende, p-platser m.m. filtreras bort och loggas.
- Annonskort: adress/område, hyra/avgift (+ pris), kvm, rum, inflyttning, källa, länk och hur man söker.
- Mejlbevakning: en per mejladress, "ett mejl per ny lägenhet" eller "daglig sammanfattning", bekräftelselänk och avregistreringslänk.
- Statusvy för källor som fungerar/blockerar.
- Språk: svenska.

## Brand Commitments

Namn: **Bostadsradarn**.

## Evidence on Hand

Riktiga annonser från Stångåstaden, Studentbostäder i Linköping och HomeQ via /api/listings. Inga användarcitat eller siffror om användning finns; hitta inte på några.

## Product Principles

- Kartan är huvudsaken; filter och lista ska alltid vara nära till hands.
- Hur man söker en lägenhet ska aldrig vara otydligt.
- Visa bara riktiga, hela lägenheter: hellre filtrera för hårt och logga än att fylla listan med rum.
- Minimalt med data om användarna.
