"use strict";

// ---------- Hilfsfunktionen ----------

const $app = () => document.getElementById("app");
const cache = new Map();

async function ladeJson(pfad) {
  // Relative Pfade, damit es unter …github.io/lingenlernt/ funktioniert.
  if (!cache.has(pfad)) {
    cache.set(pfad, fetch(pfad, { cache: "no-cache" }).then((r) => {
      if (!r.ok) throw new Error(`${pfad} nicht gefunden (${r.status})`);
      return r.json();
    }));
  }
  return cache.get(pfad);
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// Markdown + LaTeX: Formeln vor marked schützen, danach mit KaTeX einsetzen.
function md(src, inline = false) {
  const formeln = [];
  const schuetze = (tex, display) => { formeln.push([tex, display]); return `@@F${formeln.length - 1}@@`; };
  let s = String(src ?? "")
    .replace(/\\\$/g, "@@DOLLAR@@")
    .replace(/\$\$([\s\S]+?)\$\$/g, (_, t) => schuetze(t, true))
    .replace(/\$([^$\n]+?)\$/g, (_, t) => schuetze(t, false));
  let html = inline ? marked.parseInline(s) : marked.parse(s);
  html = html.replace(/@@F(\d+)@@/g, (_, i) => {
    const [tex, display] = formeln[+i];
    try { return katex.renderToString(tex, { displayMode: display, throwOnError: false }); }
    catch { return esc(tex); }
  });
  return html.replace(/@@DOLLAR@@/g, "$");
}

function zahlLesen(s) {
  const t = String(s).trim().replace(/\s/g, "").replace(",", ".");
  return t === "" ? NaN : Number(t);
}

const norm = (s) => String(s ?? "").trim().replace(/\s+/g, " ").toLowerCase();

// Für Lückentexte: Groß-/Kleinschreibung, Umlaute, ß, Bindestriche, Satzzeichen und
// Leerzeichen spielen keine Rolle ("Narrow-AI" = "narrow ai" = "NarrowAI", "Ausreisser" = "Ausreißer").
const lueckenNorm = (s) => String(s ?? "").toLowerCase()
  .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .replace(/[^a-z0-9]/g, "");

function levenshtein(a, b) {
  const d = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let vorher = d[0]; d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, vorher + (a[i - 1] === b[j - 1] ? 0 : 1));
      vorher = tmp;
    }
  }
  return d[b.length];
}

// Ergebnis: { art: "exakt" | "tippfehler", loesung } oder null; bei Tippfehlern die nächstliegende Variante.
// Tippfehler: ab 5 Zeichen 1 Fehler, ab 10 Zeichen 2. Kurze Begriffe (AGI) und Zahlen müssen exakt stimmen.
function lueckeVergleich(eingabe, akzeptiert) {
  const e = lueckenNorm(eingabe);
  if (!e) return null;
  let treffer = null, bester = Infinity;
  for (const loes of akzeptiert) {
    const l = lueckenNorm(loes);
    if (e === l) return { art: "exakt", loesung: loes };
    if (/[0-9]/.test(l)) continue;
    const erlaubt = l.length >= 10 ? 2 : l.length >= 5 ? 1 : 0;
    const abstand = levenshtein(e, l);
    if (erlaubt && abstand <= erlaubt && abstand < bester) { bester = abstand; treffer = { art: "tippfehler", loesung: loes }; }
  }
  return treffer;
}

// ---------- Fortschritt (localStorage) ----------

const fortschrittKey = (fach, jg) => `lingenlernt:${fach}/${jg}`;
function ladeFortschritt(fach, jg) {
  try { return JSON.parse(localStorage.getItem(fortschrittKey(fach, jg))) || {}; } catch { return {}; }
}
function setzeFortschritt(fach, jg, key, wert, quelle) {
  const f = ladeFortschritt(fach, jg);
  if (wert === "richtig" && f[key] !== "richtig") Spiel.geloest(quelle);
  f[key] = wert;
  localStorage.setItem(fortschrittKey(fach, jg), JSON.stringify(f));
}

// Eingegebene Antworten (Häkchen, Zahlen, Lücken, Freitext) separat merken.
const antwortKey = (fach, jg) => `lingenlernt-antworten:${fach}/${jg}`;
function ladeAntworten(fach, jg) {
  try { return JSON.parse(localStorage.getItem(antwortKey(fach, jg))) || {}; } catch { return {}; }
}
function speichereAntwort(fach, jg, key, wert) {
  const a = ladeAntworten(fach, jg);
  a[key] = wert;
  localStorage.setItem(antwortKey(fach, jg), JSON.stringify(a));
}

// Eine Aufgabe ohne "teile" ist selbst ein einzelner Teil.
const teileVon = (a) => (Array.isArray(a.teile) && a.teile.length ? a.teile : [{ ...a, label: "" }]);
const teilKey = (a, t) => `${a.id}/${t.label || "-"}`;

function quote(thema, fortschritt) {
  let gesamt = 0, richtig = 0;
  for (const a of thema.aufgaben || []) for (const t of teileVon(a)) {
    gesamt++; if (fortschritt[teilKey(a, t)] === "richtig") richtig++;
  }
  return gesamt ? richtig / gesamt : 0;
}

// ---------- Routing ----------

window.addEventListener("hashchange", route);
window.addEventListener("DOMContentLoaded", () => { Recht.start(); route(); });

