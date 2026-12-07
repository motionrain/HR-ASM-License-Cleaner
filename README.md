# HR ASM License Cleaner

**Lokales Analyse-, Prüf- und Bereinigungswerkzeug für Apple School Manager (ASM) VPP-Inhaltstoken**

> **© Hans Richter 2026 – Alle Rechte vorbehalten.**
> Geistiges Eigentum, Quellcode, Logos und Markenrechte liegen ausschließlich bei **Hans Richter**. Nutzung und Weiterverwendung nur mit ausdrücklicher Berechtigung (Kontakt: **hgr3dsm@googlemail.com**).

---

## Überblick

Beim Wechsel eines MDM-Systems (z. B. von Cisco Meraki zu Relution), bei der Bereinigung alter Schulstandorte oder beim Ausscheiden von iPad-Flotten bleiben App-Lizenzen im Apple School Manager (ASM) häufig an alten Seriennummern hängen. Das bloße Entfernen eines VPP-Tokens im MDM gibt diese Lizenzen bei Apple **nicht** frei – im ASM-Portal müssten sie ansonsten mühsam für jede einzelne App manuell widerrufen werden.

**HR ASM License Cleaner** löst dieses Problem lokal auf einem Windows-Arbeitsplatz direkt über die offizielle **Apple VPP-API v2**:

- **Kein Server erforderlich** – läuft vollständig lokal auf `127.0.0.1:3145`.
- **Kein MDM-API-Key nötig** – arbeitet direkt mit der `.vpptoken`-Datei aus dem Apple School Manager.
- **Maximale Transparenz vor dem Reset** – zeigt sofort an, womit der Token verbunden ist und wie viele Lizenzen belegt sind.
- **Nachweisbare Bereinigung** – prüft den Entzug direkt über Apple-Events und erstellt druckbare PDF-, Excel-CSV- und JSON-Protokolle.

---

## Funktionsumfang

### 1. Token-Verbindungs-Inspektor (`/mdm/v2/client/config`)
Direkt nach dem Einladen einer `.vpptoken`-Datei (100 % lesend) zeigt das Tool in vier Karten:
- **Apple School Manager:** Organisation, Standortname, Standort-ID, Store/Land und Plattform.
- **Verbundenes MDM & Client-Kontext:** Automatische MDM-Erkennung (u. a. Relution, Cisco Meraki, Jamf, Microsoft Intune, IServ, Mosyle, Kandji), MDM-Name, MDM-ID sowie ausgelesener `clientContext` (Server-URL / Hostname / Mandanten-UUID).
- **MDM-Sync & Webhooks:** Anzeige aktiver Benachrichtigungs-URLs (`notificationUrl`), Event-Typen (`notificationTypes`), Org-ID und Org-Hash.
- **Token-Status & Rohdaten:** Ablaufdatum inkl. Resttage-Ampel (grün / gelb unter 30 Tagen / rot abgelaufen), eindeutiger SHA-256-Kurzfingerprint und ausklappbare Rohdaten aus `/client/config` (sensible Auth-Tokens werden automatisch ausgeblendet).

### 2. Präzise Lizenzzählung (`/mdm/v2/assets` & `/mdm/v2/assignments`)
- Gesamtzahl aller enthaltenen Apps & Bücher inkl. App-Namen und Icons über die iTunes-Lookup-API.
- Saubere Trennung zwischen begrenzten Lizenzen und **unbegrenzten Gratis-Apps (`∞ Unbegrenzt`)**, sodass Apples `INT32_MAX`-Wert (`2.147.483.647`) die Gesamtsumme nicht verfälscht.
- Exakte Auswertung des VPP-v2-Feldes `revocable` (widerrufbare Apps vs. dauerhaft nicht widerrufbare Inhalte wie einzelne gekaufte eBooks).
- Aufschlüsselung nach **Aktuell verwendet**, **Frei verfügbar** sowie **eindeutigen Seriennummern und Benutzer-IDs**.

