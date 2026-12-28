# Dubeats: online stellen und aufs iPhone bringen

Kosten: keine. Du brauchst nur ein kostenloses GitHub-Konto.
Deine Musik wird dabei nicht hochgeladen, nur die App selbst.

## Teil 1: App online stellen (GitHub Pages)

1. Entpacke `dubeats.zip`. Am Computer per Doppelklick, am iPhone in der Dateien-App durch Antippen.
2. Öffne https://github.com und melde dich an, oder lege mit „Sign up“ ein Konto an.
3. Öffne https://github.com/new, um ein neues Repository (einen Projektordner) anzulegen.
   - Repository name: `dubeats`
   - Wähle „Public“. Nur dann ist die Veröffentlichung kostenlos.
   - Tippe auf „Create repository“.
4. Tippe auf der neuen Seite auf den Link „uploading an existing file“.
5. Wähle alle Dateien AUS dem entpackten Ordner aus, nicht den Ordner selbst. `index.html` muss direkt oben liegen.
6. Tippe unten auf „Commit changes“ und warte, bis die Dateiliste erscheint.
7. Öffne im Repository oben „Settings“ (am iPhone eventuell im Menü mit den drei Punkten), dann links „Pages“.
8. Wähle unter „Build and deployment“ bei „Source“ den Eintrag „Deploy from a branch“.
9. Wähle bei „Branch“ den Eintrag `main`, daneben `/ (root)`, und tippe auf „Save“.
10. Warte ein paar Minuten und lade die Seite neu. Oben steht dann deine Adresse:
    `https://DEIN-NAME.github.io/dubeats/`

HTTPS ist bei dieser Adresse automatisch dabei.

## Teil 2: App aufs iPhone

1. Öffne deine Adresse in Safari.
2. Tippe auf „Teilen“ (Quadrat mit Pfeil nach oben). In neueren iOS-Versionen liegt es eventuell hinter den drei Punkten.
3. Tippe auf „Zum Home-Bildschirm“. Fehlt der Eintrag, scrolle nach unten oder tippe auf „Mehr“.
4. Falls ein Schalter „Als Web-App öffnen“ erscheint, lass ihn eingeschaltet. Tippe auf „Hinzufügen“.
5. Starte Dubeats ab jetzt immer über das Symbol auf dem Home-Bildschirm.

## Teil 3: Musik importieren

1. Lege deine Dateien in der Dateien-App ab, zum Beispiel über iCloud Drive oder AirDrop.
   Bei Dateien mit Wolkensymbol tippe zuerst auf die Wolke, um sie zu laden.
2. Öffne Dubeats über den Home-Bildschirm und tippe auf „Musik importieren“.
3. Tippe in der Dateiauswahl auf das Menü mit den drei Punkten, dann auf „Auswählen“, markiere mehrere Songs und tippe auf „Öffnen“.
4. Lass die App während des Imports geöffnet.

Wichtig: Importiere erst NACH dem Hinzufügen zum Home-Bildschirm. Safari und die App haben getrennte Speicher.

## Musik online finden

1. Tippe unten auf „Suche“ und oben auf „Online“.
2. Gib einen Titel oder Künstler ein und tippe auf einen Treffer.
3. Tippe auf einen Song, um reinzuhören, oder auf den Pfeil, um ihn zu speichern. Danach läuft er auch offline.

Speichern lassen sich die Treffer unter „Zum Speichern“. Tippst du auf einen großen Künstler, hörst du etwa 30 Sekunden lange Hörproben von Apple. „Ganze Songs“ laufen bei Audius nur mit Internet.

### Radio

Tippe unter „Suche“ auf „Radio“ und wähle eine Musikrichtung, zum Beispiel Deutschrap. Mit dem Herz merkst du dir Lieblingssender. Radio braucht Internet.

### Bandcamp, SoundCloud und Künstler-Websites

1. Suche unter „Online“ nach dem Künstler und scrolle zu „Auch hier suchen“.
2. Öffne die Seite und lade den Song dort über den offiziellen Download-Knopf als MP3 herunter.
3. Tippe in Dubeats auf „Musik importieren“ und wähle die Datei unter „Downloads“ aus. ZIP-Dateien gehen direkt.

## Gut zu wissen

- Löschst du das App-Symbol, löscht iOS auch die importierte Musik. Behalte deine Originaldateien.
- Sichere Playlists und Favoriten ab und zu über Start > Einstellungen > Backup exportieren.
- Songs mit Kopierschutz (alte iTunes-Käufe `.m4p`, Apple Music) lassen sich nicht abspielen.

## App später ändern

1. Ersetze die Datei im Repository („Add file“ > „Upload files“).
2. Erhöhe in `sw.js` die Nummer bei `VERSION`, zum Beispiel von `1.4.0` auf `1.4.1`.
3. Beim nächsten Öffnen erscheint in der App der Hinweis „Aktualisieren“.

## Wenn etwas nicht klappt

| Problem | Lösung |
| --- | --- |
| Seite zeigt „404“ | Ein paar Minuten warten. Liegt `index.html` direkt im Repository und nicht in einem Unterordner? |
| Seite bleibt leer | Prüfen, ob wirklich alle Dateien hochgeladen sind. |
| Importierte Songs fehlen | Sie wurden in Safari importiert. In der App vom Home-Bildschirm noch einmal importieren. |
| Datei wird abgelehnt | Die App nennt den Grund. Meist ist sie kopiergeschützt oder noch nicht aus iCloud geladen. |
