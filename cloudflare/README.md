# Kursfenster Web · Cloudflare Workers Free

Web-App für iPhone und Android mit persönlichen Konten. Jede Person verbindet ihren
eigenen VeniceBeach-Webzugang und sieht ihre eigenen Kurspläne. Cloudflare prüft jede
Minute fällige Anmeldungen, auch bei geschlossenem Browser und ausgeschaltetem Handy.
Unabhängiges Projekt, keine offizielle VeniceBeach-App.

## Update auf Web 0.2.0

Die Datenbank wird beim ersten API-Aufruf oder Prüflauf automatisch erweitert. Bereits
gespeicherte Zugangsdaten, Pläne, Sitzungen und Buchungsmarkierungen werden dem bisherigen
Betreiberkonto zugeordnet. IDs, Status, Sperrfristen und Zeitpunkte bleiben erhalten.
Es müssen keine Secrets ersetzt und keine SQL-Befehle manuell ausgeführt werden.

1. Die App-Adresse öffnen und gegebenenfalls neu laden. Unten steht **Web 0.2.0**.
2. **Bisherigen Zugang übernehmen** wählen. Bei bestehender Sitzung stattdessen
   **Persönliches Konto einrichten** auf der Startseite wählen.
3. Den bisherigen Kursfenster-Zugangscode (`OWNER_PASSWORD`), eine eigene E-Mail und
   ein neues persönliches Passwort mit mindestens 15 Zeichen eingeben.
4. Die bisherigen Kurse und der verbundene VeniceBeach-Zugang bleiben erhalten.
   Anschließend meldet sich auch der Betreiber mit seiner persönlichen E-Mail und
   seinem neuen Passwort an. Der bisherige Code ermöglicht dann keine Anmeldung mehr.
5. Unter **Einstellungen → Personen & Einladungen → Einladungslink erstellen** einen
   Link erzeugen und der gewünschten Person selbst weitergeben.

**OWNER_PASSWORD und APP_SECRET niemals an andere Nutzer weitergeben.** Beide bleiben
private Laufzeit-Secrets des Betreibers. Vor der Übernahme funktioniert zur Umstellung
auch **Mit bisherigem Zugangscode anmelden**. Nach der Übernahme entfällt diese
Möglichkeit. Bestehende alte Sitzungen werden dabei ungültig.

## Weitere Personen einladen

Ein Einladungslink ist sieben Tage gültig und genau einmal verwendbar. Die eingeladene
Person legt ihre eigene E-Mail und ihr eigenes Passwort fest, verbindet ihren eigenen
VeniceBeach-Zugang und plant ihre Kurse. Weder der Betreiber-Zugangscode noch ein
Cloudflare-Konto werden dafür benötigt. Links werden nicht automatisch versendet.

Standardmäßig ist die Registrierung nur mit Einladung möglich. Der Betreiber kann
unter **Personen & Einladungen → Registrierung ohne Einladung** die öffentliche
Registrierung ausdrücklich einschalten. Insgesamt sind höchstens 100 Konten vorgesehen.
Diese Obergrenze ist keine Zusage zur verfügbaren Buchungskapazität im kostenlosen Tarif.

Der Betreiber sieht in der App E-Mail, Rolle und Sperrstatus der Benutzerkonten. Er kann
Mitglieder sperren oder freigeben und einmalige Passwort-Rücksetzungslinks erzeugen.
Eine Sperre beendet deren Sitzungen und pausiert neue Buchungsübertragungen.
Bereits übertragene Buchungen werden dadurch nicht storniert. Gesperrte Konten erhalten
keinen neuen Rücksetzungslink, bis sie wieder freigegeben sind.

Rücksetzungslinks gelten eine Stunde, sind an Konto und E-Mail gebunden und funktionieren
einmal. Bei vergessenem Passwort bitte den Betreiber kontaktieren. Es gibt keinen
E-Mail-Versand und keine automatische E-Mail-Verifikation; die eingetragene E-Mail dient
als Anmeldename. Eine Passwortänderung entwertet die anderen Sitzungen dieses Kontos.
Kurspläne und Webzugang bleiben erhalten.

## Auf dem iPhone oder Android verwenden

1. Die veröffentlichte HTTPS-Adresse öffnen und persönlich anmelden.
2. **VeniceBeach verbinden** wählen. E-Mail und Passwort des VeniceBeach-Webzugangs
   werden mit der Kursberechtigung geprüft und verschlüsselt gespeichert. Dabei wird
   kein Kurs gebucht. Das Kursfenster-Passwort ist davon unabhängig.
3. Studio und Datum wählen, **Kurse laden**, einen Kurs aussuchen und
   **Automatische Buchung planen** bestätigen. Das ist die Freigabe für diesen Kurs.