### 3. Interaktive Sortierung, Geräte-Drilldown & CSV-Inventarexport
- **Aktive Spaltensortierung:** Alle Spalten der App-Tabelle (*App / Inhalt*, *Gesamt*, *Verwendet*, *Frei*, *Status*) sind per Klick aufsteigend/absteigend sortierbar. Die Suche filtert sowohl nach App-Name/Adam-ID als auch direkt nach einzelnen Seriennummern.
- **Klick auf eine App (Geräte-Übersicht):** Zeigt sofort alle Seriennummern und Benutzer-IDs an, denen diese App aktuell zugewiesen ist – inkl. interner Gerätesuche und Einzel-CSV-Export.
- **CSV-Export der Zuweisungen (Excel):** Exportiert auf Knopfdruck die komplette Zuordnung **App ↔ Seriennummer / Benutzer-ID** sowie den gesamten Lizenzbestand als Excel-kompatible CSV-Datei (UTF-8-BOM, Semikolon-getrennt).

### 4. Gezielter Einzelentzug (`/mdm/v2/assets/disassociate`) & Komplett-Reset (`/mdm/v2/assets/revoke`)
- **Einzelne App-Lizenzen entziehen:** In der aufgeklappten App-Ansicht lassen sich wahlweise **alle Lizenzen genau dieser einen App** oder **nur gezielt per Checkbox markierte Seriennummern** über Apples `POST /mdm/v2/assets/disassociate` entziehen – alle übrigen Apps auf den Geräten bleiben unberührt.
- **Komplett-Reset:**
- Entzieht in automatischen Batches (entsprechend der von Apple gemeldeten Service-Limits) sämtliche widerrufbaren Lizenzen aller gefundenen Seriennummern und Benutzer-IDs in einem Vorgang.
- Zweistufige Schutzsperre: Bestätigung der MDM-Entkopplung (Checkbox) **und** explizite Eingabe des Bestätigungswortes `RESET`.

### 5. Offizielle Verifizierung & Nachweis-Export (`/mdm/v2/status`)
- Aktives Polling jeder Apple-Event-ID bis zum offiziellen Status `COMPLETE`.
- Automatische Nachprüfung des Token-Bestands bei Apple inkl. Vorher-/Nachher-Tabelle pro App und Liste aller entkoppelten Seriennummern.
- Klare Status-Bestätigung (**„Bestätigt: Alle Lizenzen wurden vollständig entzogen (0 aktiv)“**) inkl. Button **„Erneut verifizieren“** bei verzögerten Apple-Zählern.
- Export als **druckbares A4-PDF-Protokoll** (`Nachweis drucken / PDF`), **Excel-CSV** (mit UTF-8-BOM und Verbindungs-Kopfdaten) sowie **JSON**.

---

## Systemarchitektur & Sicherheit

```text
┌─────────────────────────┐      HTTP (nur 127.0.0.1:3145)      ┌──────────────────────────────┐
│  Browser (Windows PC)   │ ◄─────────────────────────────────► │ Lokaler Next.js Server       │
│  Drag & Drop .vpptoken  │                                     │ /api/vpp/inspect & /revoke   │
└─────────────────────────┘                                     └──────────────┬───────────────┘
                                                                               │ HTTPS (Port 443,
                                                                               │ nur ausgehend)
                                                                               ▼
                                                                ┌──────────────────────────────┐
                                                                │ Apple VPP-API v2             │
                                                                │ vpp.itunes.apple.com/mdm/v2  │
                                                                └──────────────────────────────┘
```

- **Strikt lokal:** Der Server bindet ausschließlich an `127.0.0.1:3145` und ist im Netzwerk von keinem anderen Rechner erreichbar.
- **Keine Speicherung:** Die `.vpptoken`-Datei wird weder auf die Festplatte geschrieben noch in einer Datenbank abgelegt – sie verbleibt ausschließlich im Arbeitsspeicher der laufenden Sitzung.
- **Nur ausgehende HTTPS-Verbindungen:** Es sind keine eingehenden Firewall-Regeln, Portfreigaben oder Webhooks notwendig.

---

## Installation unter Windows (KMZ-Arbeitsplatz)

### Voraussetzungen
- Windows 10 oder Windows 11
- Direkter HTTPS-Zugang zu `https://vpp.itunes.apple.com` und `https://itunes.apple.com`
- **Node.js LTS (Version 20 oder neuer)** – wird bei Bedarf automatisch durch `install.bat` über `winget` angeboten

### Schritt-für-Schritt-Installation
1. **Archiv entpacken:** Entpacke `HR-ASM-License-Cleaner-v1.2.zip` vollständig in einen festen lokalen Ordner, z. B.:
   ```text
   C:\Tools\HR-ASM-License-Cleaner\
   ```
   *(Wichtig: `install.bat` nicht direkt aus der ZIP-Vorschau starten!)*
