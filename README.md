# Startkarte fürs Wall Panel

Eine Home-Assistant-Dashboard-Karte für den ersten Blick am Morgen. Oben steht, wann man losfahren muss, welche Tonne raus muss und wie spät es ist. Darunter folgen die Fahrzeiten der Pendelroute mit einer kleinen Verkehrskarte, das Wetter des Tages, der Stundenplan mit den nächsten Schulterminen, die KiTa, die Familientermine für heute und morgen, die Ladestände der Handys und die ganze Woche auf einen Blick.

![Vorschau mit Beispieldaten, hell](docs/vorschau.png)

![Vorschau mit Beispieldaten, dunkel](docs/vorschau-dunkel.png)

*Vorschau mit ausgedachten Beispieldaten. Personen, Termine und Strecken sind erfunden, die Verkehrskarte ist ein Platzhalter.*

Stand 0.4.27. Die Karte ist eine einzelne Datei ohne Build-Schritt. Geprüft ist sie mit nachgebildeten Home-Assistant-Daten (`npm test`) und als Bild im Browser, noch nicht an einer echten Installation.

Gelesen wird von links nach rechts: Das Wetter steht links, daneben Schule und KiTa. Aufbau, Kopfkarte und Farben sind dieselben wie in den anderen Wall-Panel-Karten. Grün heißt frei oder voll geladen, Gelb heißt Achtung, Rot heißt Stau oder bald leer, Blau steht nur für Regen.

## Passt immer auf den Bildschirm

Die Karte ist auf 1280 × 1024 entworfen. Sie misst die Fläche, die sie tatsächlich bekommt, und verkleinert oder vergrößert sich als Ganzes. Es wird nichts abgeschnitten, und es gibt keine Rollbalken.

## Einbinden

1. HACS → Benutzerdefinierte Repositories → `https://github.com/renespeaker/ha-start2-card`, Typ „Dashboard“, dann „ha-start2-card“ installieren.
2. Im Dashboard eine neue Ansicht vom Typ **Panel (1 Karte)** anlegen und diese Karte eintragen:

```yaml
type: custom:ha-start2-card
weather: weather.forecast_home
waste_calendar: calendar.abfall
waste_done: input_datetime.mull_draussen     # optional, Knopf „Steht draußen“ (Helfer „Datum“)
map_url: https://example.org/verkehrskarte   # optional, eingebettete Verkehrslage
weather_link: auto                          # Tipp auf Wetter: Ansicht mit der Wetterkarte
week_link: auto                             # Tipp auf „Diese Woche“: Kalender-Karte, Wochenansicht
route:
  buffer: 5
  variants:
    - name: Büro
      stops:
        - name: Zuhause
        - name: Schule
          info: Mia
          travel: sensor.fahrzeit_schule
          usual: 12
          arrive_by: "07:50"
          stay: 2
        - name: KiTa
          info: Ben
          travel: sensor.fahrzeit_kita
          usual: 7
          stay: 5
        - name: Büro
          travel: sensor.fahrzeit_buero
          usual: 18
    - name: Home-Office
      stops:
        - name: Zuhause
        - name: Schule
          travel: sensor.fahrzeit_schule
          usual: 12
          arrive_by: "07:50"
        - name: Zuhause
          travel: 12
school:
  name: Mia
  lessons: calendar.stundenplan
  dates: calendar.schultermine
kita:
  name: Ben
  calendar: calendar.kita
family:
  - entity: calendar.familie
    name: Familie
  - entity: calendar.alex
    name: Alex
countdown:                     # optional, ohne den Block sucht die Karte selbst
  words: [Karneval]            # weitere Wörter neben Ferien, Urlaub, Geburtstag
  items:                       # Anlässe, die in keinem Kalender stehen
    - name: Mias Geburtstag
      date: "19.01."           # jedes Jahr
    - name: Urlaub am Meer
      date: "2027-07-25"       # einmalig
      until: "2027-08-08"
batteries:
  - entity: sensor.handy_alex_akku
    name: Alex
  - entity: sensor.handy_sam_akku
    name: Sam
```

Alle Angaben sind freiwillig. Was fehlt, zeigt die Karte als kurzen Hinweis an der passenden Stelle an.

## Die Bereiche