async function route() {
  const teile = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean).map(decodeURIComponent);
  document.getElementById("kurs-titel").textContent = "";
  document.getElementById("kurs-titel").removeAttribute("href");
  try {
    if (teile[0] === "datenschutz" || teile[0] === "impressum") {
      Spiel.setzeKurs(null);
      document.title = `${teile[0] === "impressum" ? "Impressum" : "Datenschutz"} – xuesi`;
      $app().innerHTML = Recht[teile[0]]();
      Recht.seite();
      return;
    }
    if (teile.length === 1 && await istUebersicht(teile[0])) { Spiel.setzeKurs(null); await zeigeUebersicht(); return; }
    if (teile.length < 2) { Spiel.setzeKurs(null); await zeigeStart(); Recht.seite(); return; }
    const [fach, jg, thema] = teile;
    Spiel.setzeKurs(fach, jg);
    await zeigeKurs(fach, jg, thema);
    Recht.seite();
  } catch (e) {
    const lokal = location.protocol === "file:"
      ? "<p>Die App muss über einen Webserver laufen, nicht per Doppelklick: <code>python3 -m http.server 8000</code></p>" : "";
    $app().innerHTML = `<div class="karte"><p class="fehler">Fehler: ${esc(e.message)}</p>${lokal}<p><a href="#/">Zur Kursübersicht</a></p></div>`;
  }
  window.scrollTo(0, 0);
}

// ---------- Startseite: alle Kurse ----------

async function zeigeStart() {
  // Keine öffentliche Kursliste: Studierende erreichen ihren Kurs über den Link der Lehrveranstaltung.
  $app().innerHTML = LERNKONZEPT;
}

// Kursübersicht unter einer nicht verlinkten Adresse. Hier steht nur deren Prüfsumme.
// Kein Zugriffsschutz: Die Kursdaten sind in einer statischen Website ohnehin öffentlich.
const UEBERSICHT = "65e81ca1527742f7197df8475e885b4c9bdb86d09b80af41f612d5b8577a9d78";
async function istUebersicht(teil) {
  if (!window.crypto?.subtle) return false;
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(teil));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("") === UEBERSICHT;
}
async function zeigeUebersicht() {
  const faecher = await ladeJson("faecher/index.json");
  document.getElementById("kurs-titel").textContent = "";
  document.title = "Alle Kurse – xuesi";
  $app().innerHTML = `<h2 style="margin-top:0">Alle Kurse</h2><div class="vl-kacheln kurs-kacheln">${faecher.flatMap((f) => (f.jahrgaenge || []).map((j) => `
    <a class="vl-kachel kurs-kachel" href="#/${esc(f.fach)}/${esc(j.id)}">
      ${f.bild ? `<img src="${esc(f.bild)}" alt="">` : `<div class="vl-platzhalter"></div>`}
      <div class="vl-kachel-titel">${esc(f.name)}</div>
      <div class="leise">${esc(j.titel || j.id)}</div>
    </a>`)).join("")}</div>`;
}

// Erklärung des Lernkonzepts für Studierende (fachunabhängig).
const LERNKONZEPT = `
<section class="karte konzept">
  <h2 style="margin-top:0">Wie xuesi funktioniert: Lernen entlang der Lernziele</h2>
  <p>Jede Vorlesung beginnt mit <strong>Lernzielen</strong>: Sie beschreiben, was du danach <em>können</em> sollst, zum Beispiel „die Phasen von CRISP-DM beschreiben“. xuesi baut darauf auf. Die Idee dahinter heißt <strong>Constructive Alignment</strong> (Biggs, 1996): Lernziele, Lernaktivitäten und Prüfung werden so aufeinander abgestimmt, dass sie dasselbe meinen.</p>

  <figure class="abb">
    <svg viewBox="0 0 640 330" role="img" aria-labelledby="abb1-titel abb1-desc" xmlns="http://www.w3.org/2000/svg">
      <title id="abb1-titel">Constructive Alignment</title>
      <desc id="abb1-desc">Dreieck aus Lernzielen, Lehr- und Lernaktivitäten und Prüfung, die aufeinander abgestimmt sind. xuesi ordnet jede Aufgabe einem Lernziel zu und bereitet auf die Prüfung vor.</desc>
      <defs><marker id="pfeil" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M1 1L9 5L1 9" fill="none" stroke="currentColor" stroke-width="1.6"/></marker></defs>
      <g class="abb-linie">
        <line x1="270" y1="98" x2="160" y2="212" marker-start="url(#pfeil)" marker-end="url(#pfeil)"/>
        <line x1="370" y1="98" x2="480" y2="212" marker-start="url(#pfeil)" marker-end="url(#pfeil)"/>
        <line x1="232" y1="262" x2="408" y2="262" marker-start="url(#pfeil)" marker-end="url(#pfeil)"/>
      </g>
      <g class="abb-knoten lz"><rect x="200" y="14" width="240" height="80" rx="10"/>
        <text x="320" y="44" class="abb-titel">Lernziele</text><text x="320" y="66" class="abb-text">Was soll ich können?</text><text x="320" y="84" class="abb-text">(Frame „Lernziele“ der Vorlesung)</text></g>
      <g class="abb-knoten akt"><rect x="12" y="216" width="220" height="96" rx="10"/>
        <text x="122" y="246" class="abb-titel">Lernaktivitäten</text><text x="122" y="268" class="abb-text">Vorlesung, Übungen,</text><text x="122" y="286" class="abb-text">Aufgaben in xuesi</text></g>
      <g class="abb-knoten pr"><rect x="408" y="216" width="220" height="96" rx="10"/>
        <text x="518" y="246" class="abb-titel">Prüfung</text><text x="518" y="268" class="abb-text">Klausur – prüft die</text><text x="518" y="286" class="abb-text">Lernziele</text></g>
      <text x="320" y="168" class="abb-mitte">Constructive</text><text x="320" y="188" class="abb-mitte">Alignment</text>
    </svg>
    <figcaption>Abb. 1: Constructive Alignment – Lernziele, Lernaktivitäten und Prüfung sind aufeinander abgestimmt. Eigene Darstellung nach Biggs (1996) und Biggs &amp; Tang (2011).</figcaption>
  </figure>

  <h3>Was das für dich heißt</h3>
  <ol>
    <li><strong>Lernziele zuerst lesen.</strong> Jedes Thema zeigt oben die Lernziele der Vorlesung. Die Aufgaben sind danach sortiert, jede Aufgabe gehört zu genau einem Lernziel.</li>
    <li><strong>Aktiv üben statt nur lesen.</strong> Sich selbst abzufragen festigt Wissen deutlich besser als erneutes Lesen (Testing Effect; Roediger &amp; Karpicke, 2006; Dunlosky et al., 2013). Versuche jede Aufgabe deshalb erst selbst, bevor du die Beispiellösung öffnest.</li>
    <li><strong>Feedback nutzen.</strong> Automatisch geprüfte Aufgaben zeigen sofort, ob du richtig liegst. Bei Freitext vergleichst du mit der Beispiellösung und den Bewertungskriterien oder holst dir Feedback von Claude oder ChatGPT. Beispiellösungen sind ohne Gewähr – prüfe sie kritisch.</li>
    <li><strong>Fortschritt je Lernziel sehen.</strong> Ein Lernziel wird durchgestrichen, sobald du alle Aufgaben dazu gelöst hast.</li>
  </ol>
  <p class="leise">Die Aufgaben prüfen die Lernziele exemplarisch. Wie genau die Klausur aussieht, bleibt offen.</p>

  <h3>Quellen</h3>
  <ul class="quellen">
    <li>Biggs, J. (1996). Enhancing teaching through constructive alignment. <em>Higher Education, 32</em>(3), 347–364. <a href="https://doi.org/10.1007/BF00138871" target="_blank" rel="noopener">doi:10.1007/BF00138871</a></li>
    <li>Biggs, J., &amp; Tang, C. (2011). <em>Teaching for quality learning at university</em> (4. Aufl.). Open University Press.</li>
    <li>Roediger, H. L., &amp; Karpicke, J. D. (2006). Test-enhanced learning: Taking memory tests improves long-term retention. <em>Psychological Science, 17</em>(3), 249–255. <a href="https://doi.org/10.1111/j.1467-9280.2006.01693.x" target="_blank" rel="noopener">doi:10.1111/j.1467-9280.2006.01693.x</a></li>
    <li>Dunlosky, J., Rawson, K. A., Marsh, E. J., Nathan, M. J., &amp; Willingham, D. T. (2013). Improving students’ learning with effective learning techniques. <em>Psychological Science in the Public Interest, 14</em>(1), 4–58. <a href="https://doi.org/10.1177/1529100612453266" target="_blank" rel="noopener">doi:10.1177/1529100612453266</a></li>
  </ul>
</section>`;