4. Cloudflare versucht die Anmeldung frühestens 24 Stunden vor Kursbeginn. Ist das
   Fenster bereits offen, übernimmt der nächste verfügbare Prüflauf den Versuch.
5. Auf dem iPhone in Safari **Teilen → Zum Home-Bildschirm** wählen. Ein Apple-
   Entwicklerkonto oder eine Veröffentlichung im App Store ist dafür nicht nötig.

Die Studioauswahl verändert die VeniceBeach-App nicht. Android-/Swift-App-Pläne werden
nicht importiert. Unterschiedliche VeniceBeach-Mitgliedschaften können denselben Kurs
planen. Dieselbe Mitgliedschaft kann denselben Kurs insgesamt nur einmal planen,
auch wenn sie in mehreren Kursfenster-Konten verbunden ist.

**Plan entfernen** storniert keine Teilnahme. **Auf diesem Gerät abmelden** beendet
nur die Sitzung; gespeicherte Pläne laufen weiter. **Webzugang löschen** verhindert neue
Übertragungen, sofern die Löschung vor der dauerhaften Buchungsmarkierung wirksam wird.
Mitglieder können ihr Kursfenster-Konto samt Webzugang und Plänen in den Einstellungen
löschen. Bereits übertragene Buchungen können noch abgeschlossen werden und müssen bei
VeniceBeach selbst storniert werden. Das Betreiberkonto ist in der App nicht löschbar.

## Cloudflare erstmals einrichten

Benötigt werden ein kostenloses Cloudflare-Konto, Workers Free und eine D1-Datenbank.
Eine eigene Domain und ein zusätzlicher Server sind nicht erforderlich.