2. **Installer starten:** Doppelklick auf **`install.bat`**.
   - Prüft Node.js & npm (bietet ggf. 1-Klick-Installation via `winget` an).
   - Installiert alle Abhängigkeiten (`npm install`).
   - Erstellt den optimierten Produktions-Build (`npm run build`).
   - Erstellt **Desktop- und Startmenü-Verknüpfungen** mit dem eigenen **HR ASM Icon**.
3. **Anwendung starten:** Über das Desktop-Icon **HR ASM License Cleaner** oder per Doppelklick auf **`start.bat`**.
   - Das Konsolenfenster startet den lokalen Dienst auf `http://localhost:3145` und öffnet automatisch den Standardbrowser.
   - Das Konsolenfenster während der Nutzung geöffnet lassen; zum Beenden einfach schließen oder `STRG+C` drücken.

*(Zum Entfernen der Desktop- und Startmenü-Verknüpfungen liegt `uninstall-shortcuts.bat` bei.)*

---

## Büro-LAN-Freigabe & Windows-Firewall (ab v1.2)

Standardmäßig startet `start.bat` strikt lokal auf `127.0.0.1:3145`. Wenn Kolleginnen und Kollegen im selben Büro/KMZ-Netzwerk das Tool direkt über deinen PC im Browser nutzen sollen:

1. **Firewall einmalig freigeben:** Starte **`firewall-lan-freigeben.bat`** per Doppelklick (fragt automatisch nach Administratorrechten).
   - Erstellt die eingehende Windows-Defender-Firewall-Regel **`HR ASM License Cleaner (LAN Port 3145)`** für **TCP-Port 3145**.
   - **Sicherheitsprofil:** Die Freigabe gilt ausschließlich für **Domänen- und Privatnetzwerke** (`domain,private`) – öffentliche Netzwerke (z. B. Hotel-/Café-WLAN) bleiben komplett gesperrt.
   - *(Zum späteren Sperren einfach **`firewall-lan-entfernen.bat`** ausführen.)*
2. **Im Büro-LAN starten:** Starte das Desktop-Icon **`HR ASM License Cleaner (LAN)`** (oder `start-buero-lan.bat`).
   - Das Tool bindet an `0.0.0.0:3145` und zeigt sowohl im Konsolenfenster als auch direkt oben in der Web-Oberfläche eine grüne Leiste **„Büro-LAN aktiv“** mit deinem teilbaren Link (`http://<DEINE-IP>:3145` sowie `http://<PC-NAME>:3145`) und einem **„Büro-Link kopieren“**-Button an.
   - Falls die Firewall-Regel noch fehlt, erkennt `start-buero-lan.bat` das beim Start automatisch und bietet die direkte Einrichtung an.
3. **Wichtige Hinweise zum LAN-Betrieb:**
   - **Unabhängige Sitzungen:** Jeder Kollege arbeitet komplett unabhängig im eigenen Browser-Tab – geladene `.vpptoken`-Dateien werden nicht auf dem Host-PC gespeichert.
   - **Nur im vertrauenswürdigen Büronetz nutzen:** Im LAN-Modus erfolgt die Verbindung zwischen Kollegen-Browser und deinem PC über internes HTTP (die Verbindung von deinem PC zu Apple bleibt durchgehend HTTPS). Nutze den LAN-Modus daher ausschließlich in vertrauenswürdigen internen Büro-/KMZ-Netzwerken.
   - **Behördennetz / Gruppenrichtlinien:** Falls das Windows-Netzwerkprofil auf „Öffentlich“ steht oder eine Gruppenrichtlinie (GPO) bzw. eine Drittanbieter-Firewall lokale Regeln überschreibt, muss TCP-Port `3145` (eingehend) ggf. über die zentrale IT freigegeben werden.

---

## Empfohlener Best-Practice-Ablauf für KMZ-Betriebe

1. **MDM-Zuweisungen stoppen (sehr wichtig!):**
   Solange der VPP-Token in einem MDM (z. B. Relution oder Meraki) noch mit aktiven App-Richtlinien oder Auto-Deployments verbunden ist, weist das MDM frisch bereinigte Lizenzen beim nächsten Sync sofort wieder zu. Entferne daher **vorab** die betroffenen App-Zuweisungen im MDM oder entkopple den Token temporär.
2. **Inhaltstoken im ASM herunterladen:**
   Im Apple School Manager unter **Standorte → [Standort wählen] → Inhaltstoken → Herunterladen** die `.vpptoken`-Datei laden. *(Das bloße Herunterladen macht den bestehenden Token im MDM nicht ungültig.)*