// Kernaspekte von Constructive Alignment, kompakt auf jeder Kursseite.
const KONZEPT_KURZ = `
<section class="karte konzept konzept-kurz">
  <h3 style="margin-top:0">So lernst du hier: Constructive Alignment</h3>
  <p>Lernziele, Lernaktivitäten und Prüfung sind aufeinander abgestimmt (Biggs, 1996). Für dich heißt das:</p>
  <ul>
    <li><strong>Lernziele</strong> sagen, was du nach einem Thema <em>können</em> sollst – lies sie zuerst.</li>
    <li><strong>Aufgaben</strong> gehören jeweils zu genau einem Lernziel. Erst selbst lösen, dann die Beispiellösung ansehen: Aktives Abfragen wirkt besser als erneutes Lesen.</li>
    <li><strong>Prüfung:</strong> Die Klausur prüft die Lernziele. Ein Lernziel gilt als geschafft, wenn du alle Aufgaben dazu gelöst hast.</li>
  </ul>
  <p class="leise" style="margin-bottom:0"><a href="#/">Mehr zum Lernkonzept und Quellen</a></p>
</section>`;

// ---------- Kursseite ----------

const datum = (iso) => iso ? new Date(iso + "T12:00:00").toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric" }) : "";
async function zeigeKurs(fach, jg, themaSlug) {
  const basis = `faecher/${fach}/${jg}/`;
  const kurs = await ladeJson(basis + "kurs.json");
  kursTitel = kurs.titel || fach;
  document.getElementById("kurs-titel").textContent = `${kurs.titel || fach} · ${jg}`;
  document.getElementById("kurs-titel").href = `#/${fach}/${jg}`;
  document.title = `${kurs.titel || fach} – xuesi`;

  const themen = kurs.themen || [];
  const offen = themen.filter((t) => t.freigeschaltet);
  const daten = await Promise.all(offen.map((t) => ladeJson(basis + t.datei)));
  const nachSlug = new Map(offen.map((t, i) => [slug(t), { meta: t, daten: daten[i] }]));
  const fortschritt = ladeFortschritt(fach, jg);
  aktuelleThemen = nachSlug;

  const leiste = themen.map((t) => {
    if (!t.freigeschaltet) return `<span class="thema gesperrt"><span class="thema-zeile">${t.bild ? `<img class="mini-logo" src="${basis}${esc(t.bild)}" alt="">` : ""}<span>${esc(t.titel)} · folgt</span></span></span>`;
    const q = quote(nachSlug.get(slug(t)).daten, fortschritt);
    const aktiv = slug(t) === themaSlug ? " aktiv" : "";
    return `<a class="thema${aktiv}" data-slug="${slug(t)}" href="#/${fach}/${jg}/${slug(t)}"><span class="thema-zeile">${t.bild ? `<img class="mini-logo" src="${basis}${esc(t.bild)}" alt="">` : ""}<span>${esc(t.titel)}</span></span>
      <div class="balken"><div style="width:${Math.round(q * 100)}%"></div></div></a>`;
  }).join("");

  const probe = kurs.probeklausur
    ? `<a class="thema probe${themaSlug === "probeklausur" ? " aktiv" : ""}" href="#/${fach}/${jg}/probeklausur"><span class="thema-zeile">📝 <span>Probeklausur</span></span></a>` : "";

  let inhalt;
  aktuellesThema = null;
  klausurModus = false;
  if (themaSlug === "probeklausur" && kurs.probeklausur) {
    $app().innerHTML = rahmen(leiste + probe, fach, jg, themaSlug, "");
    Probeklausur.zeige(await ladeJson(basis + kurs.probeklausur), nachSlug, fach, jg);
    return;
  }
  const thema = nachSlug.get(themaSlug);
  if (!thema) {
    inhalt = `<div class="karte"><h2 style="margin-top:0">${esc(kurs.titel || fach)}</h2>
      ${kurs.beschreibung ? md(kurs.beschreibung) : ""}
      <p class="hinweis-box">Die Aufgaben und Beispiellösungen sind KI-gestützt erstellt und können Fehler enthalten – ohne Gewähr für Korrektheit. Sie üben die Lernziele exemplarisch und sind nicht repräsentativ für Umfang, Auswahl oder Aufgaben der Klausur.</p>
      <p>${offen.length ? "Wähle ein Thema." : "Noch keine Themen freigeschaltet."}</p></div>
      ${Spiel.karte()}
      <div class="vl-kacheln">${themen.map((t) => {
        const bild = t.bild ? `<img src="${basis}${esc(t.bild)}" alt="">` : `<div class="vl-platzhalter"></div>`;
        if (!t.freigeschaltet) return `<div class="vl-kachel gesperrt">${bild}<div class="vl-kachel-titel">${esc(t.titel)}</div><div class="leise">folgt</div></div>`;
        const dt = nachSlug.get(slug(t)).daten;
        const q = quote(dt, fortschritt);
        return `<a class="vl-kachel" href="#/${fach}/${jg}/${slug(t)}">${bild}<div class="vl-kachel-titel">${esc(t.titel)}</div>
          <div class="leise">${(dt.lernziele || []).length} Lernziele · ${(dt.aufgaben || []).length} Aufgaben</div>
          ${t.hinzugefuegt ? `<div class="leise">hinzugefügt am ${datum(t.hinzugefuegt)}</div>` : ""}
          <div class="balken"><div style="width:${Math.round(q * 100)}%"></div></div></a>`;
      }).join("")}</div>
      ${KONZEPT_KURZ}`;
    $app().innerHTML = rahmen(leiste + probe, fach, jg, themaSlug, inhalt);
    return;
  }

  const d = thema.daten;
  const logo = thema.meta.bild ? `<img class="vl-logo" src="${basis}${esc(thema.meta.bild)}" alt="">` : "";
  inhalt = `<h2 class="vl-kopf" style="margin-top:0">${logo}<span>${esc(d.titel || thema.meta.titel)}${thema.meta.hinzugefuegt ? `<span class="leise vl-datum">hinzugefügt am ${datum(thema.meta.hinzugefuegt)}</span>` : ""}</span></h2>
    ${d.lernziele?.length ? `<details class="karte klappbar" data-klapp="lernziele"${istZu(fach, jg, themaSlug, "lernziele") ? "" : " open"}><summary>Lernziele dieses Themas</summary><ul>${d.lernziele.map((l) => `<li data-lz="${esc(l.id)}">${md(l.text, true)}</li>`).join("")}</ul></details>` : ""}`;
  $app().innerHTML = rahmen(leiste + probe, fach, jg, themaSlug, inhalt);
  // Nach Lernziel sortiert (Reihenfolge wie in "lernziele"), innerhalb eines Lernziels wie im JSON.
  const lzListe = d.lernziele || [];
  const rang = (a) => { const i = lzListe.findIndex((l) => l.id === a.lernziel); return i < 0 ? lzListe.length : i; };
  const sortiert = (d.aufgaben || []).map((a, i) => ({ a, i })).sort((x, y) => rang(x.a) - rang(y.a) || x.i - y.i).map((x) => x.a);
  // Je Lernziel ein einklappbarer Block; der Zustand wird pro Thema gemerkt.
  let letztes, gruppe;
  for (const a of sortiert) {
    if (a.lernziel !== letztes || !gruppe) {
      letztes = a.lernziel;
      const lz = lzListe.find((l) => l.id === a.lernziel);
      const anzahl = sortiert.filter((x) => x.lernziel === a.lernziel).length;
      gruppe = document.createElement("details");
      gruppe.className = "lz-gruppe klappbar";
      gruppe.dataset.klapp = a.lernziel || "ohne";
      gruppe.open = !istZu(fach, jg, themaSlug, gruppe.dataset.klapp);
      gruppe.innerHTML = `<summary class="lz-titel">${lz ? md(lz.text, true) : "Weitere Aufgaben"} <span class="leise">(${anzahl} ${anzahl === 1 ? "Aufgabe" : "Aufgaben"})</span></summary>`;
      document.getElementById("aufgaben").appendChild(gruppe);
    }
    haengeAufgabeAn(a, d.lernziele, fach, jg, gruppe);
  }
  document.querySelectorAll("#aufgaben details.klappbar").forEach((det) =>
    det.addEventListener("toggle", () => merkeZu(fach, jg, themaSlug, det.dataset.klapp, !det.open)));
  // Klick auf ein Lernziel oben springt zu seinen Aufgaben (Block aufklappen, hinscrollen).
  document.querySelectorAll("li[data-lz]").forEach((li) => {
    li.classList.add("lz-sprung");
    li.title = li.title || "Zu den Aufgaben dieses Lernziels springen";
    li.tabIndex = 0;
    const springe = () => {
      const gruppe = document.querySelector(`details.lz-gruppe[data-klapp="${CSS.escape(li.dataset.lz)}"]`);
      if (!gruppe) return;
      gruppe.open = true;
      gruppe.scrollIntoView({ behavior: "smooth", block: "start" });
      gruppe.classList.remove("hervorheben"); void gruppe.offsetWidth; gruppe.classList.add("hervorheben");
    };
    li.addEventListener("click", springe);
    li.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); springe(); } });
  });
  aktuellesThema = d;
  aktualisiereLernziele(fach, jg);
}

