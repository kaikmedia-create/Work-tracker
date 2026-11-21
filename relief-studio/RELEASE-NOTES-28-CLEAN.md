# Relief Studio — Codeprüfung und Bereinigung (28-clean-1)

Ausgangsstand: `29ec8d4dd4b7a87993c1d7606326ae70eb2bda0d`. Änderungen ausschließlich innerhalb von `relief-studio/`.

## Behoben und aufgeräumt

- Die Quellcode-Vorbereitung stoppte bereits vor `npm test` / `npm start`: Eine bestehende Speicheroptimierung der Architekturdatei war nicht in der verifizierten Release-Kette erfasst. Ein eng begrenztes, prüfsummengesichertes Delta synchronisiert nun Quellcode und PIN-Vorschau. Die vorhandene Optimierung bleibt erhalten; unbekannte Änderungen werden weiterhin abgelehnt.
- Die Delta-Prüfung wird von Vorschau und Source-Materialisierung gemeinsam verwendet. Dateiziele, Ausgangs- und Ergebnisprüfsummen sowie Reihenfolge, Grenzen und Typen der Änderungen werden geprüft. Ein fehlerhaftes Paket verändert keine der zugehörigen Dateien im Speicher; der Materializer prüft alle Dateien vor dem ersten Schreibvorgang.
- Der Oberflächen-Installer ist in benannte Funktionen für Projektmenü und einzelne Bereiche gegliedert. Die Anwendung der UI-Schichten ist im Speicher atomar. Vorherige UI-Footer werden ausschließlich bei exakt bekannter Prüfsumme migriert.
- Der Gewässerprofil-Schalter wird anhand seines tatsächlichen `data-setting` gefunden; die vorher verwendete ID existiert im Anwendungs-HTML nicht. Ungültige Felder öffnen jetzt auch verschachtelte native Detailbereiche.
- Ein Ausfall zusätzlicher historischer und kultureller Orte erscheint wieder als Warnung, nicht als erfolgreiche Meldung ohne Hinweis. Kartendaten bleiben nutzbar, die Zahl der Wiederholungen bleibt begrenzt.
- Ältere Tests sind auf die getrennte Baumabfrage, versionierte POI-Caches, aktuelle Warntexte und entfernte Koordinaten-Shortcuts abgestimmt. Historische Gate-Tests prüfen weiterhin historische Bytes/Hashes, statt diese mit der neuen UI-CSS-Schicht zu verwechseln. Keine fachlichen Geometrie-Assertions wurden entfernt.

## Unverändert

Straßenstärken für Haupt-, Verbindungs-, Nebenstraßen und Wege behalten ihre Steuerelemente, Wertebereiche, Schrittweiten und Berechnungen. Die 3D-Straßenprofile bleiben direkt zugänglich. Die Styles der vereinfachten Oberfläche bleiben byteidentisch. Keine Neuentwicklung der Gebäudegeometrie oder Export-Engine.

## Tatsächlich ausgeführte Prüfungen

Der finale Änderungsumfang wurde auf eine frische Kopie des unverarbeiteten veröffentlichten Standes angewendet — nicht nur auf einen bereits vorbereiteten Entwicklungsordner.

| Prüfung | Ergebnis |
| --- | --- |
| Quellcode-Vorbereitung, zweimal | Erfolgreich; zweiter Lauf 0 Änderungen |
| Vollständiger Code-/Regressionstestlauf | 446 bestanden, 0 fehlgeschlagen, 3 externe Integrationsprüfungen übersprungen |
| Chromium UI-Vertragsprüfungen | 48 / 48 bestanden |
| Echte rekonstruierte Poster-Anwendung in Chromium | 38 / 38 bestanden; keine unbehandelten JavaScript-Fehler |
| PIN-Preview / Source-Parität | 10 Anwendungsdateien byteidentisch |

Die Browserprüfung verwendet die echte Anwendung und ihre Exportfunktionen mit synthetischen importierten Kartendaten. Geprüft wurden unter anderem alle vier Straßenregler, tatsächlich veränderte Rasterpixel, Export-Sperren, PDF-/PNG-/JPEG-Downloads, Titel und Ausrichtung, Projekt-Roundtrip, ungültiger Import, sichtbare Meldung bei simuliertem POI-Ausfall und Layouts mit 390, 768 und 1440 Pixeln. Die separate UI-Fixture prüft zusätzlich bis 2560 Pixel, Tastatur-/Fokusbedienung und die Mobilmenü-Umschaltung.

Die erzeugte PDF hat eine Seite im Format 100 × 150 mm; PNG/JPEG haben jeweils 591 × 886 Pixel bei 150 dpi. Alle Dateien liegen unter 8 MB. PDF-Rendering und Desktop-/schmale Browseransichten wurden visuell geprüft. Das ist ein synthetischer Funktionstest, keine Aussage über die Vermessungsgenauigkeit eines echten Ortes.

## Ausführung

```sh
cd relief-studio/source
npm test
npm run test:studio
```

`test:studio` benötigt Python Playwright, Chromium und Pillow. `CHROMIUM_PATH` kann den Browserpfad überschreiben. Die neue Prüfung arbeitet mit dem vom echten Gate rekonstruierten HTML im Speicher; sie ersetzt keine Produktionsfunktion.

```sh
npm run test:network
```

Dieser getrennte, ausdrücklich netzabhängige Lauf prüft Live-LGL/3DBAG und den externen, gepinnten Manifold-Kernel. Ein lokaler Kernel kann mit `RELIEF_MANIFOLD_DIR` angegeben werden. Der bestehende vollständige 3D-Browserlauf bleibt über `RELIEF_BROWSER=1 node --test tests/official-browser.test.mjs` erreichbar und benötigt einen Browser mit normalen Navigations-/Modul-Worker-Rechten sowie externe Abhängigkeiten.

## Grenzen

In dieser Umgebung sind Browsernavigation und native Modul-Worker eingeschränkt. Der vollständige amtliche 3D-Browser-/STL-/3MF-Durchlauf sowie die Live-Dienste und der externe WASM-Union-Test wurden deshalb nicht als bestanden gezählt. Die vorhandenen offline ausführbaren Geometrie- und Export-Codeprüfungen sind Bestandteil der 446 bestandenen Tests. Ein Pages-Build ist kein Ersatz für die externen Integrationsprüfungen oder einen physischen Probedruck.

Maschinenlesbare Ergebnisse: `source/reports/cleanup-28.json`.
