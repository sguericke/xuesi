"use strict";

// ---------- Datenschutz, Impressum, Fußzeile ----------
// Nutzungszählung mit GoatCounter: keine Cookies, keine Nutzerkennung, nie Antworttexte.

const Recht = (() => {
  const STAND = "7. Dezember 2026";
  const KONTAKT = { name: "Stefan Guericke", mail: "s.guericke@hs-osnabrueck.de" };

  const zaehler = (daten) => window.goatcounter?.count?.(daten);
  // Seitenaufruf je Route (#/fach/jahrgang/thema).
  const seite = () => zaehler({ path: location.hash.replace(/^#/, "") || "/", title: document.title });
  // Ereignis als einfacher Zähler, z. B. zaehle("falsch/dap-clu-56-a").
  const zaehle = (name) => zaehler({ path: name, title: name, event: true });

  function start() {
    // Reste der früheren Statistik in Browsern entfernen.
    localStorage.removeItem("lingenlernt-einwilligung");
    document.cookie.split(";").map((c) => c.split("=")[0].trim()).filter((n) => n.startsWith("_ga"))
      .forEach((n) => { for (const d of [location.hostname, "." + location.hostname, ""]) document.cookie = `${n}=; Max-Age=0; path=/; ${d ? "domain=" + d : ""}`; });
    const fuss = document.createElement("footer");
    fuss.className = "fuss";
    fuss.innerHTML = `<span>Inoffizielles, privates Angebot – kein Angebot der Hochschule Osnabrück.</span><br><a href="#/datenschutz">Datenschutz</a> · <a href="#/impressum">Impressum</a>`;
    document.body.appendChild(fuss);
    document.addEventListener("click", (e) => {
      if (!e.target.matches?.("[data-zaehlung]")) return;
      e.preventDefault();
      const aus = localStorage.getItem("skipgc") === "t";
      if (aus) localStorage.removeItem("skipgc"); else localStorage.setItem("skipgc", "t");
      alert(aus ? "Die Zählung ist in diesem Browser wieder eingeschaltet." : "Die Zählung ist in diesem Browser abgeschaltet. Ein erneuter Klick schaltet sie wieder ein.");
    });
  }

  const impressum = () => `<div class="karte recht">
    <h2 style="margin-top:0">Impressum</h2>
    <p><strong>Inoffizielles, privates Angebot – kein Angebot der Hochschule Osnabrück.</strong></p>
    <p><strong>Verantwortlich für den Inhalt</strong><br>${KONTAKT.name}<br>Kaiserstraße 10c<br>49809 Lingen (Ems)<br>E-Mail: <a href="mailto:${KONTAKT.mail}">${KONTAKT.mail}</a></p>
    <p>xuesi ist ein Übungsangebot zur Klausurvorbereitung. Aufgaben und Beispiellösungen sind KI-gestützt erstellt und ohne Gewähr für Korrektheit; sie sind nicht repräsentativ für die Klausur.</p>
    <p class="leise">Für Inhalte verlinkter externer Seiten (z. B. Claude, ChatGPT) sind deren Betreiber verantwortlich.</p>
  </div>`;

  const datenschutz = () => `<div class="karte recht">
    <h2 style="margin-top:0">Datenschutzhinweise</h2>
    <p class="leise">Stand: ${STAND}</p>
    <h3>1. Verantwortlicher</h3>
    <p><strong>Inoffizielles, privates Angebot – kein Angebot der Hochschule Osnabrück.</strong></p>
    <p>${KONTAKT.name}, Kaiserstraße 10c, 49809 Lingen (Ems), E-Mail: <a href="mailto:${KONTAKT.mail}">${KONTAKT.mail}</a>.</p>

    <h3>2. Kein Konto, keine Anmeldung</h3>
    <p>xuesi ist eine statische Website ohne eigenes Backend. Es gibt keine Registrierung und kein Login. Wir erhalten deine Antworten nicht.</p>

    <h3>3. Speicherung im Browser (localStorage)</h3>
    <p>Dein Lernfortschritt, deine Antworten, eingeklappte Bereiche und dein Spielstand (XP, Level, Erfolge) werden ausschließlich lokal in deinem Browser gespeichert und nicht an uns übertragen. Diese Speicherung ist für die von dir gewünschte Funktion unbedingt erforderlich (§ 25 Abs. 2 Nr. 2 TDDDG). Du kannst die Daten jederzeit über „Fortschritt zurücksetzen“ oder die Browsereinstellungen löschen.</p>

    <h3>4. Hosting über GitHub Pages</h3>
    <p>Die Website wird über GitHub Pages bereitgestellt (GitHub Inc., USA). Beim Aufruf verarbeitet GitHub technisch notwendige Daten, insbesondere deine IP-Adresse, z. B. in Server-Logfiles, um die Seite auszuliefern und die Sicherheit zu gewährleisten. Das ist nötig, damit du die Seite überhaupt aufrufen kannst; dieses berechtigte Interesse ist die Rechtsgrundlage (Art. 6 Abs. 1 lit. f DSGVO). Eine Übermittlung in die USA erfolgt auf Grundlage des EU-US Data Privacy Framework.</p>

    <h3>5. Keine externen Bibliotheken</h3>
    <p>Formeldarstellung (KaTeX), Textdarstellung (marked), Schriften und Symbole werden von dieser Website selbst ausgeliefert. Dafür wird kein Content Delivery Network eines Dritten aufgerufen.</p>

    <h3>6. Nutzungsstatistik mit GoatCounter</h3>
    <p>Um zu sehen, was genutzt wird und welche Aufgaben schwerfallen, zählt xuesi Seitenaufrufe und Aktionen mit <a href="https://www.goatcounter.com/help/privacy" target="_blank" rel="noopener">GoatCounter</a> (Betreiber: Martin Tournoij, Irland; Server in Deutschland und Finnland).</p>
    <ul>
      <li>Gezählt werden: aufgerufene Seiten, geprüfte Aufgaben (Kennung, richtig oder falsch), geöffnete Beispiellösungen, genutzte KI-Hilfe sowie Start und Abgabe der Probeklausur. <strong>Deine Antworttexte werden nicht übertragen.</strong></li>
      <li>Dazu kommen allgemeine Angaben wie Browser, Betriebssystem, Sprache, Bildschirmbreite, verweisende Seite und das Land.</li>
      <li>Es werden keine Cookies gesetzt und keine Kennung in deinem Browser gespeichert. Nach Angaben von GoatCounter wird die IP-Adresse nicht gespeichert, sondern nur vorübergehend (bis zu 8 Stunden im Arbeitsspeicher) genutzt, um Land und wiederholte Aufrufe zu bestimmen.</li>
      <li>Rechtsgrundlage ist das berechtigte Interesse, das Lernangebot zu verbessern (Art. 6 Abs. 1 lit. f DSGVO). Du kannst widersprechen, indem du die Zählung <a href="#" data-zaehlung>in diesem Browser abschaltest</a>; ein Werbe- oder Inhaltsblocker wirkt ebenso.</li>
    </ul>

    <h3>7. Claude und ChatGPT</h3>
    <p>Neben den Aufgaben gibt es Links zu Claude (Anthropic) und ChatGPT (OpenAI). Erst wenn du darauf klickst, öffnet sich der jeweilige Dienst mit dem Aufgabentext und – bei Feedback-Anfragen – deiner Antwort. Ab dann gelten die Datenschutzbestimmungen des jeweiligen Anbieters. Gib dort keine personenbezogenen Daten ein.</p>

    <h3>8. Deine Rechte</h3>
    <p>Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch (Art. 15–21 DSGVO). Außerdem kannst du dich bei einer Datenschutz-Aufsichtsbehörde beschweren, z. B. bei der Landesbeauftragten für den Datenschutz Niedersachsen.</p>
  </div>`;

  return { start, seite, zaehle, impressum, datenschutz };
})();