// Lernziel durchstreichen, sobald alle Teile aller Aufgaben dazu als richtig gespeichert sind.
let aktuellesThema = null;
function aktualisiereLernziele(fach, jg) {
  if (!aktuellesThema) return;
  const f = ladeFortschritt(fach, jg);
  let neu = false;
  const allesVorher = aktuellesThema._komplett;
  document.querySelectorAll("li[data-lz]").forEach((li) => {
    const aufgaben = (aktuellesThema.aufgaben || []).filter((a) => a.lernziel === li.dataset.lz);
    const fertig = aufgaben.length > 0 && aufgaben.every((a) => teileVon(a).every((t) => f[teilKey(a, t)] === "richtig"));
    // Feiern nur beim Wechsel auf "erreicht", nicht schon beim Laden der Seite.
    if (fertig && li.dataset.geprueft && !li.classList.contains("erreicht")) neu = li.dataset.lz;
    li.dataset.geprueft = "1";
    li.classList.toggle("erreicht", fertig);
    li.title = fertig ? "Alle Aufgaben zu diesem Lernziel gelöst" : "";
  });
  const komplett = quote(aktuellesThema, f) >= 1;
  if (komplett && allesVorher === false) Spiel.themaGeschafft();
  else if (neu) Spiel.lernzielGeschafft(neu);
  aktuellesThema._komplett = komplett;
}

