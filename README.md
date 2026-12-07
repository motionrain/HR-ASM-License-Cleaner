# HR ASM License Cleaner (v5)

Ein lokales Windows-Werkzeug auf Basis von Next.js zum schnellen, sicheren und dokumentierten **Auslesen und Zurücksetzen (Bereinigen) von Apple School Manager (ASM) VPP-Inhaltstoken** über Apples offizielle **VPP-API v2**.

Entwickelt für den Einsatz in **Kreismedienzentren (KMZ)**, bei Schulträgern und in der kommunalen IT-Verwaltung.

## Inhaltsverzeichnis

1. [Warum dieses Tool?](#1-warum-dieses-tool)
2. [Funktionsumfang](#2-funktionsumfang)
3. [Technische Architektur & Sicherheit](#3-technische-architektur--sicherheit)
4. [Systemvoraussetzungen](#4-systemvoraussetzungen)
5. [Installation unter Windows](#5-installation-unter-windows)
6. [Empfohlener Arbeitsablauf (Best Practice für KMZ)](#6-empfohlener-arbeitsablauf-best-practice-für-kmz)
7. [Wichtige Hinweise & Fehlerbehebung](#7-wichtige-hinweise--fehlerbehebung)
8. [Projektstruktur](#8-projektstruktur)
9. [Haftungsausschluss](#9-haftungsausschluss)
10. [Geistiges Eigentum, Lizenz & Kontakt](#10-geistiges-eigentum-lizenz--kontakt)

## 1. Warum dieses Tool?

Beim Wechsel eines MDM-Systems (z. B. Relution, Jamf, Intune, IServ, Meraki), bei der Übergabe von Schulstandorten oder beim Bereinigen von Altlasten entsteht häufig dasselbe Problem:

* **Token im MDM löschen reicht nicht:** Wird ein VPP-Token lediglich im MDM entfernt, bleiben die aktiven Lizenzzuweisungen bei Apple weiterhin an den jeweiligen Geräte-Seriennummern oder Benutzer-IDs gebunden.
* **Manuelles Entziehen ist extrem zeitaufwendig:** In vielen MDMs oder im ASM müssen Apps einzeln geöffnet und Zuweisungen pro Gerät oder App mühsam entfernt werden.

Der **HR ASM License Cleaner** löst dieses Problem, indem er direkt mit Apples offizieller **VPP-API v2** kommuniziert. Über den Endpunkt `POST /mdm/v2/assets/revoke` werden einem Gerät oder Benutzer **alle widerrufbaren Lizenzen gleichzeitig** entzogen – unabhängig davon, welches MDM die Lizenzen ursprünglich zugewiesen hat.

## 2. Funktionsumfang

### 🔍 Token-Verbindungs-Inspektor (100 % lesend)

Nach dem Laden einer `.vpptoken`-Datei per Drag & Drop zeigt das Tool sofort alle relevanten Informationen direkt aus Apples `/mdm/v2/client/config`:

* **Apple School Manager:** Organisation, Standortname, Standort-ID, Land/Store und Plattform.
* **Verbundenes MDM:** Automatische Erkennung gängiger MDMs (u. a. Relution, Jamf, Intune, IServ, Meraki), MDM-Name, MDM-ID sowie der ausgelesene `clientContext` (Server-URL / Mandanten-ID).
* **MDM-Sync & Webhooks:** Zeigt an, ob aktive Benachrichtigungen (`notificationUrl`, `notificationTypes`) auf dem Token konfiguriert sind.
* **Token-Status:** Ablaufdatum mit Resttage-Ampel (grün / gelb unter 30 Tagen / rot abgelaufen), eindeutiger SHA-256-Kurzfingerprint und ausklappbare Rohdaten-Ansicht.

### 📊 Vollständige Lizenz- und App-Übersicht

* **KPI-Übersicht:** Anzahl der Apps/Inhalte, Gesamtlizenzen, aktuell verwendete Lizenzen, freie Lizenzen sowie eindeutige Seriennummern und Benutzer-IDs.
* **Korrekte Behandlung von Gratis-Apps:** Unlimitierte kostenlose Apps (`2.147.483.647` von Apple) werden sauber als `∞ Unbegrenzt` ausgewiesen, sodass die Gesamtlizenzzahl unverfälscht bleibt.
* **Widerrufbarkeit:** Präzise Auswertung des Apple-v2-Feldes `revocable` (Unterscheidung zwischen widerrufbaren Apps und nicht widerrufbaren Käufen wie bestimmten eBooks).
* **Such- & Filterfunktion:** Durchsuchbare Tabelle nach App-Name oder Adam-ID, inklusive App-Icons über Apples iTunes-Lookup.

### 🧹 Abgesicherter Komplett-Reset & Nachweise

* **Zweistufige Sicherheitsabfrage:** Ein Reset ist erst nach Bestätigung der MDM-Entkopplung und manueller Eingabe des Wortes `RESET` möglich.
* **Asynchrone Apple-Verarbeitung:** Sendet Entzugs-Pakete unter Einhaltung der Apple-Batch-Limits und prüft über `/mdm/v2/status`, bis Apple jedes Event als `COMPLETE` bestätigt.
* **Automatische Nachprüfung:** Liest nach dem Entzug automatisch den neuen Bestand aus und erstellt ein detailliertes **Vorher-/Nachher-Protokoll** pro App sowie eine Liste aller entkoppelten Seriennummern.
* **Export & Dokumentation:**
  * **A4-PDF / Drucknachweis:** Sauber formatiertes, helles Bestätigungsprotokoll mit Logo, Zeitstempel, Verbindungsdaten und Apple-Event-IDs zum Abheften oder Weiterleiten an Schulen/Schulträger.
  * **CSV-Export (Excel):** Semikolon-getrennt mit UTF-8-BOM für direktes Öffnen in Microsoft Excel.
  * **JSON-Export:** Vollständiger technischer Bericht zur Archivierung.

## 3. Technische Architektur & Sicherheit

Das Tool ist bewusst als **reine lokale Anwendung** konzipiert – es ist **kein Server** erforderlich.

* **Lokaler Proxy (`127.0.0.1:3145`):** Da Webbrowser direkte Anfragen an Apples VPP-API aus Sicherheitsgründen (CORS) blockieren, startet `start.bat` einen lokalen Next.js-Dienst. Dieser ist fest an `127.0.0.1` gebunden und **nicht** aus dem Netzwerk erreichbar.
* **Nur ausgehende Verbindungen:** Das Tool baut ausschließlich ausgehende HTTPS-Verbindungen (Port 443) zu `https://vpp.itunes.apple.com` und `https://itunes.apple.com` auf. Es werden keine eingehenden Ports, Webhooks oder SSL-Zertifikate benötigt.
* **Keine Speicherung von Tokens:** Die geladenen `.vpptoken`-Dateien werden niemals auf die Festplatte geschrieben oder an Dritte übertragen. Sie verbleiben ausschließlich im flüchtigen Arbeitsspeicher des aktiven Browser-Tabs und werden beim Schließen verworfen.

## 4. Systemvoraussetzungen

* **Betriebssystem:** Windows 10 oder Windows 11 (64-Bit)
* **Node.js:** Version 20 LTS oder neuer *(wird bei Bedarf von `install.bat` automatisch per `winget` installiert)*
* **Browser:** Aktueller Microsoft Edge, Google Chrome oder Firefox
* **Netzwerk:** Ausgehender HTTPS-Zugang (Port 443) zu:
  * `https://vpp.itunes.apple.com`
  * `https://itunes.apple.com` *(optional, für App-Namen und Icons)*

## 5. Installation unter Windows

1. **ZIP-Datei entpacken:**
   Entpacke das Archiv in einen festen lokalen Ordner, z. B.:
   `C:\Tools\HR-ASM-License-Cleaner\`
   *(Wichtig: Starte `install.bat` nicht direkt aus der ZIP-Vorschau.)*

2. **Installer ausführen:**
   Starte `install.bat` per Doppelklick.
   *(Falls Windows SmartScreen erscheint: „Weitere Informationen“ → „Trotzdem ausführen“.)*
   * Prüft automatisch, ob Node.js vorhanden ist (und bietet bei Bedarf die automatische Installation über `winget` an).
   * Installiert alle benötigten Pakete (`npm install`).
   * Erstellt den optimierten Produktions-Build (`npm run build`).
   * Legt eine **Desktop- und Startmenü-Verknüpfung** mit eigenem HR-ASM-Icon an.

3. **Tool starten:**
   Öffne **HR ASM License Cleaner** über das Desktop-Icon oder über `start.bat`.
   Der lokale Dienst startet auf `http://localhost:3145` und öffnet automatisch den Browser.

4. **Deinstallation der Verknüpfungen:**
   Mit `uninstall-shortcuts.bat` lassen sich die angelegten Desktop- und Startmenü-Verknüpfungen jederzeit sauber entfernen. Danach kann der Programmordner einfach gelöscht werden.

## 6. Empfohlener Arbeitsablauf (Best Practice für KMZ)

Um zu verhindern, dass ein aktives MDM die frisch freigegebenen Lizenzen sofort wieder zuweist, empfiehlt sich folgender Ablauf:

1. **VPP-Token im Apple School Manager laden:**
   Gehe im ASM unter **Standorte → [Gewünschter Standort] → Inhaltstoken** auf **Herunterladen**.
   *(Hinweis: Das reine Herunterladen macht einen bestehenden Token im MDM nicht ungültig.)*
2. **Bestand prüfen (Dry-Run):**
   Starte den **HR ASM License Cleaner** und ziehe die `.vpptoken`-Datei in das Upload-Feld.
   Prüfe im Verbindungs-Inspektor, ob und mit welchem MDM der Token aktuell verbunden ist, sowie die Anzahl der belegten Lizenzen.
3. **MDM-Zuweisungen lösen:**
   Entferne im verbundenen MDM (z. B. Relution) die aktiven App-Richtlinien / Auto-Deployments für diesen Token oder entkopple den Token im MDM, damit beim nächsten Sync keine erneute Zuweisung erfolgt.
4. **Lizenzen zurücksetzen:**
   Setze den Bestätigungshaken, tippe `RESET` ein und starte den Entzug. Lasse das `start.bat`-Fenster und den Browser-Tab geöffnet, bis das grüne Bestätigungs-Banner erscheint.
5. **Verifizieren & Nachweis sichern:**
   Prüfe das Vorher-/Nachher-Protokoll. Klicke bei Bedarf nach 1–2 Minuten auf **„Erneut verifizieren“**, falls Apple die Zähler im Hintergrund noch abgleicht. Exportiere anschließend den **PDF-Drucknachweis**, **CSV** oder **JSON** für die KMZ-Dokumentation.
6. **MDM neu synchronisieren:**
   Synchronisiere den Token anschließend im Ziel-MDM (z. B. in Relution unter *Einstellungen → Volume Purchase Program (VPP)*), damit alle freien Lizenzen wieder korrekt angezeigt werden.

## 7. Wichtige Hinweise & Fehlerbehebung

* **Restbestände nach dem Reset:**
  * *Apple-Verzögerung:* Bei sehr großen Token-Beständen aktualisiert Apple die Lizenz-Zähler manchmal erst 1–2 Minuten nach `COMPLETE`. Ein Klick auf **„Stand neu abrufen“** bzw. **„Erneut verifizieren“** zeigt den aktuellen Stand.
  * *Nicht widerrufbare Inhalte:* Bestimmte gekaufte Bücher (eBooks) sind seitens Apple dauerhaft nicht widerrufbar und verbleiben als Restzuweisung.
* **Installierte Apps auf iPads:**
  Durch den API-Entzug werden die Lizenzen bei Apple sofort wieder frei. Auf noch aktiven, nicht zurückgesetzten iPads bleiben die Apps laut Apple-Spezifikation maximal 30 Tage nutzbar, sofern sie nicht vom MDM deinstalliert werden.
* **Einsatz hinter einem Behörden-/Firmen-Proxy:**
  Falls im KMZ-Netz ein Proxy oder SSL-Inspektion aktiv ist und beim Abrufen Netzwerk- oder Zertifikatsfehler auftreten, müssen Node.js die entsprechenden Umgebungsvariablen (`HTTPS_PROXY` bzw. `NODE_EXTRA_CA_CERTS`) übergeben werden.
* **Port 3145 bereits belegt:**
  Stelle sicher, dass keine zweite Instanz von `start.bat` im Hintergrund läuft.

## 8. Projektstruktur

```text
HR-ASM-License-Cleaner/
├── install.bat                  # Windows-Installer (Node.js-Check, npm install, Build, Shortcuts)
├── start.bat                    # Lokaler Starter (127.0.0.1:3145 + automatischer Browserstart)
├── uninstall-shortcuts.bat      # Entfernt Desktop- und Startmenü-Verknüpfungen
├── README.md                    # Diese Dokumentation
├── LICENSE                      # Proprietäre Lizenz- & Nutzungsbedingungen
├── assets/icons/                # Logo- & Icon-Set (SVG, PNG 64–512 px, Multi-Size ICO)
├── public/                      # Web-Assets, Favicon & App-Icons
└── src/
    ├── lib/
    │   └── vpp.ts               # Apple VPP-API v2 Client, MDM-Erkennung & Revoke-Logik
    └── app/
        ├── page.tsx             # Benutzeroberfläche, Protokoll, PDF-/CSV-/JSON-Export
        ├── layout.tsx           # App-Metadaten & Branding
        ├── globals.css          # Styling & A4-Druckansicht
        └── api/vpp/
            ├── inspect/route.ts # Lokaler Server-Proxy für Leseabfragen
            └── revoke/route.ts  # Lokaler Server-Proxy für den Massenentzug
```

## 9. Haftungsausschluss

Die Nutzung des **HR ASM License Cleaner** erfolgt ausschließlich **auf eigene Gefahr und Verantwortung**. Die Software wird ohne jegliche ausdrückliche oder stillschweigende Gewährleistung (*„wie besehen“ / „AS IS“*) bereitgestellt.

Der Urheber übernimmt keinerlei Haftung für direkte oder indirekte Schäden, Datenverluste, Betriebsunterbrechungen, fehlerhafte MDM-Synchronisationen oder den unbeabsichtigten Entzug von App- und Buchlizenzen. Vor dem produktiven Einsatz auf Schul- oder Standort-Tokens ist der Anwender verpflichtet, den Lizenzbestand zunächst im rein lesenden Modus zu prüfen und aktive MDM-Zuweisungen eigenverantwortlich zu kontrollieren.

## 10. Geistiges Eigentum, Lizenz & Kontakt

**HR ASM License Cleaner (v5)**  
© 2026 Hans Richter – Alle Rechte vorbehalten.

Das gesamte geistige Eigentum an dieser Software – einschließlich des Quellcodes, der Dokumentation, des Namens **„HR ASM License Cleaner“** sowie sämtlicher enthaltener **Logos, Icons und Grafiken** – liegt ausschließlich bei **Hans Richter**.

* **Nutzung & Weiterverwendung nur mit Erlaubnis:** Jegliche Nutzung, Vervielfältigung, Bearbeitung, Weitergabe oder kommerzielle Verwertung der Software oder der enthaltenen Logos/Icons bedarf der **ausdrücklichen vorherigen schriftlichen Genehmigung bzw. Nutzungsberechtigung** durch Hans Richter.
* Vollständige Lizenzbedingungen siehe Datei [`LICENSE`](./LICENSE).

### Kontakt für Nutzungsberechtigungen & Anfragen (KMZ / Schulträger)

**Hans Richter**  
E-Mail: [hgr3dsm@googlemail.com](mailto:hgr3dsm@googlemail.com)