**Kopfkarte.** „Losfahren um 07:30“ wird vom ersten Halt mit `arrive_by` rückwärts gerechnet, mit den aktuellen Fahrzeiten und dem Puffer `buffer` (Minuten, Standard 5). Ist die Zeit schon vorbei, steht dort „Jetzt losfahren“. An freien Tagen (laut Stundenplan keine Schule, ohne Stundenplan Samstag und Sonntag) fährt niemand: Dann steht dort „Guten Tag“ mit „Heute frei“, dem nächsten Familientermin und wann die Schule wieder beginnt, und der Pendelbereich heißt „Fahrzeiten jetzt“ ohne Ankunftszeiten. Das Zeichen ist grün, wenn die Strecke frei ist, gelb ab 3 Minuten Verzögerung und rot ab 10 Minuten oder wenn es zu spät ist. Rechts stehen die nächste Müllabfuhr (am Vortag „heute rausstellen“; am Abholtag ab 12 Uhr schon die nächste) sowie Datum und Uhrzeit. Ab `waste_reminder` (Standard 14:00) am Tag vor der Abholung wird die ganze Kopfkarte zur Erinnerung, etwa „Gelbe Tonne rausstellen“ mit Tonnen-Zeichen; `waste_reminder: false` schaltet das ab. Mit `waste_done`, einem Helfer vom Typ „Datum und/oder Uhrzeit“ (nur Datum), steht daneben der Knopf „Steht draußen“: Er schreibt das Abholdatum in den Helfer, die Erinnerung verschwindet, und rechts steht „Müll · steht draußen“, bis die Abholung vorbei ist. Eine Automation kann denselben Helfer setzen, etwa der Knopf einer Mitteilung auf dem Handy. Zurücknehmen geht im Müll-Fenster mit „Doch nicht draußen“. Ein Tipp auf die Müllabfuhr öffnet ein Fenster mit allen Abholungen der nächsten 90 Tage, jeweils mit einem Tonnen-Symbol (Weihnachtsbaum: Tannenbaum, Schadstoffe: Warndreieck, Sperrmüll: Lastwagen) in der Farbe der Sorte (Gelbe Tonne dunkelgelb, Bio und Weihnachtsbaum dunkelgrün, Papier dunkelblau, Restmüll schwarz, Sperrmüll und Schadstoffe rotorange, sonst grau); ein Tipp daneben oder auf ✕ schließt es, nach einer Minute geht es von selbst zu. Bei deutlichem Regen in den nächsten 12 Stunden steht in der Kopfkarte und beim Wetter der Hinweis `rain_hint` (Standard „Schirm, Jacke, Matschhose“): wenn eine Stunde mindestens `rain_min_mm` mm bringt (Standard 1), bei Starkregen, Hagel oder Gewitter, oder wenn Regen sehr sicher ist (ab 80 % und mindestens 0,5 mm). Nieselregen und unsichere Schauer lösen ihn nicht aus.

**Warnungen (NINA).** Mit der NINA-Integration erscheinen amtliche Warnungen automatisch (`warnings: auto`, oder eine Liste von `binary_sensor.…`, `warnings: false` = aus). Schwere und extreme Warnungen übernehmen die Kopfkarte mit Überschrift, Ende und Absender; leichtere stehen als Hinweis neben dem Titel. Ein Tipp auf die Warnung öffnet das Warnfenster mit dem Gebiet auf der Landkarte, wenn `ha-news-card` ab 0.6.0 installiert ist.

**Pendeln.** Für jeden Halt nach dem Start gibt es eine Kachel mit der Fahrzeit vom vorigen Halt, der Ankunftszeit und der Abweichung von der üblichen Fahrzeit `usual`. `travel` ist ein Sensor in Minuten (zum Beispiel aus der Waze-Integration) oder eine feste Zahl. Liefert der Sensor gerade nichts, nimmt die Karte den letzten Wert der letzten 6 Stunden („Stand HH:MM“) oder, falls es keinen gibt, die übliche Zeit („geschätzt“). In der Überschrift stehen Abfahrt, Gesamtdauer (alle Fahrten plus Aufenthalte `stay`) und Ankunft am letzten Halt, etwa „ab Zuhause 07:30 · gesamt 32 min · an Büro 08:02“. Mehrere Varianten (`variants`) erscheinen als Umschalter oben rechts, die Wahl merkt sich das Gerät. Mit `map_url` erscheint rechts eine schmale eingebettete Verkehrskarte (Platz für bis zu vier Kacheln daneben), darüber ein Hinweis „Strecke frei“, „teils zäh“ oder „Stau“ aus den Fahrzeiten. Ein Tipp auf die Karte springt zur Ansicht mit der Verkehrskarte (`custom:traffic-card`), zuerst im selben Dashboard, sonst in den anderen; `map_link: /dashboard-x/verkehr` legt das Ziel fest, `map_link: false` schaltet es ab.

**Sprünge.** Ein Tipp auf „Wetter heute“ springt zur Ansicht mit der Wetterkarte (`ha-weather-card`), ein Tipp auf „Diese Woche“ zur Ansicht mit der Kalender-Karte (`ha-cal-card`), dort gleich in die Wochenansicht (`?view=week`, ab ha-cal-card 0.2.5). Gesucht wird wie bei der Verkehrskarte; `weather_link` und `week_link` legen das Ziel fest (z. B. `/dashboard-x/kalender?view=week`), `false` schaltet den Sprung ab.

**Wetter.** Dieselben Zeichen und dieselbe Aussage wie die Wetterkarte (ha-weather-card): Temperatur, gefühlte Temperatur, ein Satz wie „Regen ab ca. 15 Uhr, bis dahin trocken“ und der Verlauf der nächsten Stunden mit Temperaturkurve, Regenbalken und Regenwahrscheinlichkeit. Der Regenhinweis erscheint, wenn es regnet oder in den nächsten 12 Stunden Regen kommt oder sehr wahrscheinlich ist.

