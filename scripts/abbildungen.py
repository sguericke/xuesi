"""Kleine SVG-Bausteine für Aufgabenabbildungen (Boxplot, Scatter, Linien). Ohne Abhängigkeiten."""
import random

FONT = 'font-family="system-ui, -apple-system, Segoe UI, sans-serif"'
TXT = "#222"
GRID = "#d9dde3"
BLAU = "#2f5fa8"
ROT = "#c0392b"
ORANGE = "#d9822b"


def svg(w, h, inhalt):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" {FONT} font-size="13">\n'
            f'<rect width="{w}" height="{h}" fill="#fff"/>\n{inhalt}\n</svg>\n')


def zahl(v, d):
    s = f"{v:.{d}f}"
    return s.replace(".", ",")


def boxplot(lo, hi, schritt, q1, med, q3, wl, wh, punkte, einheit, titel, dez=0, w=560, h=170):
    """Horizontaler Boxplot mit beschrifteter Achse und Hilfslinien."""
    x0, x1 = 40, w - 30
    sx = lambda v: x0 + (v - lo) / (hi - lo) * (x1 - x0)
    yb, hb = 70, 44  # Box oben, Höhe
    ym = yb + hb / 2
    out = [f'<text x="{w/2}" y="24" text-anchor="middle" fill="{TXT}" font-weight="600">{titel}</text>']
    n = round((hi - lo) / schritt)
    for i in range(n + 1):
        v = lo + i * schritt
        x = sx(v)
        out.append(f'<line x1="{x:.1f}" y1="40" x2="{x:.1f}" y2="{h-38}" stroke="{GRID}"/>')
        out.append(f'<text x="{x:.1f}" y="{h-20}" text-anchor="middle" fill="{TXT}" font-size="12">{zahl(v, dez)}</text>')
    out.append(f'<line x1="{x0}" y1="{h-38}" x2="{x1}" y2="{h-38}" stroke="{TXT}"/>')
    out.append(f'<text x="{w/2}" y="{h-4}" text-anchor="middle" fill="{TXT}" font-size="12">{einheit}</text>')
    st = f'stroke="{BLAU}" stroke-width="2"'
    out.append(f'<line x1="{sx(wl):.1f}" y1="{ym}" x2="{sx(q1):.1f}" y2="{ym}" {st}/>')
    out.append(f'<line x1="{sx(q3):.1f}" y1="{ym}" x2="{sx(wh):.1f}" y2="{ym}" {st}/>')
    for v in (wl, wh):
        out.append(f'<line x1="{sx(v):.1f}" y1="{yb+10}" x2="{sx(v):.1f}" y2="{yb+hb-10}" {st}/>')
    out.append(f'<rect x="{sx(q1):.1f}" y="{yb}" width="{sx(q3)-sx(q1):.1f}" height="{hb}" fill="{BLAU}" fill-opacity=".15" {st}/>')
    out.append(f'<line x1="{sx(med):.1f}" y1="{yb}" x2="{sx(med):.1f}" y2="{yb+hb}" stroke="{BLAU}" stroke-width="3"/>')
    for v in punkte:
        out.append(f'<circle cx="{sx(v):.1f}" cy="{ym}" r="4.5" fill="none" stroke="{ROT}" stroke-width="2"/>')
    return svg(w, h, "\n".join(out))