[Kursfenster auf Cloudflare einrichten](https://deploy.workers.cloudflare.com/?url=https%3A%2F%2Fgithub.com%2FWiresheep%2FVB_auto_kurs_login%2Ftree%2Fmain%2Fcloudflare)

Der Vorlagen-Dialog kann den Unterordner als eigenes Repository kopieren und D1 anlegen.
Eine solche Kopie erhält spätere Änderungen am Originalprojekt nicht automatisch.
Bei einer manuellen Verbindung des ursprünglichen Repositorys gelten:

| Einstellung | Wert |
| --- | --- |
| Root directory / Stammverzeichnis | `cloudflare` |
| Build command | `npm ci && npm run build` |
| Deploy command | `npm run deploy` |
| Node.js | 24 |

Bei einer reinen Web-App-Kopie liegt `package.json` bereits im Stammverzeichnis; dort
Root directory leer lassen. Ein falsches Stammverzeichnis verursacht die Meldung
`Could not detect a directory containing static files`.

1. Unter **Storage & databases → D1 → Create database** eine Datenbank anlegen.
2. Deren **Database ID** in `wrangler.jsonc` unter `database_id` eintragen. Der Bindingname
   bleibt **DB**. Bei einer eigenen Instanz auch den Worker-Namen passend ändern.
3. Unter **Workers & Pages → dein Worker → Settings → Variables and Secrets** diese
   Laufzeitwerte als **Secret** speichern. Reine **Build**-Variablen ersetzen sie nicht:
   **OWNER_PASSWORD** ist ein privater zufälliger Übernahmecode mit mindestens 20 Zeichen.
   **APP_SECRET** ist ein anderer zufälliger Schlüssel mit mindestens 32, empfohlen
   64 Zeichen. Beide im Passwortmanager aufbewahren; bei Updates unverändert lassen.
4. Speichern und bereitstellen. Die Worker-URL muss aktiviert sein. Nach erfolgreichem
   Build die `workers.dev`-Adresse öffnen und das Betreiberkonto wie oben übernehmen.
5. Nach einigen Minuten prüfen, ob **Zuletzt geprüft** aktualisiert wird. Der Minuten-
   Trigger steht in `wrangler.jsonc`; neue Trigger können bis zu 15 Minuten benötigen.

Fehlende oder zu kurze Secrets werden ohne ihren Wert benannt. `keep_vars: true` erhält
im Dashboard gesetzte Variablen. Fehlendes **DB** wird gesondert gemeldet. Die automatische
Tabelleneinrichtung benötigt die funktionierende D1-Verknüpfung. Der reguläre Deploy-
Befehl führt zusätzlich die versionierten Migrationen vor der Veröffentlichung aus;
dessen Build-Token benötigt dafür **D1 → Edit**. Ein Migrationsfehler stoppt diesen Deploy.
Die Migrationen sind wiederholbar und überschreiben keine bestehenden Datensätze.

### Alternativ per Computer

Im Unterordner `cloudflare` mit Node.js 24:

```sh
npm ci
npm test
npm run build
npx wrangler login
npx wrangler d1 create kursfenster
```

Die Datenbank-ID in `wrangler.jsonc` eintragen. Danach:

```sh
npm run deploy
npm run secret:init
npx wrangler secret put OWNER_PASSWORD
```

`secret:init` erzeugt und überträgt den Verschlüsselungsschlüssel, ohne ihn auszugeben.
Nur bei der Ersteinrichtung ausführen. Ein Austausch von `APP_SECRET` macht bestehende
VeniceBeach-Zugangsdaten unlesbar und persönliche Passwortprüfungen ungültig. Keine
Passwörter oder Schlüssel in GitHub oder im Chat speichern.

## Buchungsverhalten und kostenlose Kapazität

Die Automatik verarbeitet insgesamt bis zu drei fällige Pläne je Minute, über alle
Benutzerkonten gemeinsam. Zusätzliche Pläne folgen in späteren Läufen. Pro Benutzerkonto
sind höchstens 100 gespeicherte Pläne vorgesehen. Der Dienst ist für eine kleine private
Gruppe ausgelegt. Volle Kurse, Ausfälle, geänderte Anbieterantworten und Laufzeitlimits
können eine Anmeldung verhindern; Zeitpunkt und Teilnahme sind nicht garantiert.

Verbindungsfehler vor der Übertragung werden mit zunehmendem Abstand erneut geprüft.
Vor dem einzigen Buchungs-POST wird eine dauerhafte D1-Markierung gespeichert. Nach
unklarer Antwort wird ausschließlich die Teilnahme gelesen: bis zu drei automatische
Nachprüfungen im Abstand von fünf Minuten. **Teilnahme prüfen** löst ebenfalls nur eine
Leseprüfung aus. Erfolgreich ist die Buchung erst nach `joined: true` für genau dieselbe
Kurs-ID, dasselbe Studio, denselben Namen und Beginn. Begonnene Kurse werden nicht neu
gebucht. Bereits angemeldete Kurse erhalten keinen weiteren POST.

Die Implementierung verwendet einen Worker, statische Dateien, D1 und einen Cron-Trigger.
Die ungefähren 1.440 Prüfläufe pro Tag sowie die Nutzung aller Mitglieder teilen sich
die Cloudflare-Kontogrenzen. Workers Free nennt 100.000 Anfragen pro Tag und 10 ms CPU
je Aufruf; D1 Free 5 Mio. gelesene und 100.000 geschriebene Zeilen pro Tag (Dokumentation
zuletzt geprüft am 27.11.2026). Netzwerk-Wartezeit ist keine CPU-Zeit. Bei Überschreiten
von Free-Limits kann der Dienst ausfallen. Diese App aktiviert keinen kostenpflichtigen
Tarif. Den tatsächlichen Ressourcenverbrauch im Cloudflare-Dashboard beobachten.

## Daten und Schutz

API-Lesezugriffe und Änderungen an Webzugängen und Plänen sind an die angemeldete
Benutzer-ID gebunden. Der Cron lädt zu jedem Plan dessen zugehörigen Webzugang und
prüft unmittelbar vor der Buchungsmarkierung erneut Konto, Revision und Sperrstatus.
Die ursprünglichen Plan- und Sitzungstabellen bleiben bei der Migration erhalten;
separate Zuordnungen vermeiden Änderungen an laufenden Buchungsmarkierungen.

Persönliche Passwörter werden im Browser mit PBKDF2-SHA-256 und 600.000 Iterationen
abgeleitet. Der Salt enthält einen instanzspezifischen Wert und die normalisierte E-Mail.
Der abgeleitete Wert wird ausschließlich über HTTPS übertragen und serverseitig mit
einem benutzergebundenen HMAC-SHA-256 und `APP_SECRET` als Pepper gespeichert. So bleibt
die teure Passwortberechnung aus dem Workers-Free-Aufruf heraus.
**Der übertragene Ableitungswert ist passwortgleichwertig:** nicht protokollieren,
weitergeben oder im Browser speichern. Die Oberfläche verlangt mindestens 15 Zeichen;
der Worker erhält das Klartextpasswort nicht und prüft dessen Länge daher nicht erneut.

Sitzungen gelten sieben Tage. Cookies sind HttpOnly, Secure und SameSite=Strict;
Sitzungs- und Link-Tokens werden nur gehasht gespeichert. Passwortwechsel, Rücksetzung
und Sperre entwerten bisherige Sitzungen. Schreibzugriffe erfordern denselben Ursprung
und einen eigenen Header. Anmelde-, Übernahme-, Registrierungs-, Rücksetzungs- und
Passwortänderungsversuche sind jeweils auf zehn pro fünf Minuten und IP begrenzt.
Einladungs- und Rücksetzungs-Tokens stehen im URL-Fragment, werden vor weiteren Anfragen
aus der Adresszeile entfernt und nicht als Anfrageparameter versandt.

VeniceBeach-E-Mail und Passwort liegen AES-GCM-verschlüsselt mit zufälligem IV in D1;
der Schlüssel liegt als Worker-Secret. Die App gibt sie ausschließlich an
`https://widget.actinate.com` weiter, folgt keinen Anbieter-Weiterleitungen und hält
OAuth-Tokens nur während eines Vorgangs im Speicher. Kursnamen, Studio, Zeiten und
Status liegen lesbar in D1. Die Anwendung protokolliert keine Zugangsdaten oder
Anbieterantworten; Worker-Observability ist ausgeschaltet.

Die Benutzeroberfläche zeigt dem Betreiber keine fremden Webzugänge oder Pläne.
**Der Betreiber des Cloudflare-Kontos hat technisch Zugriff auf Datenbank und Schlüssel.**
Dies ist keine Ende-zu-Ende-Verschlüsselung gegenüber dem Betreiber. Cloudflare verarbeitet
die gespeicherten Daten. Andere Mitglieder erhalten über die App keinen Zugriff darauf.

Passwörter, Ableitungswerte und API-Antworten werden nicht im Browser gespeichert oder
vom Service Worker zwischengespeichert. Die Studio-ID wird je Benutzer lokal gemerkt.
Beim Abmelden werden Kontodaten und Listen aus der Oberfläche entfernt; verspätete
Antworten einer vorigen Sitzung werden verworfen. Die Offline-Hülle kann nicht buchen.

### Betreiberpasswort vergessen

Mit einer noch bestehenden eigenen Sitzung kann der Betreiber für sich einen
Rücksetzungslink erstellen. Andernfalls ist eine Wiederherstellung über das eigene
Cloudflare-Konto nötig. Der alte Code ist nach der Übernahme kein zweiter Login.
Vor Änderungen eine D1-Sicherung anlegen. Zum erneuten Übernehmen ausschließlich
das Betreiberprofil und seine Sitzungen zurücksetzen:

```sql
DELETE FROM sessions WHERE token_hash IN
  (SELECT token_hash FROM session_owners WHERE user_id='owner');
DELETE FROM invitations WHERE target_user_id='owner';
UPDATE app_users SET email=NULL,password_hash=NULL,auth_tag='legacy' WHERE id='owner';
```

Danach den privaten `OWNER_PASSWORD` für die erneute Übernahme verwenden. Webzugänge,
Pläne und Mitgliederkonten bleiben erhalten. Das ist ein manueller Wiederherstellungsweg
für den Cloudflare-Kontoinhaber, keine App-Funktion.

## Entwicklung und Prüfungen

```sh
npm ci
npm test
npm run test:runtime
npm run build
npm run migrate:local
npx playwright install chromium
npm run test:ui
```

`CHROMIUM_PATH=/usr/bin/chromium npm run test:ui` nutzt ein vorhandenes Chromium.
Für `npm run dev` Secrets nur in einer ignorierten `.dev.vars` hinterlegen.
Lokale Cron-Läufe mit echten Zugangsdaten können tatsächlich fällige Kurse buchen.

Die SQL-Tests decken Datentrennung, Rollen, parallele Einladungsannahme, Rücksetzungslinks,
Sitzungsentwertung, Sperren während einer Buchungsvorbereitung, Kontolöschung, Übernahme
bestehender Daten und unveränderte Buchungssicherheit ab. Workers-Laufzeittests prüfen
echte D1-Initialisierung und Browser-Passwortableitung sowie den Provider-Transport.
Browserprüfungen in iPhone-Größe testen Übernahme, Einladung, persönlichen Login,
Datentrennung, Passwortwechsel, Planung und Offline-Fehler im hellen und dunklen Modus.
Nur Anbieterantworten und Konten werden simuliert; dabei werden keine echten Kurse gebucht.

`scripts/generate-schema.mjs` erzeugt `src/schema.generated.js` aus beiden Migrationen.
Der Build aktualisiert die Datei; ein Test erkennt Abweichungen. Die automatische
Initialisierung verwendet denselben SQL-Inhalt in einem atomaren D1-Batch.

[Build-Einstellungen](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/) ·
[Workers-Preise](https://developers.cloudflare.com/workers/platform/pricing/) ·
[D1-Preise](https://developers.cloudflare.com/d1/platform/pricing/) ·
[Cron-Trigger](https://developers.cloudflare.com/workers/configuration/cron-triggers/)
