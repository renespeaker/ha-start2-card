# Startseite fürs Wall Panel

Eine Home-Assistant-Dashboard-Karte, die ein Wandpanel mit der Startseite füllt: Uhr, Wetter und die nächste Müllabfuhr im Kopf, Tagesverlauf aller Familienmitglieder, Pendelroute mit Abfahrtszeit, Wetter, Haustür-Kamera mit Türöffner, Rollläden, Ladestände, Meldungen ums Haus, Termine von morgen und die Einkaufsliste.

![Vorschau mit Beispieldaten, hell](docs/vorschau.png)

![Vorschau mit Beispieldaten, dunkel](docs/vorschau-dunkel.png)

*Vorschau mit ausgedachten Beispieldaten (Personen, Termine und Strecken erfunden, Kamerabild als Platzhalter).*

Stand 0.3.0. Die Karte ist eine einzelne Datei ohne Build-Schritt. Geprüft ist sie mit nachgebildeten Home-Assistant-Daten (`npm test`) und als Bild im Browser, noch nicht an einer echten Installation.

## Passt immer auf den Bildschirm

Die Karte ist auf 1280 × 1024 entworfen. Sie misst die Fläche, die sie tatsächlich bekommt, und verkleinert oder vergrößert sich als Ganzes passend dazu. Es wird nichts abgeschnitten und es gibt keine Rollbalken, auch wenn Kopf- und Seitenleiste von Home Assistant sichtbar sind.

## Einbinden

1. HACS → Benutzerdefinierte Repositories → `https://github.com/renespeaker/ha-start2-card`, Typ „Dashboard“, dann „ha-start2-card“ installieren.
2. Im Dashboard eine neue Ansicht vom Typ **Panel (1 Karte)** anlegen und diese Karte eintragen:

```yaml
type: custom:ha-start2-card
camera: camera.haustuer
door_button: button.tuer_oeffnen
persons:
  - entity: person.alex
    key: A
    color: "#6CB6FF"
calendars:
  - entity: calendar.alex
    key: A
    color: "#6CB6FF"
    name: Alex
shopping: todo.einkauf
```

Die Entitätsnamen sind Platzhalter. Jeder Block erscheint erst, wenn seine Entitäten eingetragen sind; fehlt eine eingetragene Entität, steht dort „nicht gefunden“.

## Bedienung

- **Tür öffnen** braucht zwei Tipper innerhalb von vier Sekunden, damit die Tür nicht versehentlich aufgeht.
- Die Pfeile neben den Rollläden fahren hoch und runter.
- Die Tasten über der Pendelroute schalten zwischen den Varianten um; die Wahl bleibt am Gerät gespeichert.
- „Ganze Liste öffnen“ springt zur eingestellten Seite der Einkaufsliste.

## Einstellungen

Alle Angaben sind freiwillig.

| Schlüssel | Bedeutung | Voreinstellung |
|---|---|---|
| `theme` | `light`, `dark` oder `auto` (folgt Home Assistant) | `light` |
| `height` | Höhe der Karte als CSS-Wert | Fensterhöhe minus Kopfleiste |
| `weather`, `sun` | Wetter- und Sonnen-Entität | `weather.forecast_home`, `sun.sun` |
| `persons` | Liste aus `entity`, `key`, `color`, `name` | leer |
| `home_status` | Liste aus `entity`, `name`; Tür- und Fenstersensoren, „an“ zählt als offen | leer |
| `camera`, `camera_name` | Kamera und ihr Name | leer, Haustür |
| `door_button`, `night_button` | Tasten für Türöffner und Nachtsicht | leer |
| `covers`, `cover_note` | Liste aus `entity`, `name`; freier Hinweistext darunter | leer |
| `batteries` | Liste aus `entity`, `name`, `key`, `color`; für Handys ebenso wie für den Hausspeicher | leer |
| `calendars` | Liste aus `entity`, `key`, `color`, `name` | leer |
| `lanes` | Zeilen im Tagesverlauf: Liste aus `key`, `name`, `color`. Ein Termin landet in der Zeile mit dem `key` seines Kalenders | je Kalender mit `name` eine Zeile |
| `day_start`, `day_end` | Stunden, die der Tagesverlauf zeigt | `6`, `22` |
| `route` | Pendelroute, siehe unten | leer |
| `shopping`, `shopping_path`, `shopping_max` | To-do-Liste, Sprungziel, angezeigte Einträge | leer, `/todo`, `8` |
| `waste_calendar` | Kalender der Müllabfuhr; die Karte liest daraus die nächsten Abholungen | leer |
| `waste` | Liste aus `entity`, `name`; Sensoren je Tonne, wenn es keinen Kalender gibt | leer |
| `events` | Liste aus `entity`, `name`; zeigt, wann sich die Entität zuletzt geändert hat | leer |

