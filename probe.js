"use strict";

// ---------- Probeklausur: zufällige Zusammenstellung aus den Aufgaben der Themen ----------

const Probeklausur = (() => {
  const mischen = (l) => l.map((x) => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  const summe = (l) => l.reduce((x, e) => x + punkteVon(e.a), 0);

  // Wählt Aufgaben bis zum Punktziel; Lernziele mit bisher wenigen Punkten kommen zuerst.
  function waehle(pool, ziel, gewaehlt) {
    let rest = ziel;
    const je = (lz) => summe(gewaehlt.filter((e) => e.lz === lz));
    let offen = mischen(pool);
    while (rest > 0.5) {
      offen = offen.filter((e) => punkteVon(e.a) <= rest + 1);
      if (!offen.length) break;
      // Bei Gleichstand: Verständnisaufgaben eher kurz, damit mehr Lernziele Platz haben.
      const besser = (x, b) => artVon(x.a) !== "rechnen" && punkteVon(x.a) < punkteVon(b.a);
      const e = offen.reduce((b, x) => (je(x.lz) < je(b.lz) || (je(x.lz) === je(b.lz) && besser(x, b) && Math.random() < 0.7) ? x : b));
      offen.splice(offen.indexOf(e), 1);
      gewaehlt.push(e);
      rest -= punkteVon(e.a);
    }
  }

  // Umfang ergibt sich aus den freigeschalteten Themen. Ein Thema ohne Eintrag zählt wie der Durchschnitt.
  // Eine ganze Klausur (105 Punkte, 90 Minuten) ist die Obergrenze.
  function plan(k, themen) {
    const werte = Object.values(k.themen);
    const mittel = werte.reduce((x, w) => x + w, 0) / werte.length;
    const liste = [...themen.keys()].map((s) => [s, k.themen[s] ?? mittel]);
    const roh = liste.reduce((x, [, w]) => x + w, 0);
    const voll = Math.min(105, Math.round(roh));
    const gesamt = Math.round(voll * (k.umfang ?? 1)); // "umfang" < 1: Zeit zum Lesen der Aufgaben
    return {
      punkte: [gesamt - 2, gesamt + 2],
      minuten: Math.min(90, Math.round((voll * 0.86) / 5) * 5),
      anteile: liste.map(([s, w]) => [s, w / roh]),
    };
  }

  // Viele Zufallsversuche, der mit den kleinsten Abweichungen gewinnt.
  function ziehe(k, themen) {
    const { punkte: [min, max], anteile } = plan(k, themen);
    const teile = anteile.map(([s, anteil]) => ({
      s, anteil,
      pool: (themen.get(s).daten.aufgaben || []).filter((a) => punkteVon(a) > 0).map((a) => ({ a, s, lz: `${s}/${a.lernziel}` })),
    }));
    const alleLz = new Set(teile.flatMap((t) => t.pool.map((e) => e.lz)));
    const rechnet = (e) => artVon(e.a) === "rechnen";
    // Themen ohne Rechenaufgaben sind rein qualitativ; die übrigen gleichen das aus.
    const mitRechnen = teile.filter((t) => t.pool.some(rechnet)).reduce((x, t) => x + t.anteil, 0);
    const quote = Math.min(1, k.quantitativ / (mitRechnen || 1));
    let beste = null;
    for (let versuch = 0; versuch < 800; versuch++) {
      const gesamt = min + Math.random() * (max - min);
      let liste = [], fehler = 0;
      for (const t of teile) {
        const ziel = gesamt * t.anteil;
        const wahl = [];
        if (t.pool.some(rechnet)) waehle(t.pool.filter(rechnet), ziel * quote, wahl);
        waehle(t.pool.filter((e) => !rechnet(e)), ziel - summe(wahl), wahl);
        fehler += Math.max(0, Math.abs(summe(wahl) - ziel) - ziel * k.toleranz) * 5;
        liste = liste.concat(wahl);
      }
      const p = summe(liste);
      fehler += Math.max(0, min - p, p - max) * 20;
      fehler += Math.abs(summe(liste.filter(rechnet)) / p - k.quantitativ) * 100;
      // Ziel: 80–90 % der Lernziele, möglichst wenige Aufgaben darüber hinaus.
      fehler += Math.max(0, Math.ceil(alleLz.size * 0.8) - new Set(liste.map((e) => e.lz)).size) * 30;
      fehler += liste.length * 0.8;
      if (!beste || fehler < beste.fehler) beste = { liste, fehler };
    }
    // Reihenfolge wie die Themen, innerhalb nach Lernziel.
    const rang = teile.map((t) => t.s);
    return beste.liste.sort((x, y) => rang.indexOf(x.s) - rang.indexOf(y.s) || x.lz.localeCompare(y.lz));
  }

  let uhr = null;
  const stoppe = () => { clearInterval(uhr); uhr = null; };

  function zeige(k, themen, fach, jg) {
    stoppe();
    const { punkte, minuten } = plan(k, themen);
    const ziel = document.getElementById("aufgaben");
    ziel.innerHTML = `<div class="karte"><h2 style="margin-top:0">📝 Probeklausur</h2>
      <ul>
        <li><strong>Punkte:</strong> ca. ${Math.round((punkte[0] + punkte[1]) / 2)}</li>
        <li><strong>Dauer:</strong> ca. ${minuten} Minuten</li>
        <li><strong>Themen:</strong> ${[...themen.values()].map((t) => esc(t.meta.titel.replace(/^\d+\s*·\s*/, ""))).join(", ")}</li>
      </ul>
      <p>Jede Probeklausur wird neu zusammengestellt.</p>
      <p>Lösungen und Auswertung gibt es erst nach der Abgabe. Beim Verlassen oder Neuladen der Seite geht die Probeklausur verloren.</p>
      <p class="hinweis-box">KI-gestützt erstellt, ohne Gewähr. Die Zusammenstellung ist nicht repräsentativ für Umfang, Auswahl oder Aufgaben der Klausur.</p>
      <button data-start>Probeklausur starten</button></div>`;
    ziel.querySelector("[data-start]").addEventListener("click", () => starte(k, themen, fach, jg, ziel));
  }

  function starte(k, themen, fach, jg, ziel) {
    Recht.zaehle(`probeklausur-gestartet/${fach}`);
    const liste = ziehe(k, themen);
    const max = summe(liste);
    ziel.innerHTML = `<div class="klausur laeuft"><div class="klausur-kopf karte"><strong>${zahl(max)} Punkte · ${liste.length} Aufgaben</strong><span class="klausur-uhr"></span><button data-abgeben>Abgeben</button></div></div>`;
    const blatt = ziel.firstElementChild;
    klausurModus = true;
    liste.forEach((e, i) => {
      const h = document.createElement("h3");
      h.textContent = `Aufgabe ${i + 1} (${zahl(punkteVon(e.a))} P)`;
      blatt.appendChild(h);
      haengeAufgabeAn(e.a, themen.get(e.s).daten.lernziele, fach, jg, blatt, { slug: e.s });
    });
    klausurModus = false;

    const ende = Date.now() + plan(k, themen).minuten * 60000;
    const anzeige = blatt.querySelector(".klausur-uhr");
    const tick = () => {
      if (!anzeige.isConnected) return stoppe();
      const s = Math.round((ende - Date.now()) / 1000);
      anzeige.textContent = s >= 0 ? `⏱ ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "⏱ Zeit abgelaufen";
    };
    tick();
    uhr = setInterval(tick, 1000);

    const knopf = blatt.querySelector("[data-abgeben]");
    knopf.addEventListener("click", () => {
      if (!confirm("Probeklausur abgeben?")) return;
      stoppe();
      Recht.zaehle(`probeklausur-abgegeben/${fach}`);
      knopf.hidden = true;
      blatt.classList.remove("laeuft");
      // Automatisch prüfbare Teile werten, dann alle Beispiellösungen öffnen.
      blatt.querySelectorAll('[data-aktion="pruefen"]').forEach((b) => b.click());
      blatt.querySelectorAll('[data-aktion="loesung"]').forEach((b) => b.click());
      auswerten();
      blatt.addEventListener("change", auswerten);
      blatt.addEventListener("click", () => setTimeout(auswerten));
      window.scrollTo({ top: 0 });
    });

    // Punkte: automatisch geprüfte Teile voll bei "richtig", Freitext nach angekreuzten Kriterien.
    function auswerten() {
      let p = 0;
      blatt.querySelectorAll("article").forEach((karte, i) => {
        const a = liste[i].a;
        karte.querySelectorAll(".teil").forEach((el, j) => {
          const t = teileVon(a)[j];
          const wert = t.label ? t.punkte || 0 : punkteVon(a);
          const kriterien = el.querySelectorAll(".krit");
          if (kriterien.length) kriterien.forEach((c) => { if (c.checked) p += Number(c.dataset.p); });
          else if (el.classList.contains("geloest")) p += wert;
        });
      });
      anzeige.textContent = `Ergebnis: ${zahl(p)} von ${zahl(max)} Punkten (${Math.round((p / max) * 100)} %) – Freitext unten selbst bewerten`;
    }
  }

  return { zeige, ziehe };
})();
