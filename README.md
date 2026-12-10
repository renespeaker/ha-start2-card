# ha-start2-card

Eine Home-Assistant-Dashboard-Karte, die das Wandpanel (1280 × 1024, quer) mit der Startseite füllt: Uhr und Wetter, Haustür-Kamera mit „Tür öffnen“, Rollläden, Ladestände, Familien- und Schulkalender für heute und morgen und die Einkaufsliste.

Stand 0.1.0: heller Modus als Standard, dunkel per Einstellung. Die Karte ist eine einzelne Datei ohne Build-Schritt. Getestet ist sie bisher nur mit nachgebildeten Home-Assistant-Daten (`npm test`), noch nicht an einer echten Installation.

## Einbinden

1. HACS → Benutzerdefinierte Repositories → `https://github.com/renespeaker/ha-start2-card`, Typ „Dashboard“, dann „Start 2 Card“ installieren.
2. Im Dashboard eine neue Ansicht vom Typ **Panel (1 Karte)** anlegen und diese Karte eintragen:

```yaml
type: custom:ha-start2-card
camera: camera.haustuer
door_button: button.tuer_oeffnen
night_button: button.nachtsicht
persons:
  - entity: person.anna
    key: A
    color: "#6CB6FF"
covers:
  - entity: cover.erdgeschoss
    name: Erdgeschoss
batteries:
  - entity: sensor.handy_anna_batterie
    name: Handy
    key: A
    color: "#6CB6FF"
calendars:
  - entity: calendar.familie
    key: F
    color: "#B8C2CC"
    name: Familie
shopping: todo.einkauf
```

Die Entitätsnamen sind Platzhalter. Ohne Angaben zeigt die Karte nur Uhr, Wetter und einen leeren Kalender; jeder Block erscheint erst, wenn seine Entitäten eingetragen sind.

## Bedienung

- **Tür öffnen** braucht zwei Tipper innerhalb von vier Sekunden, damit die Tür nicht versehentlich aufgeht.
- Die Pfeile neben den Rollläden fahren hoch und runter.
- „Ganze Liste öffnen“ springt zur Einkaufsliste (`/todo`).

## Einstellungen

Alle Angaben sind freiwillig.

| Schlüssel | Bedeutung | Voreinstellung |
|---|---|---|
| `theme` | `light`, `dark` oder `auto` (folgt Home Assistant) | `light` |
| `height` | Höhe der Karte als CSS-Wert | Fensterhöhe minus Kopfleiste |
| `weather` | Wetter-Entität | `weather.forecast_home` |
| `persons` | Liste aus `entity`, `key`, `color`, `name` | leer |
| `camera`, `camera_name` | Kamera und ihr Name | leer, Haustür |
| `door_button`, `night_button` | Tasten für Türöffner und Nachtsicht; leer blendet die Taste aus | leer |
| `covers` | Liste aus `entity`, `name` | leer |
| `batteries` | Liste aus `entity`, `name`, `key`, `color` | leer |
| `calendars` | Liste aus `entity`, `key`, `color`, `name` (Name erscheint in der Legende) | leer |
| `calendar_title` | Überschrift über dem Kalender | `Termine` |
| `days` | Anzahl Tage im Kalender (1 bis 4) | `2` |
| `shopping`, `shopping_path`, `shopping_max` | To-do-Liste, Sprungziel, angezeigte Einträge | leer, `/todo`, `5` |
| `waste` | Liste aus `entity`, `name`; zeigt den Zustand je Sensor | leer, Block ausgeblendet |
| `events` | Liste aus `entity`, `name`; zeigt, wann sich die Entität zuletzt geändert hat | leer, Block ausgeblendet |
| `travel` | Liste aus `entity`, `name`; zeigt Zustand und Einheit | leer, Block ausgeblendet |
| `traffic_path` | Sprungziel „Lagebild öffnen“ | leer |

Beispiel für die rechte Spalte (die Entitätsnamen sind Platzhalter, bitte durch die eigenen ersetzen):

```yaml
type: custom:ha-start2-card
waste:
  - entity: sensor.gelbe_tonne
    name: Gelbe Tonne
  - entity: sensor.restmuell
    name: Restmüll
events:
  - entity: binary_sensor.bewegung_garage
    name: Bewegung Garage
travel:
  - entity: sensor.fahrzeit_zentrum
    name: Zentrum
traffic_path: /lovelace/verkehr
```

## Bekannte Grenzen

- Das Kamerabild kommt als MJPEG-Stream von Home Assistant (`camera_proxy_stream`), nicht über WebRTC. Es kann dadurch etwas träger sein.
- Für Müllabfuhr, „Rund ums Haus“ und Fahrzeiten müssen passende Sensoren vorhanden sein; die Karte legt keine an.

## Entwicklung

```
npm install
npm test
```
