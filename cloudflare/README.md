# Kursfenster Web · Cloudflare Workers Free

Eine private Web-App für iPhone und Android. Kurse werden über den VeniceBeach-Webzugang
geplant. Ein Cloudflare-Cron-Trigger prüft jede Minute fällige Pläne. Dadurch kann die
Anmeldung auch bei gesperrtem oder ausgeschaltetem Handy laufen. Der Nutzer muss die
Seite zum Buchungszeitpunkt nicht geöffnet haben.

**Web 0.1.3:** Der VeniceBeach-Abruf verwendet den von Workers unterstützten Modus
`redirect: manual` und ruft die native Fetch-Funktion über einen Wrapper auf. Der
frühere Modus `error` und der Aufruf als gespeicherte Objektmethode wurden von Workers
bereits vor dem Versand mit einer Ausnahme abgelehnt. Das erschien fälschlich als
Nichterreichbarkeit. Weiterleitungen werden
weiterhin abgelehnt; Zugangsdaten werden nicht an ein Weiterleitungsziel geschickt.
Die Verbindung ist zusätzlich mit der tatsächlichen Workers-Fetch-Implementierung getestet.

Seit Web 0.1.2 werden fehlende Datenbanktabellen und eine fehlende D1-Verknüpfung beim
Anmelden verständlich gemeldet. Die Tabelleneinrichtung lässt sich wiederholen, ohne
vorhandene Zugangsdaten, Pläne oder übertragene Buchungsmarkierungen zurückzusetzen.
Der Worker-Name entspricht `vb-auto-kurs-login`. Im Dashboard gesetzte Laufzeitvariablen
bleiben bei Deployments erhalten. Fehlende oder zu kurze Schlüssel werden ohne ihren Wert benannt.

Cloudflare hat die Erstbereitstellung bestätigt. Die Einrichtung der Laufzeit-Secrets,
der vollständige Test mit dem eigenen VeniceBeach-Webzugang und ein produktiver
Buchungstest stehen noch aus. Diese Entwicklungsumgebung kann den Live-Dienst wegen
ihrer Netzwerkfreigaben nicht direkt prüfen. Es wurden hier keine echten Kurse gebucht.

## Zuerst: kostenloses Konto