**Schule und KiTa.** Ein gemeinsamer Block. Oben rechts steht „Heute 08:00 – 13:15“. Darunter steht der Stundenplan von heute als waagerechte Reihe; ist heute frei oder die Schule schon aus, steht dort der nächste Schultag („Morgen …“ oder etwa „Mo 21.12. …“), eine Kachel je Stunde, aus `school.lessons`, einem Kalender mit einem Termin je Schulstunde; Beschreibung oder Ort eines Termins erscheinen als Notiz, etwa „Turnbeutel“. Darunter steht unter „Als Nächstes“ in zwei Spalten eine Liste aus morgen (Schulzeit), den Schulterminen aus `school.dates` (innerhalb von `school.days` Tagen, Standard 28) und den KiTa-Terminen aus `kita.calendar` (innerhalb von `kita.days` Tagen, Standard 21), nach Datum sortiert, insgesamt `school.max` Einträge (Standard 8). Jede Zeile sagt, ob sie zur Schule oder zur KiTa gehört. Bei KiTa-Terminen von heute erscheint die Beschreibung als Hinweis, etwa „bis 09:00 da sein“. Der feste Tagesablauf der KiTa (Freispiel, Mittagessen, Ruhezeit …) bleibt draußen: Termine mit Uhrzeit, die sich wiederholen oder an mindestens drei Tagen gleich heißen, werden ausgeblendet (`kita.routine: false` schaltet das ab). Weitere Termine blendet `kita.hide` aus, eine Liste von Wörtern im Titel, etwa `hide: [Frühstück]`.

**Darauf freuen wir uns (Countdown).** Bis zu drei Kacheln mit den Tagen bis zu Ferien, Urlaub und Geburtstagen, der nächste Anlass links. Ab 14 Tagen vorher wird die Kachel gelb; die nächste sagt dann „noch 12-mal schlafen“, mit einem Punkt je Nacht; am Tag selbst steht dort „Heute: …“, während Ferien und Urlaub laufen „Jetzt: …“ mit dem letzten Tag. Mit `countdown: auto` (Standard) sucht die Karte ein Jahr voraus in den `family`-Kalendern und in `school.dates` nach Terminen, deren Titel ein Wort enthält, das auf „Ferien“, „Urlaub“ oder „Geburtstag“ endet („Osterferien“ ja, „Ferienbetreuung“ nein); Erledigungen wie „Geschenk …“ oder „Urlaub buchen“ zählen nicht. Ein Block `countdown` ergänzt Wörter (`words`) und feste Einträge (`items` mit `name`, `date` und bei Bedarf `until`), `calendars` ersetzt die durchsuchten Kalender, `max` begrenzt die Kacheln. Ohne Anlass bleibt der Bereich weg, `countdown: false` schaltet ihn ab. Stehen Countdown und die Zeile mit Akkus oder Einkauf gleichzeitig da, zeigt der Schulblock 6 statt 8 Termine.

**Familie.** Termine aus allen `family`-Kalendern für heute und morgen, jeweils mit dem Namen des Kalenders.

**Akkus.** Erscheinen nur, wenn ein Gerät unter 20 % ist, und zeigen dann nur diese Geräte. Geräte ohne Wert (etwa gerade nicht erreichbar) bleiben aus (`batteries_always: true` zeigt immer alle). Unter 50 % gelb, unter 20 % rot mit dem Hinweis „… laden“.

**Einkauf.** Erscheint nur, wenn etwas auf der Einkaufsliste steht, etwa aus der Bring!-Integration, und zeigt dann die offenen Einträge. `shopping: auto` (Standard) sucht die To-do-Liste selbst (Integration Bring! oder Name mit Einkauf, Bring oder Shopping), `shopping: todo.x` legt sie fest, `shopping: false` schaltet sie ab. Sind Akkus und Einkauf beide ausgeblendet, bekommt der Schulblock den Platz.

**Diese Woche.** Montag bis Sonntag mit den Schulzeiten aus dem Stundenplan, ganztägigen Schulterminen wie Ferien und dem ersten Termin aus Familie, KiTa oder Schule.

## Weitere Angaben

| Angabe | Standard | Bedeutung |
| --- | --- | --- |
| `theme` | `light` | `light`, `dark` oder `auto` (folgt Home Assistant) |
| `height` | Bildschirmhöhe ohne Kopfleiste | Höhe der Karte |
| `sun` | `sun.sun` | Für Mond statt Sonne in der Nacht |
| `waste_done` | – | Helfer `input_datetime` (nur Datum) für „Steht draußen“ |
| `waste` | – | Liste von Müll-Sensoren (`entity`, `name`), falls es keinen Kalender gibt |
| `route.title` | „Pendeln heute“ | Überschrift der Pendelzeile |

## Entwickeln

```sh
npm install
npm test                                   # Tests mit nachgebildetem Home Assistant
NODE_PATH=$(npm root -g) node test/preview.mjs   # Vorschaubilder neu erzeugen (Playwright)
```
