# Relief Studio — vollständige Kartenvorschau (28-preview-1)

Stand: 22. November 2026. Basis: `1a52122e4c36ffcfd869f0ee93d4774fe2ca4394`.
Änderungen ausschließlich unter `relief-studio/`.

## Änderungen

- **Kartendaten erneut abrufen:** Die bestehende Checkbox steht direkt unter dem Ladebutton im Schritt „Ort“. Kein aufzuklappender Bereich mehr. Die vorhandene Cache-Umgehung beim nächsten Laden bleibt unverändert.
- **Vollständige Kartenvorschau:** Der Fehler wurde in der echten rekonstruierten Anwendung reproduziert: Die relativ positionierte Kartenansicht war höher als der sichtbare Bühnenrahmen. Sie ist nun am Rahmen verankert. Die Berechnung verwendet dessen tatsächliche Innenmaße und CSS-Abstände statt fester Schätzwerte. Fenstergröße, Hinweisleiste und ein-/ausgeklappte Seitenleiste werden berücksichtigt. Geografische Auswahl, Seitenverhältnis und Straßenstärken bleiben unverändert.
- **Posterebenen:** Überschrift und globale Schalter für Gebäudegrundrisse/Wahrzeichennamen sind ausgeblendet. Beide Ebenen sind im Postermodus immer aktiv, auch nach Import älterer Projekte mit ausgeschalteten Ebenen und beim Wechsel vom 3D-Modus zum Poster. Die Regeln für verfügbare Daten, individuelle Marker und überlappende Beschriftungen bleiben bestehen; fehlende Ortsdaten werden nicht erfunden.

## Integration

Das prüfsummengesicherte `upgrade28-preview.json` wird in der PIN-Vorschau und in der Quellcode-Vorbereitung identisch angewandt. Frühere UI-Anhänge werden nur bei exakt bekannter Prüfsumme migriert. Die Testfixture `studio-simple-v2.mjs` ist der unveränderte bisher veröffentlichte Modulstand (Git-Blob `adcd7d08c631995ed0960598c0e8f28c3072d3f9`). Cache-Version: `28-preview-1`.

## Ausgeführte Prüfungen

| Prüfung | Ergebnis |
| --- | --- |
| Lokale Code-/Regressionstests (`env -u CI -u RELIEF_BROWSER npm test`) | 455 bestanden, 0 fehlgeschlagen, 3 externe Tests übersprungen |
| Bestehende UI-Komponentenprüfungen | 48/48 bestanden |
| Bestehende echte Poster-App-Prüfungen einschließlich PDF/PNG/JPEG | 38/38 bestanden |
| Neue echte Vorschau-/Ebenenprüfungen | 63/63 bestanden, keine unbehandelten JavaScript-Fehler |
| Frische Quellcode-Kopie: Vorbereitung zweimal | Erfolgreich; zweiter Lauf 0 Änderungen |
| Frische Kopie: neue Code-/Browserprüfungen | 9/9 und 63/63 bestanden |
| Abgleich rekonstruierte PIN-Vorschau / Quellcode | 10 Dateien byteidentisch |

Die neuen Browserprüfungen verwenden synthetische Karten mit farbigen Prüfgebäuden in allen vier Ecken. Geprüft werden sowohl die sichtbaren Elementgrenzen als auch die tatsächlich gezeichneten Eckpixel, unveränderte geografische Grenzen, hohe/breite/quadratische Ausschnitte, Projekt-Roundtrip, dauerhaft aktive Ebenen und ein echter PNG-Download. Fensterbreiten 390 bis 2560 Pixel; zusätzlich die echte Touch-Oberfläche im Hoch- und Querformat. Desktop-/Mobilansichten wurden visuell kontrolliert.

**Prüfgrenze:** Ein erster Lauf mit dem in dieser Umgebung gesetzten CI-Flag startete zusätzlich den bestehenden amtlichen 3D-Browsertest. Dieser scheiterte bereits beim erforderlichen `npm install playwright@1.57.0` (Paketdownload), bevor seine fachlichen Tests liefen. Der anschließende lokale Lauf nutzt die vorhandenen Skip-Bedingungen für die drei externen Integrationen; keine Assertion wurde dafür entfernt. Live-Kartenanbieter, externer WASM-Kernel und vollständiger amtlicher STL/3MF-Browserlauf werden nicht als bestanden behauptet. Die Änderungen betreffen die Posteroberfläche und ihre Einstellungen, nicht die 3D-Geometrie.

Neue Prüfung: `cd relief-studio/source && npm run test:preview`.
Ergebnisse: `source/reports/preview-fix-28.json`.