const slug = (t) => t.datei.replace(/\.json$/, "");

// Punkte einer Aufgabe: Feld "punkte" oder Summe der Teile.
const punkteVon = (a) => a.punkte ?? (a.teile || []).reduce((x, t) => x + (t.punkte || 0), 0);
const zahl = (x) => String(Math.round(x * 10) / 10).replace(".", ",");

// Aufgabenart wie in der Klausur: rechnen (Verfahren mit gegebenen Daten durchführen),
// anwenden (Konzept auf einen Fall übertragen, interpretieren, begründen), wissen (nennen, beschreiben, Aussagen bewerten).
// Ohne Feld "art" wird sie aus den Typen geschätzt.
function artVon(a) {
  if (a.art) return a.art;
  const typen = (a.teile || [a]).map((t) => t.typ);
  return typen.includes("zahl") ? "rechnen" : typen.includes("freitext") ? "anwenden" : "wissen";
}


// Fortschrittsbalken links sofort nachziehen, ohne die Seite neu aufzubauen.
let aktuelleThemen = new Map();
function aktualisiereBalken(fach, jg) {
  const f = ladeFortschritt(fach, jg);
  for (const [s, { daten }] of aktuelleThemen) {
    const balken = document.querySelector(`.thema[data-slug="${s}"] .balken > div`);
    if (balken) balken.style.width = `${Math.round(quote(daten, f) * 100)}%`;
  }
}

function rahmen(leiste, fach, jg, aktiv, inhalt) {
  return `<div class="layout">
    <nav class="seitenleiste">
      <h3>Themen</h3>${leiste}
      <hr style="border:0;border-top:1px solid var(--rand);margin:.75rem 0">
      <p class="leise" style="margin:.5rem">Fortschritt wird nur in diesem Browser gespeichert.</p>
      <button id="reset" style="margin:0 .5rem;font-size:.8rem">Fortschritt zurücksetzen</button>
    </nav>
    <section id="aufgaben">${inhalt}</section>
  </div>`;
}