3. **Bestand prüfen (100 % lesend):**
   Die `.vpptoken`-Datei per Drag & Drop in den **HR ASM License Cleaner** ziehen. Prüfe in Ruhe die vier Verbindungskarten und den Lizenzbestand.
4. **Komplett-Reset ausführen:**
   Checkbox für die MDM-Entkopplung setzen, `RESET` eintippen und den Reset starten. Warte, bis alle Apple-Events `COMPLETE` melden und das grüne Bestätigungs-Banner erscheint.
5. **Nachweis sichern & MDM synchronisieren:**
   Protokoll als **PDF** oder **CSV** für die Dokumentation exportieren. Danach im MDM (z. B. Relution unter *Einstellungen → Volume Purchase Program*) einen manuellen Sync anstoßen, damit alle wieder freien Lizenzen korrekt angezeigt werden.

---

## Fehlerbehebung & Tipps

| Problem | Ursache & Lösung |
| :--- | :--- |
| **`HTTP 401` oder ungültiger Token** | Der Token ist abgelaufen oder wurde im ASM neu generiert. Aktuelle `.vpptoken`-Datei neu aus dem ASM herunterladen. |
| **Nach dem Reset bleiben Lizenzen „belegt“** | 1) Apple aktualisiert Zähler bei großen Beständen manchmal 1–2 Min. verzögert → auf **„Erneut verifizieren“** klicken.<br>2) Ein aktives MDM hat die Lizenzen direkt neu zugewiesen → MDM-Richtlinien prüfen.<br>3) Nicht widerrufbare Inhalte (z. B. bestimmte gekaufte eBooks) bleiben dauerhaft zugewiesen und werden entsprechend markiert. |
| **Netzwerk-/Zertifikatsfehler im Behördennetz** | Falls ein Proxy oder SSL-Inspektion aktiv ist, müssen ggf. `HTTPS_PROXY` sowie `NODE_EXTRA_CA_CERTS` (Pfad zur internen Root-CA im PEM-Format) in Windows gesetzt werden. |
| **Port 3145 bereits belegt** | Prüfe, ob bereits ein `start.bat`-Fenster läuft. Ein erneuter Klick auf `start.bat` erkennt den laufenden Dienst und öffnet direkt den Browser. |

---

## Enthaltenes Logo- & Icon-Set (`assets/icons/`)

| Datei | Beschreibung |
| :--- | :--- |
| `HR-ASM-Logo-Dark.svg` / `.png` | Hauptlogo für dunkle Hintergründe (Vektor-SVG & 1240×320 PNG) |
| `HR-ASM-Logo-Light.svg` / `.png` | Logo-Variante für helle Hintergründe & PDF-Nachweise |
| `HR-ASM-Icon.svg` | Skalierbares App-Emblem (schriftunabhängige Vektorpfade) |
| `HR-ASM-Icon-64/128/256/512.png` | PNG-Icons in allen gängigen Größen |
| `HR-ASM-License-Cleaner.ico` | Multi-Size Windows-Icon (16–256 px) für Verknüpfungen |

---

## Urheberrecht, Lizenz & Kontakt

- **Urheber & Rechteinhaber:** Hans Richter
- **Copyright:** `© Hans Richter 2026` – Alle Rechte vorbehalten.
- **Nutzungsberechtigung:** Die Nutzung, Weitergabe oder Weiterverwendung der Software sowie jegliche Nutzung der enthaltenen Logos, Icons und Markenbestandteile bedarf der ausdrücklichen vorherigen Erlaubnis von Hans Richter. Einzelheiten siehe Datei [`LICENSE`](./LICENSE).
- **Kontakt für Nutzungsanfragen (z. B. KMZ-Betriebe & Schulträger):**
  **Hans Richter** – [hgr3dsm@googlemail.com](mailto:hgr3dsm@googlemail.com)

### Haftungsausschluss
Die Nutzung dieser Software erfolgt auf eigene Gefahr und in eigener Verantwortung. Es wird keinerlei Gewährleistung für Fehlerfreiheit, Verfügbarkeit oder Folgen eines Lizenzentzugs im Apple School Manager oder in angebundenen MDM-Systemen übernommen. Vor jeder Bereinigung ist der im Lesemodus angezeigte Bestand eigenverantwortlich zu prüfen.