Ganztägige Termine von heute stehen als Hinweis neben der Überschrift des Tagesverlaufs. Termine aus Kalendern, deren `key` zu keiner Zeile gehört, erscheinen nur in der Liste „Morgen“.

## Müllabfuhr im Kopf

Die nächste Abholung steht oben neben dem Wetter. Am Tag vor der Abholung ist das Feld gelb und zeigt „heute Abend rausstellen“, am Abholtag ist es rot. Fallen mehrere Tonnen auf denselben Tag, stehen sie zusammen.

Am einfachsten ist `waste_calendar`: Die Integration „Waste Collection Schedule“ legt je Quelle einen Kalender an, dessen Einträge die Tonnen sind. Ohne Kalender gehen Sensoren unter `waste`; die Karte erkennt die Tage aus dem Attribut `daysTo`, einer Zahl, einem Datum oder Text wie „morgen“ und „in 5 Tagen“.

## Pendelroute

```yaml
route:
  title: Pendelroute heute
  buffer: 5
  variants:
    - name: Home-Office
      stops:
        - name: Zuhause
          info: Start
        - name: Sporthalle
          info: bis 07:50
          travel: sensor.fahrzeit_zuhause_sporthalle
          usual: 12
          arrive_by: "07:50"
          stay: 3
        - name: Bäcker
          travel: sensor.fahrzeit_sporthalle_baecker
          usual: 15
          stay: 5
        - name: Zuhause
          info: Home-Office
          travel: 20
    - name: Büro
      stops:
        - name: Zuhause
        - name: Büro
          travel: sensor.fahrzeit_zuhause_buero
```

Je Halt (außer dem ersten):

- `travel`: Fahrzeit vom vorigen Halt in Minuten, entweder ein Sensor (zum Beispiel aus der Integration „Waze Travel Time“) oder eine feste Zahl.
- `usual`: übliche Fahrzeit. Liegt der Sensor darüber, zeigt die Karte die Verzögerung und färbt die Strecke gelb (ab 3 Minuten) oder rot (ab 10 Minuten).
- `stay`: Aufenthalt am Halt in Minuten.
- `arrive_by`: späteste Ankunft. Der erste Halt mit dieser Angabe bestimmt die Abfahrt: Ankunftszeit minus Fahrzeiten minus `buffer` (Voreinstellung 5 Minuten).

Ist die Abfahrtszeit vorbei, zeigt die Karte „Jetzt losfahren“ und rechnet ab sofort. Ist der Termin für heute vorbei, zeigt sie den Plan für morgen. Liefert ein Sensor keinen Wert, steht „Fahrzeit fehlt“ statt einer Abfahrtszeit.

## Bekannte Grenzen

- Das Kamerabild kommt als MJPEG-Stream von Home Assistant (`camera_proxy_stream`), nicht über WebRTC. Es kann dadurch etwas träger sein.
- Überschneiden sich zwei Termine in derselben Zeile des Tagesverlaufs, liegen sie übereinander.
- Die Karte legt keine Sensoren an. Für die Fahrzeiten der Pendelroute müssen passende Sensoren vorhanden sein oder feste Minuten eingetragen werden.

## Entwicklung

```
npm install
npm test
node test/preview.mjs   # Vorschaubilder in docs/ (braucht Playwright)
```
