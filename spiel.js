"use strict";

// ---------- Gamification: XP, Level, Lernserie, Erfolge, Feedback ----------
// Alles lokal im Browser (localStorage), je Kurs. Keine Bestenliste, kein Vergleich mit anderen.

const Spiel = (() => {
  const XP_JE_TEIL = 10;
  const XP_JE_LEVEL = 100;
  const ruhig = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let kurs = null; // "fach/jg"

  const key = () => `lingenlernt-spiel:${kurs}`;
  const lade = () => { try { return JSON.parse(localStorage.getItem(key())) || {}; } catch { return {}; } };
  const speichere = (s) => localStorage.setItem(key(), JSON.stringify(s));
  const heute = () => new Date().toLocaleDateString("sv-SE"); // JJJJ-MM-TT, lokale Zeit
  const gestern = () => { const d = new Date(); d.setDate(d.getDate() - 1); return d.toLocaleDateString("sv-SE"); };

  const ERFOLGE = {
    erste: { icon: "🌱", titel: "Erster Schritt", text: "Erste Aufgabe gelöst" },
    zehn: { icon: "🎯", titel: "Warmgelaufen", text: "10 Aufgabenteile gelöst" },
    fuenfzig: { icon: "🚀", titel: "Durchstarter", text: "50 Aufgabenteile gelöst" },
    lernziel: { icon: "🏅", titel: "Lernziel gemeistert", text: "Alle Aufgaben zu einem Lernziel gelöst" },
    thema: { icon: "🏆", titel: "Thema komplett", text: "Alle Aufgaben eines Themas gelöst" },
    serie3: { icon: "🔥", titel: "Dranbleiben", text: "3 Tage in Folge geübt" },
    serie7: { icon: "⚡", titel: "Eine Woche am Stück", text: "7 Tage in Folge geübt" },
  };

  const level = (xp) => Math.floor(xp / XP_JE_LEVEL) + 1;

  function setzeKurs(fach, jg) {
    kurs = fach && jg ? `${fach}/${jg}` : null;
    zeichneHud();
  }

  // Serie: zählt Tage in Folge mit mindestens einem gelösten Teil.
  function aktualisiereSerie(s) {
    const t = heute();
    if (s.letzterTag === t) return;
    s.serie = s.letzterTag === gestern() ? (s.serie || 0) + 1 : 1;
    s.letzterTag = t;
    if (s.serie >= 3) erfolg(s, "serie3");
    if (s.serie >= 7) erfolg(s, "serie7");
  }
  // Zeigt die Serie nur, solange sie noch läuft (heute oder gestern geübt).
  const aktiveSerie = (s) => (s.letzterTag === heute() || s.letzterTag === gestern() ? s.serie || 0 : 0);

  function erfolg(s, id) {
    s.erfolge = s.erfolge || [];
    if (s.erfolge.includes(id)) return;
    s.erfolge.push(id);
    const e = ERFOLGE[id];
    setTimeout(() => toast(`${e.icon} <strong>${e.titel}</strong><br><span>${e.text}</span>`, "erfolg"), 700);
  }

  // Ein Teil wurde zum ersten Mal richtig gelöst.
  function geloest(quelle) {
    if (!kurs) return;
    const s = lade();
    const vorher = level(s.xp || 0);
    s.xp = (s.xp || 0) + XP_JE_TEIL;
    s.geloest = (s.geloest || 0) + 1;
    aktualisiereSerie(s);
    if (s.geloest >= 1) erfolg(s, "erste");
    if (s.geloest >= 10) erfolg(s, "zehn");
    if (s.geloest >= 50) erfolg(s, "fuenfzig");
    speichere(s);
    if (quelle) schwebeXp(quelle, `+${XP_JE_TEIL} XP`);
    zeichneHud(true);
    if (level(s.xp) > vorher) {
      konfetti();
      toast(`🎉 <strong>Level ${level(s.xp)}</strong><br><span>Weiter so!</span>`, "level");
    }
    vibriere(25);
  }

  function lernzielGeschafft(id) {
    if (!kurs) return;
    const s = lade();
    const schonMal = (s.erfolge || []).includes("lernziel");
    erfolg(s, "lernziel"); speichere(s);
    konfetti();
    if (schonMal) toast("🏅 <strong>Lernziel geschafft!</strong><br><span>Alle Aufgaben dazu gelöst.</span>", "erfolg");
  }
  function themaGeschafft() {
    if (!kurs) return;
    const s = lade(); erfolg(s, "thema"); speichere(s);
    konfetti(220);
  }
  function falsch(el) {
    vibriere([20, 50, 20]);
    if (ruhig() || !el) return;
    el.classList.remove("wackeln"); void el.offsetWidth; el.classList.add("wackeln");
  }
  function zuruecksetzen() { if (kurs) localStorage.removeItem(key()); zeichneHud(); }

  // ---------- Anzeige ----------

  function zeichneHud(puls) {
    let hud = document.getElementById("hud");
    if (!kurs) { if (hud) hud.remove(); return; }
    if (!hud) {
      hud = document.createElement("a");
      hud.id = "hud";
      hud.className = "hud";
      hud.title = "Dein Spielstand – Erfolge ansehen";
      document.querySelector(".kopf").appendChild(hud);
    }
    hud.href = `#/${kurs}`;
    const s = lade();
    const xp = s.xp || 0;
    const anteil = (xp % XP_JE_LEVEL) / XP_JE_LEVEL;
    const serie = aktiveSerie(s);
    hud.innerHTML = `<span class="hud-level">Lv ${level(xp)}</span>
      <span class="hud-xp"><span class="hud-xp-balken" style="width:${Math.round(anteil * 100)}%"></span></span>
      <span class="hud-serie${serie ? "" : " aus"}" title="Tage in Folge geübt">🔥 ${serie}</span>`;
    if (puls && !ruhig()) { hud.classList.remove("puls"); void hud.offsetWidth; hud.classList.add("puls"); }
  }

  // Übersicht für die Kursseite.
  function karte() {
    if (!kurs) return "";
    const s = lade();
    const xp = s.xp || 0;
    const da = new Set(s.erfolge || []);
    return `<div class="karte spielstand">
      <div class="spielstand-kopf">
        <div class="spielstand-level"><span>Level</span><strong>${level(xp)}</strong></div>
        <div style="flex:1">
          <div class="leise">${xp} XP · noch ${XP_JE_LEVEL - (xp % XP_JE_LEVEL)} XP bis Level ${level(xp) + 1}</div>
          <div class="balken dick"><div style="width:${Math.round(((xp % XP_JE_LEVEL) / XP_JE_LEVEL) * 100)}%"></div></div>
          <div class="leise">🔥 ${aktiveSerie(s)} ${aktiveSerie(s) === 1 ? "Tag" : "Tage"} in Folge · ${s.geloest || 0} Aufgabenteile gelöst</div>
        </div>
      </div>
      <div class="abzeichen">${Object.entries(ERFOLGE).map(([id, e]) =>
        `<div class="abzeichen-eintrag${da.has(id) ? " da" : ""}" title="${e.text}"><span class="abzeichen-icon">${e.icon}</span><span>${e.titel}</span></div>`).join("")}</div>
      <p class="leise" style="margin:.75rem 0 0">Spielstand und Fortschritt werden nur in diesem Browser gespeichert. <button data-reset style="font-size:.8rem;margin-left:.25rem">Zurücksetzen</button></p>
    </div>`;
  }

  function toast(html, art = "") {
    let box = document.getElementById("toasts");
    if (!box) { box = document.createElement("div"); box.id = "toasts"; box.setAttribute("aria-live", "polite"); document.body.appendChild(box); }
    const t = document.createElement("div");
    t.className = `toast ${art}`;
    t.innerHTML = html;
    box.appendChild(t);
    while (box.children.length > 3) box.firstElementChild.remove();
    setTimeout(() => t.classList.add("weg"), 3200);
    setTimeout(() => t.remove(), 3700);
  }

  function schwebeXp(el, text) {
    if (ruhig()) return;
    const r = el.getBoundingClientRect();
    const f = document.createElement("div");
    f.className = "xp-flug";
    f.textContent = text;
    f.style.left = `${r.left + r.width / 2}px`;
    f.style.top = `${r.top + window.scrollY}px`;
    document.body.appendChild(f);
    setTimeout(() => f.remove(), 1100);
  }

  function vibriere(muster) { try { if (navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(muster); } catch {} }

  // Leichtgewichtiges Konfetti auf einem Canvas, ohne Bibliothek.
  function konfetti(anzahl = 120) {
    if (ruhig()) return;
    const c = document.createElement("canvas");
    c.className = "konfetti";
    const ctx = c.getContext("2d");
    const dpr = window.devicePixelRatio || 1;
    c.width = innerWidth * dpr; c.height = innerHeight * dpr;
    ctx.scale(dpr, dpr);
    document.body.appendChild(c);
    const farben = ["#3c3489", "#8ab4f8", "#f2d28a", "#2e7d32", "#b3261e", "#cecbf6"];
    const teile = Array.from({ length: anzahl }, () => ({
      x: innerWidth / 2 + (Math.random() - 0.5) * 120, y: innerHeight * 0.35,
      vx: (Math.random() - 0.5) * 14, vy: -Math.random() * 13 - 4,
      w: 6 + Math.random() * 6, h: 4 + Math.random() * 4, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
      f: farben[(Math.random() * farben.length) | 0],
    }));
    const start = performance.now();
    (function bild(jetzt) {
      const t = jetzt - start;
      ctx.clearRect(0, 0, innerWidth, innerHeight);
      for (const p of teile) {
        p.vy += 0.35; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        ctx.save(); ctx.globalAlpha = Math.max(0, 1 - t / 1800);
        ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.f; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore();
      }
      if (t < 1800) requestAnimationFrame(bild); else c.remove();
    })(start);
  }

  return { setzeKurs, geloest, falsch, lernzielGeschafft, themaGeschafft, zuruecksetzen, karte, toast, konfetti };
})();