def panel(px, py, pw, ph, punkte, titel, xl="", yl="", marker=None, achsen=None):
    """Scatter-Panel. punkte: Liste (x, y[, klasse]); Koordinaten in [0,1] oder mit achsen=(xlo,xhi,ylo,yhi)."""
    xlo, xhi, ylo, yhi = achsen or (0, 1, 0, 1)
    sx = lambda v: px + (v - xlo) / (xhi - xlo) * pw
    sy = lambda v: py + ph - (v - ylo) / (yhi - ylo) * ph
    out = [f'<rect x="{px}" y="{py}" width="{pw}" height="{ph}" fill="none" stroke="{TXT}"/>',
           f'<text x="{px + pw/2}" y="{py - 8}" text-anchor="middle" fill="{TXT}" font-weight="600">{titel}</text>']
    if xl:
        out.append(f'<text x="{px + pw/2}" y="{py + ph + 18}" text-anchor="middle" fill="{TXT}" font-size="12">{xl}</text>')
    if yl:
        out.append(f'<text x="{px - 10}" y="{py + ph/2}" text-anchor="middle" fill="{TXT}" font-size="12" transform="rotate(-90 {px - 10} {py + ph/2})">{yl}</text>')
    for p in punkte:
        x, y = sx(p[0]), sy(p[1])
        k = p[2] if len(p) > 2 else 0
        if k == 1:
            out.append(f'<path d="M{x-4:.1f} {y-4:.1f}L{x+4:.1f} {y+4:.1f}M{x-4:.1f} {y+4:.1f}L{x+4:.1f} {y-4:.1f}" stroke="{ROT}" stroke-width="2"/>')
        else:
            out.append(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="3.2" fill="{BLAU}" fill-opacity=".75"/>')
    if marker:
        x, y, txt = marker
        out.append(f'<circle cx="{sx(x):.1f}" cy="{sy(y):.1f}" r="6" fill="none" stroke="{ROT}" stroke-width="2.5"/>')
        out.append(f'<text x="{sx(x)+10:.1f}" y="{sy(y)+4:.1f}" fill="{ROT}" font-weight="700">{txt}</text>')
    return out


def wolke(n, cx, cy, sx, sy, rho, seed):
    """Normalverteilte 2D-Punkte mit Korrelation rho, deterministisch."""
    r = random.Random(seed)
    pts = []
    for _ in range(n):
        a, b = r.gauss(0, 1), r.gauss(0, 1)
        y = rho * a + (1 - rho ** 2) ** 0.5 * b
        pts.append((cx + sx * a, cy + sy * y))
    return pts


def kumuliert(werte, titel, w=560, h=260):
    """Linien-/Punktdiagramm der kumulierten erklärten Varianz in %, Werte beschriftet."""
    x0, x1, y0, y1 = 60, w - 30, 40, h - 50
    n = len(werte)
    sx = lambda i: x0 + (i + 0.5) / n * (x1 - x0)
    sy = lambda v: y1 - v / 100 * (y1 - y0)
    out = [f'<text x="{w/2}" y="22" text-anchor="middle" fill="{TXT}" font-weight="600">{titel}</text>']
    for v in range(0, 101, 20):
        out.append(f'<line x1="{x0}" y1="{sy(v):.1f}" x2="{x1}" y2="{sy(v):.1f}" stroke="{GRID}"/>')
        out.append(f'<text x="{x0-8}" y="{sy(v)+4:.1f}" text-anchor="end" fill="{TXT}" font-size="12">{v} %</text>')
    out.append(f'<line x1="{x0}" y1="{y1}" x2="{x1}" y2="{y1}" stroke="{TXT}"/>')
    pfad = " ".join(f"{'M' if i == 0 else 'L'}{sx(i):.1f} {sy(v):.1f}" for i, v in enumerate(werte))
    out.append(f'<path d="{pfad}" fill="none" stroke="{BLAU}" stroke-width="2.5"/>')
    for i, v in enumerate(werte):
        out.append(f'<circle cx="{sx(i):.1f}" cy="{sy(v):.1f}" r="4.5" fill="{BLAU}"/>')
        out.append(f'<text x="{sx(i):.1f}" y="{sy(v)-10:.1f}" text-anchor="middle" fill="{TXT}" font-size="12" font-weight="600">{v} %</text>')
        out.append(f'<text x="{sx(i):.1f}" y="{y1+18}" text-anchor="middle" fill="{TXT}" font-size="12">{i+1}</text>')
    out.append(f'<text x="{(x0+x1)/2}" y="{h-8}" text-anchor="middle" fill="{TXT}" font-size="12">Anzahl Hauptkomponenten</text>')
    return svg(w, h, "\n".join(out))


def linien(werte, titel, xl, yl, ylo, yhi, schritt, xwerte=None, dez=0, beschriften=True, w=560, h=280):
    """Linien-/Punktdiagramm, z. B. Elbow-Kurve (J über K) oder k-distance graph. Werte optional beschriftet."""
    x0, x1, y0, y1 = 70, w - 30, 40, h - 50
    n = len(werte)
    xwerte = xwerte or list(range(1, n + 1))
    sx = lambda i: x0 + (i + 0.5) / n * (x1 - x0)
    sy = lambda v: y1 - (v - ylo) / (yhi - ylo) * (y1 - y0)
    out = [f'<text x="{w/2}" y="22" text-anchor="middle" fill="{TXT}" font-weight="600">{titel}</text>']
    v = ylo
    while v <= yhi + 1e-9:
        out.append(f'<line x1="{x0}" y1="{sy(v):.1f}" x2="{x1}" y2="{sy(v):.1f}" stroke="{GRID}"/>')
        out.append(f'<text x="{x0-8}" y="{sy(v)+4:.1f}" text-anchor="end" fill="{TXT}" font-size="12">{zahl(v, dez)}</text>')
        v += schritt
    out.append(f'<line x1="{x0}" y1="{y1}" x2="{x1}" y2="{y1}" stroke="{TXT}"/>')
    out.append(f'<line x1="{x0}" y1="{y0}" x2="{x0}" y2="{y1}" stroke="{TXT}"/>')
    pfad = " ".join(f"{'M' if i == 0 else 'L'}{sx(i):.1f} {sy(v):.1f}" for i, v in enumerate(werte))
    out.append(f'<path d="{pfad}" fill="none" stroke="{BLAU}" stroke-width="2.5"/>')
    jede = max(1, n // 12)
    for i, v in enumerate(werte):
        out.append(f'<circle cx="{sx(i):.1f}" cy="{sy(v):.1f}" r="{4.5 if n <= 12 else 3}" fill="{BLAU}"/>')
        if beschriften:
            out.append(f'<text x="{sx(i)+6:.1f}" y="{sy(v)-9:.1f}" text-anchor="start" fill="{TXT}" font-size="12" font-weight="600">{zahl(v, dez)}</text>')
        if i % jede == 0:
            out.append(f'<text x="{sx(i):.1f}" y="{y1+18}" text-anchor="middle" fill="{TXT}" font-size="12">{xwerte[i]}</text>')
    out.append(f'<text x="{(x0+x1)/2}" y="{h-8}" text-anchor="middle" fill="{TXT}" font-size="12">{xl}</text>')
    out.append(f'<text x="16" y="{(y0+y1)/2}" text-anchor="middle" fill="{TXT}" font-size="12" transform="rotate(-90 16 {(y0+y1)/2})">{yl}</text>')
    return svg(w, h, "\n".join(out))


def dendrogramm(merges, titel, hmax, schritt, yl="Distanz", dez=1, w=560, h=300):
    """Dendrogramm. merges: Liste (a, b, höhe); a/b sind Blattnamen oder Indizes früherer Merges (int)."""
    def blaetter(c):
        return [c] if isinstance(c, str) else blaetter(merges[c][0]) + blaetter(merges[c][1])
    reihen = blaetter(len(merges) - 1)
    x0, x1, y0, y1 = 70, w - 30, 40, h - 50
    sx = lambda i: x0 + (i + 0.5) / len(reihen) * (x1 - x0)
    sy = lambda v: y1 - v / hmax * (y1 - y0)
    out = [f'<text x="{w/2}" y="22" text-anchor="middle" fill="{TXT}" font-weight="600">{titel}</text>']
    v = 0
    while v <= hmax + 1e-9:
        out.append(f'<line x1="{x0}" y1="{sy(v):.1f}" x2="{x1}" y2="{sy(v):.1f}" stroke="{GRID}"/>')
        out.append(f'<text x="{x0-8}" y="{sy(v)+4:.1f}" text-anchor="end" fill="{TXT}" font-size="12">{zahl(v, dez)}</text>')
        v += schritt
    out.append(f'<line x1="{x0}" y1="{y0}" x2="{x0}" y2="{y1}" stroke="{TXT}"/>')
    pos = {b: (sx(i), 0.0) for i, b in enumerate(reihen)}
    for i, (a, b, hh) in enumerate(merges):
        (xa, ha), (xb, hb) = pos[a], pos[b]
        st = f'fill="none" stroke="{BLAU}" stroke-width="2.2"'
        out.append(f'<path d="M{xa:.1f} {sy(ha):.1f}V{sy(hh):.1f}H{xb:.1f}V{sy(hb):.1f}" {st}/>')
        pos[i] = ((xa + xb) / 2, hh)
    for i, b in enumerate(reihen):
        out.append(f'<text x="{sx(i):.1f}" y="{y1+20}" text-anchor="middle" fill="{TXT}" font-weight="600">{b}</text>')
    out.append(f'<text x="16" y="{(y0+y1)/2}" text-anchor="middle" fill="{TXT}" font-size="12" transform="rotate(-90 16 {(y0+y1)/2})">{yl}</text>')
    return svg(w, h, "\n".join(out))


def punktgitter(punkte, achsen, titel, xl, yl, kreise=(), w=460, h=380):
    """Scatter mit beschrifteten Punkten auf ganzzahligem Gitter. punkte: (x, y, name[, farbe]); kreise: (x, y, r) in Datenkoordinaten."""
    xlo, xhi, ylo, yhi = achsen
    x0, x1, y0, y1 = 50, w - 20, 40, h - 50
    sk = min((x1 - x0) / (xhi - xlo), (y1 - y0) / (yhi - ylo))
    x1, y0 = x0 + sk * (xhi - xlo), y1 - sk * (yhi - ylo)
    sx = lambda v: x0 + (v - xlo) * sk
    sy = lambda v: y1 - (v - ylo) * sk
    out = [f'<text x="{(x0+x1)/2}" y="22" text-anchor="middle" fill="{TXT}" font-weight="600">{titel}</text>']
    for v in range(int(xlo), int(xhi) + 1):
        out.append(f'<line x1="{sx(v):.1f}" y1="{y0:.1f}" x2="{sx(v):.1f}" y2="{y1:.1f}" stroke="{GRID}"/>')
        out.append(f'<text x="{sx(v):.1f}" y="{y1+16:.1f}" text-anchor="middle" fill="{TXT}" font-size="12">{v}</text>')
    for v in range(int(ylo), int(yhi) + 1):
        out.append(f'<line x1="{x0:.1f}" y1="{sy(v):.1f}" x2="{x1:.1f}" y2="{sy(v):.1f}" stroke="{GRID}"/>')
        out.append(f'<text x="{x0-8:.1f}" y="{sy(v)+4:.1f}" text-anchor="end" fill="{TXT}" font-size="12">{v}</text>')
    out.append(f'<rect x="{x0}" y="{y0:.1f}" width="{x1-x0:.1f}" height="{y1-y0:.1f}" fill="none" stroke="{TXT}"/>')
    for x, y, r in kreise:
        out.append(f'<circle cx="{sx(x):.1f}" cy="{sy(y):.1f}" r="{r*sk:.1f}" fill="{ORANGE}" fill-opacity=".08" stroke="{ORANGE}" stroke-width="1.5" stroke-dasharray="5 4"/>')
    for p in punkte:
        x, y, name = p[:3]
        farbe = p[3] if len(p) > 3 else BLAU
        out.append(f'<circle cx="{sx(x):.1f}" cy="{sy(y):.1f}" r="5" fill="{farbe}"/>')
        out.append(f'<text x="{sx(x)+7:.1f}" y="{sy(y)-7:.1f}" fill="{TXT}" font-weight="700" font-size="13">{name}</text>')
    out.append(f'<text x="{(x0+x1)/2}" y="{h-10}" text-anchor="middle" fill="{TXT}" font-size="12">{xl}</text>')
    out.append(f'<text x="16" y="{(y0+y1)/2}" text-anchor="middle" fill="{TXT}" font-size="12" transform="rotate(-90 16 {(y0+y1)/2})">{yl}</text>')
    return svg(w, h, "\n".join(out))


def baum(wurzeln, bw=124, luecke=10, ebene=96):
    """Entscheidungsbäume. Knoten: (zeilen, [(kantentext, knoten), ...]); ohne Kinder = Blatt.
    Mehrere Wurzeln stehen nebeneinander."""
    zh = 17
    kanten, kaesten, naechstes, tiefste = [], [], [0], [0]

    def setze(k, t):
        zeilen, kinder = k
        tiefste[0] = max(tiefste[0], t)
        y = 12 + t * ebene
        h = len(zeilen) * zh + 14
        if kinder:
            xs = [(label, setze(kind, t + 1)) for label, kind in kinder]
            x = (xs[0][1][0] + xs[-1][1][0]) / 2
            for label, (cx, cy) in xs:
                kanten.append(f'<line x1="{x:.1f}" y1="{y+h}" x2="{cx:.1f}" y2="{cy}" stroke="#8a93a3" stroke-width="1.5"/>')
                mx, my = (x + cx) / 2, (y + h + cy) / 2
                kanten.append(f'<rect x="{mx-19:.1f}" y="{my-9:.1f}" width="38" height="18" rx="4" fill="#fff"/>'
                              f'<text x="{mx:.1f}" y="{my+4:.1f}" text-anchor="middle" fill="{TXT}">{label}</text>')
        else:
            x = 8 + bw / 2 + naechstes[0] * (bw + luecke)
            naechstes[0] += 1
        fill, rand = ("#eef3fb", BLAU) if kinder else ("#fdf3e7", ORANGE)
        kaesten.append(f'<rect x="{x-bw/2:.1f}" y="{y}" width="{bw}" height="{h}" rx="{8 if kinder else 16}" fill="{fill}" stroke="{rand}" stroke-width="1.5"/>')
        for i, z in enumerate(zeilen):
            kaesten.append(f'<text x="{x:.1f}" y="{y+20+i*zh}" text-anchor="middle" fill="{TXT}">{z}</text>')
        return x, y

    for w in wurzeln:
        setze(w, 0)
    breite = 16 + naechstes[0] * (bw + luecke) - luecke
    return svg(breite, 12 + tiefste[0] * ebene + 60, "\n".join(kanten + kaesten))