document.addEventListener("click", (e) => {
  if (e.target.id !== "reset" && !("reset" in e.target.dataset)) return;
  const [fach, jg] = location.hash.replace(/^#\/?/, "").split("/");
  if (confirm("Fortschritt für diesen Kurs löschen?")) { localStorage.removeItem(fortschrittKey(fach, jg)); localStorage.removeItem(antwortKey(fach, jg)); localStorage.removeItem(klappKey(fach, jg)); Spiel.zuruecksetzen(); route(); }
});

// ---------- Aufgaben ----------

// Eingeklappte Bereiche pro Kurs und Thema merken (Standard: alles offen).
const klappKey = (fach, jg) => `lingenlernt-ansicht:${fach}/${jg}`;
function istZu(fach, jg, thema, bereich) {
  try { return !!(JSON.parse(localStorage.getItem(klappKey(fach, jg))) || {})[`${thema}/${bereich}`]; } catch { return false; }
}
function merkeZu(fach, jg, thema, bereich, zu) {
  let z = {};
  try { z = JSON.parse(localStorage.getItem(klappKey(fach, jg))) || {}; } catch {}
  if (zu) z[`${thema}/${bereich}`] = true; else delete z[`${thema}/${bereich}`];
  localStorage.setItem(klappKey(fach, jg), JSON.stringify(z));
}

// Abbildung zu einer Aufgabe oder einem Teil: {"datei": "abbildungen/….svg", "beschreibung": "…"},
// Pfad relativ zum Kursordner. Die Beschreibung dient als Alternativtext und geht in den KI-Prompt.
function abbildung(x, fach, jg) {
  const b = x?.abbildung;
  if (!b?.datei) return "";
  const src = `faecher/${esc(fach)}/${esc(jg)}/${esc(b.datei)}`;
  // Antippen öffnet die Abbildung groß (wichtig auf dem Smartphone).
  return `<figure class="abbildung"><a href="${src}" target="_blank" rel="noopener" title="Abbildung groß öffnen"><img src="${src}" alt="${esc(b.beschreibung || "")}"></a></figure>`;
}

function haengeAufgabeAn(a, lernziele, fach, jg, ziel, info) {
  const lz = (lernziele || []).find((l) => l.id === a.lernziel);
  const karte = document.createElement("article");
  karte.className = "karte";
  karte.dataset.lernziel = a.lernziel || "";
  karte._info = { ...(info || {}), lz: lz ? (lz.kurz || lz.text) : "ohne Lernziel" };
  const kurztext = String(a.text || "").replace(/\$[^$]*\$/g, "…").replace(/[*_`#>]/g, "").replace(/\s+/g, " ").trim();
  karte.innerHTML = `<div class="marken">
      ${lz ? `<span class="lz" title="${esc(lz.text)}">Lernziel: ${esc(lz.kurz || lz.text)}</span>` : ""}
      <span class="art art-${artVon(a)}">${{ rechnen: "Rechnen", anwenden: "Anwenden", wissen: "Wissen" }[artVon(a)] || ""}</span>
      ${a.schwierigkeit ? `<span>${esc(a.schwierigkeit)}</span>` : ""}
      ${punkteVon(a) ? `<span>${zahl(punkteVon(a))} ${punkteVon(a) === 1 ? "Punkt" : "Punkte"}</span>` : ""}
      <span class="geloest-marke">✓ Gelöst</span>
      <button class="erneut" data-aktion-karte="umschalten">Erneut üben</button>
    </div>
    <div class="kurz">${esc(kurztext.length > 110 ? kurztext.slice(0, 110) + " …" : kurztext)}</div>
    ${a.teile?.length && (a.text || a.abbildung) ? `<div class="einleitung">${md(a.text || "")}${abbildung(a, fach, jg)}</div>` : ""}`;
  (ziel || document.getElementById("aufgaben")).appendChild(karte);
  for (const t of teileVon(a)) karte.appendChild(baueTeil(a, t, fach, jg));
  pruefeKarte(karte);
  karte.querySelector(".erneut").addEventListener("click", (e) => {
    const offen = karte.classList.toggle("offen");
    e.target.textContent = offen ? "Einklappen" : "Erneut üben";
  });
}

// Eine Aufgabe gilt als erledigt, wenn alle Teile als richtig gespeichert sind.
function pruefeKarte(karte) {
  if (karte.closest(".klausur")) return; // in der Probeklausur nichts einklappen
  const teile = [...karte.querySelectorAll(".teil")];
  const erledigt = teile.length > 0 && teile.every((t) => t.classList.contains("geloest"));
  if (erledigt && !karte.classList.contains("erledigt")) {
    karte.classList.add("erledigt");
    karte.classList.remove("offen");
    karte.querySelector(".erneut").textContent = "Erneut üben";
  } else if (!erledigt) karte.classList.remove("erledigt", "offen");
}

const MC_HINWEIS = "eine oder mehrere Antworten können richtig sein";
const MC_HINWEIS_IM_TEXT = /mehrere Antworten|alle zutreffenden/i;

// Vorgefüllte Frage an Claude/ChatGPT. Ohne "antwort": Erklärung der Aufgabe.
// Mit "antwort" (Freitext): Feedback zur eigenen Antwort; die Antwort geht nur beim Klick mit.
let kursTitel = "";
let klausurModus = false;
function kiPrompt(a, t, antwort) {
  const auftrag = antwort
    ? "Gib mir bitte Feedback zu meiner Antwort auf diese Übungsaufgabe: Was ist richtig, was fehlt oder ist falsch, und wie viele der angegebenen Punkte würdest du in einer Klausur geben? Verrate mir nicht einfach eine Musterantwort, sondern hilf mir, meine Antwort zu verbessern."
    : "Erkläre mir bitte Schritt für Schritt die Lösung dieser Übungsaufgabe.";
  const zeilen = [`Ich bereite mich auf eine Klausur in ${kursTitel} vor. ${auftrag} Antworte auf Deutsch, Fachbegriffe auf Englisch.`, ""];
  if (t.label && a.text) zeilen.push("Aufgabe:", a.text, "");
  if (t.label && a.abbildung?.beschreibung) zeilen.push(`Abbildung zur Aufgabe: ${a.abbildung.beschreibung}`, "");
  const p = t.label ? t.punkte : punkteVon(a);
  zeilen.push(`${t.label ? `Teilaufgabe ${t.label})` : "Aufgabe"}${p ? ` (${zahl(p)} Punkte)` : ""}:`, t.text);
  if (t.abbildung?.beschreibung) zeilen.push("", `Abbildung: ${t.abbildung.beschreibung}`);
  if (t.code) zeilen.push("", "Code:", t.code);
  if (t.optionen) zeilen.push("", `Antwortmöglichkeiten (${MC_HINWEIS}):`, ...t.optionen.map((o, i) => `${i + 1}. ${o}`));
  if (antwort) zeilen.push("", "Meine Antwort:", antwort);
  if (antwort && t.bewertung) zeilen.push("", "Bewertungsschema (bitte jedes Kriterium mit „erfüllt“ oder „nicht erfüllt“ bewerten und am Ende „Punkte: x von y“ angeben):", ...t.bewertung.map((k) => `- ${k.kriterium} (${zahl(k.punkte)} P)`));
  if (t.beispielloesung) zeilen.push("", "Beispiellösung als Orientierung (ohne Gewähr, bitte kritisch prüfen):", t.beispielloesung);
  return zeilen.join("\n");
}

const KI = {
  claude: { name: "Claude", url: "https://claude.ai/new?q=", icon: "claude" },
  chatgpt: { name: "ChatGPT", url: "https://chatgpt.com/?q=", icon: "openai" },
};
function kiLink(id, prompt, feedback) {
  const k = KI[id];
  const titel = feedback ? `Feedback von ${k.name} zu deiner Antwort` : `Mit ${k.name} erklären lassen`;
  return `<a class="ki" data-ki="${id}" href="${k.url}${encodeURIComponent(prompt)}" target="_blank" rel="noopener" title="${titel}" aria-label="${titel}"><img src="vendor/icons/${k.icon}.svg" alt=""></a>`;
}

function baueTeil(a, t, fach, jg) {
  const el = document.createElement("div");
  el.className = "teil";
  const key = teilKey(a, t);
  el._key = key;
  const label = t.label ? `<span class="teil-label">${esc(t.label)})</span>${t.punkte ? `<span class="leise"> (${zahl(t.punkte)} P)</span> ` : ""}` : "";
  const typ = t.typ || "freitext";
  let eingabe = "";

  if (typ === "lueckentext") {
    let n = 0;
    const html = md(t.text).replace(/\{\{(\d+)\}\}/g, () => `<input type="text" class="luecke" data-i="${n++}" aria-label="Lücke ${n}">`);
    el.innerHTML = `${label}${html}${abbildung(t, fach, jg)}`;
  } else {
    el.innerHTML = `${label}${md(t.text)}${abbildung(t, fach, jg)}`;
    if (typ === "code" && t.code) eingabe += `<pre><code>${esc(t.code)}</code></pre>`;
    if (typ === "multiple_choice") {
      const reihenfolge = (t.optionen || []).map((_, i) => i);
      // Immer Checkboxen: Hinweis, dass eine oder mehrere Antworten richtig sein können (falls der Text das nicht schon sagt).
      if (!MC_HINWEIS_IM_TEXT.test(`${a.text || ""} ${t.text || ""}`)) eingabe += `<p class="leise mc-hinweis">${MC_HINWEIS[0].toUpperCase() + MC_HINWEIS.slice(1)}.</p>`;
      eingabe += reihenfolge.map((i) =>
        `<label class="option"><input type="checkbox" data-i="${i}"><span>${md(t.optionen[i], true)}</span></label>`).join("");
    } else if (typ === "zahl" || (typ === "code" && t.antwort !== undefined)) {
      eingabe += `<input type="text" class="antwort" placeholder="${typ === "zahl" ? "Zahl" : "Ausgabe"}">${t.einheit ? ` ${esc(t.einheit)}` : ""}`;
    } else if (typ === "freitext" || typ === "code") {
      eingabe += `<textarea rows="4" style="width:100%;font:inherit;padding:.4rem;border-radius:8px;border:1px solid var(--rand);background:var(--flaeche);color:var(--text)" placeholder="Deine Antwort (wird nicht automatisch geprüft)"></textarea>`;
    }
  }

  const selbstkontrolle = typ === "freitext" || (typ === "code" && t.antwort === undefined);
  el.insertAdjacentHTML("beforeend", `${eingabe}
    <div class="knoepfe">
      ${selbstkontrolle ? `<button data-aktion="selbst-ja" title="Freitext wird nicht automatisch geprüft: vergleiche mit der Beispiellösung oder hol dir Feedback">Als gelöst markieren</button>` : `<button data-aktion="pruefen">Prüfen</button>`}
      <button data-aktion="loesung">Beispiellösung zeigen</button>
      ${kiLink("claude", kiPrompt(a, t), selbstkontrolle)}
      ${kiLink("chatgpt", kiPrompt(a, t), selbstkontrolle)}
      <span class="ergebnis" aria-live="polite"></span>
    </div>
    <div class="loesung" hidden>
      <div class="warnung">Beispiellösung – ohne Gewähr für Korrektheit.</div>
      ${md(t.beispielloesung || "_Keine Beispiellösung hinterlegt._")}
      ${t.erklaerung ? `<div style="margin-top:.4rem">${md(t.erklaerung)}</div>` : ""}
      ${t.bewertung ? `<div class="bewertung"><div class="bewertung-titel">Bewerte deine Antwort: Welche Kriterien erfüllt sie?</div>
        ${t.bewertung.map((k) => `<label class="option"><input type="checkbox" class="krit" data-p="${k.punkte}"><span>${md(k.kriterium, true)} <span class="leise">(${zahl(k.punkte)} P)</span></span></label>`).join("")}
        <div class="krit-summe"></div></div>` : ""}
      ${selbstkontrolle ? `<div class="knoepfe"><button data-aktion="selbst-ja">Hatte ich richtig</button><button data-aktion="selbst-nein">Noch nicht</button></div>` : ""}
    </div>`);
  const maxPunkte = t.label ? (t.punkte || 0) : punkteVon(a);
  const kritSumme = () => [...el.querySelectorAll(".krit")].filter((c) => c.checked).reduce((x, c) => x + Number(c.dataset.p), 0);
  el.querySelectorAll(".krit").forEach((c) => c.addEventListener("change", () => {
    el.querySelector(".krit-summe").textContent = `${zahl(kritSumme())} von ${zahl(maxPunkte)} Punkten`;
  }));

  const ergebnis = el.querySelector(".ergebnis");

  // Antworten wiederherstellen und bei jeder Änderung speichern.
  const leseEingabe = () => {
    if (typ === "multiple_choice") return [...el.querySelectorAll("input[type=checkbox]")].filter((c) => c.checked).map((c) => +c.dataset.i);
    if (typ === "lueckentext") return [...el.querySelectorAll(".luecke")].map((f) => f.value);
    return (el.querySelector(".antwort") || el.querySelector("textarea"))?.value ?? "";
  };
  const inKlausur = klausurModus; // Probeklausur: leeres Blatt, Übungsantworten bleiben unberührt
  const gespeichert = inKlausur ? undefined : ladeAntworten(fach, jg)[key];
  if (gespeichert !== undefined) {
    if (typ === "multiple_choice") el.querySelectorAll("input[type=checkbox]").forEach((c) => { c.checked = gespeichert.includes(+c.dataset.i); });
    else if (typ === "lueckentext") el.querySelectorAll(".luecke").forEach((f, i) => { f.value = gespeichert[i] ?? ""; });
    else { const f = el.querySelector(".antwort") || el.querySelector("textarea"); if (f) f.value = gespeichert; }
  }
  const status = inKlausur ? undefined : ladeFortschritt(fach, jg)[key];
  if (status) {
    ergebnis.className = "ergebnis " + (status === "richtig" ? "gut" : "schlecht");
    ergebnis.textContent = status === "richtig" ? (selbstkontrolle ? "Als gelöst markiert" : "Richtig") : "Noch nicht richtig";
  }
  el.addEventListener("input", () => inKlausur || speichereAntwort(fach, jg, key, leseEingabe()));
  el.addEventListener("change", () => inKlausur || speichereAntwort(fach, jg, key, leseEingabe()));
  if (status === "richtig") el.classList.add("geloest");
  const kennung = `${a.id}${t.label ? `-${t.label}` : ""}`;
  const melde = (ok, text) => {
    Recht.zaehle(`${ok ? "richtig" : "falsch"}/${kennung}`);
    ergebnis.className = "ergebnis " + (ok ? "gut" : "schlecht");
    ergebnis.textContent = text;
    // Die Probeklausur überschreibt keinen Übungsfortschritt mit "falsch".
    if (ok || !inKlausur) setzeFortschritt(fach, jg, key, ok ? "richtig" : "falsch", ergebnis);
    if (!ok) Spiel.falsch(el);
    else { el.classList.remove("jubel"); void el.offsetWidth; el.classList.add("jubel"); }
    el.classList.toggle("geloest", ok);
    aktualisiereBalken(fach, jg);
    aktualisiereLernziele(fach, jg);
    // Kurz stehen lassen, damit man das Ergebnis noch sieht, dann einklappen.
    const karte = el.closest(".karte");
    if (karte && !karte.classList.contains("offen")) setTimeout(() => pruefeKarte(karte), ok ? 1200 : 0);
    else if (karte) pruefeKarte(karte);
  };

  // Freitext: Beim Klick auf ein KI-Icon die eigene Antwort für das Feedback mitschicken.
  if (selbstkontrolle) {
    el.querySelectorAll("a.ki").forEach((link) => link.addEventListener("click", (e) => {
      const antwort = el.querySelector("textarea")?.value.trim();
      if (!antwort) {
        e.preventDefault();
        ergebnis.className = "ergebnis schlecht";
        ergebnis.textContent = "Schreib zuerst deine Antwort, dann gibt es Feedback.";
        return;
      }
      link.href = KI[link.dataset.ki].url + encodeURIComponent(kiPrompt(a, t, antwort));
    }));
    el.querySelector("textarea")?.addEventListener("input", () => { if (ergebnis.textContent.startsWith("Schreib")) ergebnis.textContent = ""; });
  }

  el.querySelectorAll("a.ki").forEach((link) => link.addEventListener("click", (e) => {
    if (!e.defaultPrevented) Recht.zaehle(`ki-hilfe/${link.dataset.ki}/${kennung}`);
  }));
  el._melde = melde;
  el.addEventListener("click", (e) => {
    const aktion = e.target.dataset?.aktion;
    if (!aktion) return;
    if (aktion === "loesung") {
      el.querySelector(".loesung").hidden = false; e.target.hidden = true;
      // Beim Abgeben der Probeklausur öffnen sich alle Lösungen automatisch: nicht mitzählen.
      if (e.isTrusted) Recht.zaehle(`loesung/${kennung}`);
    }
    if (aktion === "selbst-ja") melde(true, "Als gelöst markiert");
    if (aktion === "selbst-nein") melde(false, "Zum Wiederholen markiert");
    if (aktion !== "pruefen") return;

    if (typ === "multiple_choice") {
      const gewaehlt = [...el.querySelectorAll("input[type=checkbox]")].filter((c) => c.checked).map((c) => +c.dataset.i);
      if (!gewaehlt.length) { ergebnis.className = "ergebnis schlecht"; ergebnis.textContent = "Wähle mindestens eine Antwort."; return; }
      const soll = [...(t.richtig || [])].sort().join(",");
      melde(gewaehlt.sort().join(",") === soll, gewaehlt.sort().join(",") === soll ? "Richtig" : "Noch nicht richtig");
    } else if (typ === "zahl") {
      const wert = zahlLesen(el.querySelector(".antwort").value);
      if (Number.isNaN(wert)) { ergebnis.className = "ergebnis schlecht"; ergebnis.textContent = "Gib eine Zahl ein."; return; }
      const tol = t.toleranz ?? Math.max(1e-9, Math.abs(t.antwort) * 1e-6);
      melde(Math.abs(wert - t.antwort) <= tol, Math.abs(wert - t.antwort) <= tol ? "Richtig" : "Noch nicht richtig");
    } else if (typ === "code") {
      const ok = norm(el.querySelector(".antwort").value) === norm(t.antwort);
      melde(ok, ok ? "Richtig" : "Noch nicht richtig");
    } else if (typ === "lueckentext") {
      const felder = [...el.querySelectorAll(".luecke")];
      let alle = true, tippfehler = false;
      felder.forEach((f, i) => {
        const v = lueckeVergleich(f.value, t.luecken?.[i] || []);
        f.style.borderColor = v ? "var(--gut)" : "var(--schlecht)";
        f.title = v?.art === "tippfehler" ? `Fast richtig geschrieben: ${v.loesung}` : "";
        tippfehler = tippfehler || v?.art === "tippfehler";
        alle = alle && !!v;
      });
      melde(alle, !alle ? "Nicht alle Lücken richtig" : tippfehler ? "Alle Lücken richtig (kleine Schreibfehler toleriert)" : "Alle Lücken richtig");
    }
  });
  return el;
}