1. [Cloudflare-Konto erstellen](https://dash.cloudflare.com/sign-up) und E-Mail bestätigen.
2. **Workers Free** verwenden. Eine eigene Domain ist nicht erforderlich; die App erhält
   eine HTTPS-Adresse unter `workers.dev`.
3. Keine Zugangsdaten oder API-Schlüssel in GitHub oder im Chat hinterlegen.

## Im Browser einrichten (empfohlen)

[Kursfenster auf Cloudflare einrichten](https://deploy.workers.cloudflare.com/?url=https%3A%2F%2Fgithub.com%2FWiresheep%2FVB_auto_kurs_login%2Ftree%2Fmain%2Fcloudflare)

1. Den Link öffnen und im eigenen Cloudflare-Konto anmelden. GitHub verbinden, wenn
   Cloudflare danach fragt.
2. Für die neue Projektkopie einen freien Namen wie **kursfenster-web** verwenden.
   Cloudflare kopiert nur diesen Web-App-Unterordner in ein neues Repository; Android
   und der Swift-Port bleiben im bisherigen Projekt. Spätere Änderungen am ursprünglichen
   Projekt werden dadurch nicht automatisch in die neue Kopie übernommen.
3. Die vorgeschlagene **D1-Datenbank** neu anlegen lassen und beim **Free-Tarif** bleiben.
   Die Ressourcen-ID wird vom Einrichtungsdialog in die Projektkopie eingetragen.
4. Die privaten Werte im Cloudflare-Dialog eingeben und im Passwortmanager aufbewahren:
   **OWNER_PASSWORD** ist dein neuer Kursfenster-Zugangscode mit mindestens 20 Zeichen.
   **APP_SECRET** ist ein anderer zufälliger Schlüssel mit mindestens 32, empfohlen
   64 Zeichen, den der Passwortmanager erzeugt. Die Beispiel-Datei enthält nur leere
   Felder; keine echten Werte in GitHub eintragen.
5. Build-Befehl **npm ci && npm run build**, Deploy-Befehl **npm run deploy** verwenden und
   **Deploy / Bereitstellen** bestätigen. Falls ein Stammverzeichnis gefragt wird:
   Bei der reinen Web-App-Kopie liegt `package.json` direkt im Stammverzeichnis.
   Bei einer Verbindung zum ursprünglichen Repository `VB_auto_kurs_login` stattdessen
   **cloudflare** als Stammverzeichnis eintragen. Node.js 24 ist über
   `.node-version` festgelegt. Der Deploy-Befehl legt zuerst die Datenbanktabellen an.
6. Nach erfolgreichem Deployment die ausgegebene **workers.dev**-Adresse öffnen.
   Erst dort den Kursfenster-Code eingeben und den VeniceBeach-Webzugang verbinden.

Falls Cloudflare die beiden Secrets nicht im Einrichtungsdialog anbietet, vor der
Verwendung im Worker unter **Settings → Variables and Secrets → Add → Secret**
setzen und speichern/veröffentlichen. Ohne gültige Secrets bleibt die API gesperrt.
Der Verschlüsselungsschlüssel darf bei späteren Updates nicht neu erzeugt werden.

Bei **„Die Cloudflare-Einrichtung ist noch nicht abgeschlossen“** nennt Web 0.1.1
zusätzlich den betroffenen Schlüssel: **fehlt im laufenden Worker** oder **ist zu kurz**.
Unter **Workers & Pages → vb-auto-kurs-login → Settings → Variables and Secrets**
die Namen exakt prüfen, als Secret mit den oben angegebenen Mindestlängen speichern
und veröffentlichen. Reine Build-Variablen stehen dem laufenden Worker nicht zur Verfügung.
Es müssen keine Werte zur Diagnose weitergegeben werden. `keep_vars: true` erhält
auch im Dashboard gesetzte Textvariablen bei späteren Deployments; für Passwörter und
Schlüssel weiterhin den Typ **Secret** verwenden.

Dieser Browserweg folgt Cloudflares
[Deploy-to-Cloudflare-Verfahren](https://developers.cloudflare.com/workers/platform/deploy-buttons/).
Der Link und die Projektvorbereitung sind vorhanden; die Einrichtung im persönlichen
Cloudflare-Konto ist noch nicht durchlaufen und der produktive Dienst noch nicht geprüft.

### Build findet keine Dateien oder Abhängigkeiten

Zeigt das Protokoll `No dependencies detected` und anschließend
`Could not detect a directory containing static files`, wird der Ordner mit der
Web-App nicht erkannt. Im Cloudflare-Worker unter **Settings → Build** diese Werte
kontrollieren und speichern:

| Einstellung | Ursprüngliches Repository `VB_auto_kurs_login` | Reine Web-App-Kopie |
| --- | --- | --- |
| Root directory / Stammverzeichnis | `cloudflare` | leer bzw. `/` |
| Build command | `npm ci && npm run build` | `npm ci && npm run build` |
| Deploy command | `npm run deploy` | `npm run deploy` |

Entscheidend ist der Ordner, in dem **package.json und wrangler.jsonc nebeneinander**
liegen. Danach den Build erneut starten; gespeicherte Build-Einstellungen werden
beim erneuten Versuch übernommen. `npx wrangler deploy` als alleiniger Standardbefehl
ersetzt nicht unseren Deploy-Befehl mit Datenbankmigration.

Eine manuelle Verbindung des ursprünglichen Repositorys erzeugt die D1-Datenbank
nicht über den Vorlagen-Dialog. Das lässt sich ebenfalls im Browser einrichten:

1. In Cloudflare **D1 → Create database / Datenbank erstellen** öffnen und eine
   Datenbank mit dem Namen **kursfenster** erstellen, sofern noch keine vorhanden ist.
2. Auf der Übersichtsseite der Datenbank die **Database ID / Datenbank-ID** kopieren.
   Sie ist kein Passwort.
3. Diese ID in `cloudflare/wrangler.jsonc` bei `database_id` anstelle des Platzhalters
   `00000000-0000-0000-0000-000000000000` eintragen. Der Bindingname bleibt **DB**.
4. Mit den obigen Build-Einstellungen neu bereitstellen. Unser Deploy-Befehl wendet
   die Tabellenmigration an, bevor der Worker veröffentlicht wird.

Der in **Settings → Build** verwendete Cloudflare-API-Token benötigt für die Migration
die Kontoberechtigung **D1 → Edit / Bearbeiten**. Die beiden App-Secrets gehören unter
**Settings → Variables and Secrets** in die Laufzeit; reine Build-Variablen ersetzen sie nicht.

### Zugangscode wird mit einem Datenbankfehler abgelehnt

Nach dem Hinterlegen beider Laufzeit-Secrets benötigt bereits die Kursfenster-Anmeldung
die Tabellen `login_limits` und `sessions`. Eine leere D1-Datenbank verursachte vor
Web 0.1.2 nur die allgemeine Meldung „Die Aktion konnte nicht abgeschlossen werden“.
Web 0.1.2 unterscheidet fehlende Tabellen von einer fehlenden Verknüpfung **DB**.

Unter **Settings → Build** muss der Deploy-Befehl **npm run deploy** lauten. Dieser
führt die Migration aus und bricht bei einem Fehler vor der Veröffentlichung ab.
Der alleinige Befehl `npx wrangler deploy` legt keine D1-Tabellen an.
Nach dem Speichern der Build-Einstellung erneut bereitstellen.

Alternativ lässt sich eine bereits vorhandene D1-Datenbank im Browser initialisieren:
unter **D1 → kursfenster → Console** den vollständigen Inhalt von
[0001_initial.sql](migrations/0001_initial.sql) einfügen und ausführen.
Diese Datei verwendet `IF NOT EXISTS` und überschreibt keine bestehenden Zeilen.
Anschließend kann auch die reguläre Wrangler-Migration noch ausgeführt werden.

[Cloudflare: Build-Einstellungen](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)

## Alternativ: mit einem Computer einrichten

Diese Variante benötigt **Node.js 24** und dieses GitHub-Projekt. Danach lässt sich
Kursfenster vollständig auf dem iPhone bedienen. Die Kontofreigabe erfolgt im Browser
über Wrangler; kein Cloudflare-Passwort wird an die App weitergegeben.

## Einmalig veröffentlichen

Im Unterordner `cloudflare`:

```sh
npm ci
npm test
npm run build
npx wrangler login
npx wrangler d1 create kursfenster
```

Die ausgegebene `database_id` in [wrangler.jsonc](wrangler.jsonc) anstelle von
`00000000-0000-0000-0000-000000000000` eintragen. `binding` bleibt **DB**.
Die Datenbank-ID ist kein Passwort. Anschließend:

```sh
npm run deploy
npm run secret:init
npx wrangler secret put OWNER_PASSWORD
```

- `secret:init` erzeugt einen zufälligen Verschlüsselungsschlüssel und überträgt ihn als
  Cloudflare-Secret **APP_SECRET**, ohne ihn auszugeben. Nur bei der ersten Einrichtung
  ausführen; ein Austausch macht vorhandene gespeicherte VeniceBeach-Zugangsdaten unlesbar.
- **OWNER_PASSWORD** ist dein eigener privater Kursfenster-Zugangscode, mindestens
  20 Zeichen lang. Er ist unabhängig vom VeniceBeach-Passwort. Nicht in die
  Konfigurationsdatei schreiben. Die Secrets können auch im Cloudflare-Dashboard unter
  dem Worker in **Settings → Variables and Secrets** verwaltet werden.
- Bis beide Secrets gültig gesetzt sind, sind alle API-Funktionen gesperrt. Die öffentliche
  Anmeldeseite enthält keine persönlichen Daten.
- Der Minutenplan `* * * * *` wird aus der Konfiguration eingerichtet.
  Cloudflare nennt für neue oder geänderte Cron-Trigger bis zu 15 Minuten Verteilungszeit.
- `npm run deploy` verweigert die Veröffentlichung, solange noch die Platzhalter-ID
  eingetragen ist oder die Datenbankmigration scheitert. Es aktiviert keinen kostenpflichtigen Tarif.

Die von Wrangler ausgegebene HTTPS-Adresse aufrufen. Nach dem Einrichten prüfen, ob
**Zuletzt geprüft** regelmäßig aktualisiert wird. Bleibt der Prüflauf aus, in Cloudflare
den D1-Bindingnamen **DB**, die beiden Secrets und den Cron-Trigger kontrollieren.
Die Anzeige **Automatik aktiv** setzt einen erfolgreichen Prüflauf innerhalb der letzten
drei Minuten sowie gespeicherte Zugangsdaten voraus.

## Auf dem iPhone verwenden

1. Die veröffentlichte Adresse in **Safari** öffnen und den Kursfenster-Zugangscode eingeben.
2. **VeniceBeach verbinden** wählen. E-Mail und Passwort des VeniceBeach-Webzugangs
   werden zunächst mit der Kursberechtigung geprüft und anschließend verschlüsselt gespeichert.
   Dabei wird noch kein Kurs gebucht.
3. Studio und Datum wählen, **Kurse laden**, den gewünschten Kurs auswählen und
   **Automatische Buchung planen** bestätigen. Das ist die Freigabe für diesen Kurs.
4. Cloudflare versucht die Buchung frühestens 24 Stunden vor dem gespeicherten Beginn.
   Ist das Fenster schon offen, übernimmt der nächste Prüflauf den Versuch.
5. In Safari **Teilen → Zum Home-Bildschirm** wählen. Eine App-Store-Veröffentlichung
   oder ein Apple-Entwicklerkonto wird hierfür nicht benötigt.

Die Studioauswahl verändert die VeniceBeach-App nicht. Es werden reale Kursnamen und
Studionamen vom Webanbieter verwendet. Die Auswahl eines anderen Studios ändert bereits
gespeicherte Pläne nicht. Pläne aus der bisherigen Android-/iOS-App werden nicht importiert.

## Verhalten und Grenzen

- Die Prüfung läuft im Minutentakt, nicht sekundengenau. Pro Lauf werden bis zu drei
  fällige Pläne bearbeitet. Weitere Pläne folgen in späteren Läufen. Laufzeitlimits,
  Ausfälle, geänderte Anbieterantworten oder volle Kurse können die Buchung verhindern.
- Verbindungsfehler **vor dem Absenden** werden mit zunehmendem Abstand erneut geprüft.
  Hat ein Kurs bereits begonnen, wird keine neue Anmeldung gesendet.
- Vor dem einzigen Buchungs-POST wird eine dauerhafte D1-Markierung geschrieben.
  Bei unklarer Antwort wird nur noch die Teilnahme gelesen, bis zu drei automatische
  Nachprüfungen im Abstand von fünf Minuten. **Teilnahme prüfen** stößt ebenfalls nur
  eine Leseprüfung an. Ein bereits angemeldeter Kurs erhält keinen weiteren POST.
- Eine erfolgreiche Buchung wird erst mit der erneuten Anbieterantwort `joined: true`
  für dieselbe Kurs-ID, dasselbe Studio, denselben Namen und Beginn bestätigt.
- **Plan entfernen** storniert keine Teilnahme. Ein bereits übertragener Buchungsversuch
  kann dadurch nicht zurückgenommen werden. Stornieren bleibt Aufgabe des Nutzers bei VeniceBeach.
- **Auf diesem Gerät abmelden** beendet nur die Sitzung; Cloudflare arbeitet weiter.
  **Webzugang löschen** verhindert neue Übertragungen, sobald die Löschung vor der
  Buchungsmarkierung wirksam ist. Bereits übertragene Vorgänge können noch abgeschlossen werden.
- Kein Push-Dienst, kein CAPTCHA-Umgehen und kein Zugriff auf den gesperrten Handybildschirm.
  Unterstützt wird der bestehende VeniceBeach-Webzugang für Präsenzkurse mit 24-Stunden-Fenster.

## Daten und Schutz

Die Instanz ist für **eine Person** gedacht. Browser-Sitzungen sind sieben Tage gültig,
mit HttpOnly-/Secure-/SameSite-Cookie und ausschließlich gehashtem Sitzungstoken in D1.
Schreibanfragen erfordern denselben Ursprung und einen eigenen Header. Falsche Anmeldungen
werden auf zehn Versuche pro fünf Minuten und IP begrenzt. Ein langer zufälliger Zugangscode
ist deshalb erforderlich. Ein Wechsel des Zugangscodes beendet bestehende Sitzungen.

VeniceBeach-Passwort und E-Mail sind mit AES-GCM und jeweils zufälligem IV verschlüsselt;
der Schlüssel liegt getrennt als Worker-Secret. Cloudflare betreibt den Dienst und verarbeitet
diese Daten. Die App gibt sie ausschließlich an `https://widget.actinate.com` weiter.
OAuth-Tokens bleiben nur während eines Vorgangs im Arbeitsspeicher.
Kursnamen, Studio, Zeiten, Status und ein interner Accountbezug liegen lesbar in D1.
Es werden keine Passwörter in Browser-Speichern abgelegt und keine API-Antworten vom
Service Worker zwischengespeichert. Nur die zuletzt gewählte Studio-ID wird lokal gemerkt.
Die Offline-Hülle kann keine neuen Pläne speichern. Worker-Observability ist ausgeschaltet;
der Anwendungscode protokolliert keine Zugangsdaten oder Anbieterantworten.

Ein Benutzerwechsel hält Pläne des bisherigen Accounts an. Bei Schlüsselverlust den
VeniceBeach-Webzugang nach dem Austausch neu verbinden; bestehende Buchungen beim
Anbieter bleiben bestehen. Für vollständige Entfernung Worker und D1-Datenbank im eigenen
Cloudflare-Konto löschen.

## Kostenloser Betrieb

Die Implementierung nutzt einen Worker, statische Dateien, eine D1-Datenbank und einen
Cron-Trigger. Es gibt keinen zusätzlichen Server oder kostenpflichtigen Dienst.
Die planmäßigen Prüfläufe ergeben ungefähr 1.440 Aufrufe und mindestens 1.440
Datenbank-Schreibvorgänge pro Tag, auch ohne fällige Kurse. Eigene Nutzung und alle
anderen Anwendungen desselben Cloudflare-Kontos teilen sich dessen Grenzen.

Laut Cloudflare-Dokumentation, geprüft am 27.11.2026: Workers Free erlaubt 100.000
Aufrufe pro Tag und 10 ms CPU je Aufruf. D1 Free enthält 5 Mio. gelesene und 100.000
geschriebene Zeilen pro Tag. Netzwerk-Wartezeit ist keine CPU-Zeit. Bei überschrittenen
Free-Limits kann die Automatik ausfallen; es erfolgt keine automatische Tarifumstellung
durch diese App. Der tatsächliche CPU-Verbrauch muss nach dem ersten Einsatz auf Cloudflare
geprüft werden. Eine erfolgreiche Buchung oder freie Plätze sind nicht garantiert.

[Workers-Tarife](https://developers.cloudflare.com/workers/platform/pricing/) ·
[D1-Tarife und Grenzen](https://developers.cloudflare.com/d1/platform/pricing/) ·
[Cron-Trigger](https://developers.cloudflare.com/workers/configuration/cron-triggers/)

## Entwicklung und Prüfungen

```sh
npm ci
npm test
npm run build
npm run migrate:local
npm run dev
```

Für die lokale Entwicklung die Secrets nur in einer ignorierten `.dev.vars` hinterlegen.
Ein lokaler Test des geplanten Handlers mit Wranglers `--test-scheduled` kann
mit echten Zugangsdaten tatsächlich fällige Pläne buchen. Ohne solche Zugangsdaten testen.

```sh
npx playwright install chromium
npm run test:ui
```

29 Tests prüfen unter anderem die tatsächlichen SQL-Abfragen gegen SQLite,
Sommerzeit, 64-Bit-Kurs-IDs, Verschlüsselung, private API, gleichzeitige Läufe, verlorene
Bestätigungen, fehlgeschlagene D1-Antworten und Kontowechsel. Die Deployment-Prüfungen
stellen sicher, dass erst nach erfolgreicher Migration veröffentlicht wird. Zwei Browserdurchläufe prüfen
die Oberfläche in iPhone-Größe im hellen und dunklen Modus mit simuliertem Anbieter.
`CHROMIUM_PATH=/usr/bin/chromium npm run test:ui` nutzt einen vorhandenen Chromium.
Die lokale D1-Migration, Sitzungsanmeldung, der geplante Prüflauf ohne Webzugang und
der Wrangler-Build wurden ebenfalls in der Workers-Laufzeit geprüft.

```sh
npm run test:runtime
```

Drei zusätzliche Tests führen den echten Provider-Code in Miniflare/Workers aus.
Nur die ausgehenden Anbieterantworten werden simuliert. Sie prüfen Studioabruf,
Login und Mitgliedschaft, Kurslesen und einen einzelnen simulierten Buchungs-POST
sowie das Ablehnen aller üblichen Weiterleitungen bei OAuth und authentifizierten
Anfragen. Sie benötigen lokale Laufzeit-Ports, aber keinen Internetzugriff oder
echte Zugangsdaten. Die Testwerkzeuge sind auf dieselben Versionen wie Wrangler fixiert.

[Cloudflare: unterstützte Redirect-Modi](https://developers.cloudflare.com/workers/runtime-apis/request/#parameters)
