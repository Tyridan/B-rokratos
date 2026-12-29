/* Geometrie-Kern: Kurven, Punkt-in-Polygon, Polygon-Teilung.
   UMD: im Browser als window.Geo, in Node als module.exports. */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.Geo = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function dist(a, b) { var dx = a.x - b.x, dy = a.y - b.y; return Math.sqrt(dx * dx + dy * dy); }
  function lerp(a, b, t) { return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }; }

  /* Chaikin-Glättung, geschlossen. Jede neue Kante hängt nur von den zwei
     Endpunkten der ursprünglichen Kante ab – zwei Nachbarn mit denselben
     Ankern bekommen dadurch exakt dieselbe Grenzlinie. */
  function chaikinClosed(pts, iterations) {
    iterations = iterations || 3;
    var cur = pts;
    if (cur.length < 3) return cur.slice();
    for (var it = 0; it < iterations; it++) {
      var n = cur.length, next = [];
      for (var i = 0; i < n; i++) {
        var p = cur[i], q = cur[(i + 1) % n];
        next.push({ x: p.x * 0.75 + q.x * 0.25, y: p.y * 0.75 + q.y * 0.25 });
        next.push({ x: p.x * 0.25 + q.x * 0.75, y: p.y * 0.25 + q.y * 0.75 });
      }
      cur = next;
    }
    return cur;
  }

  /* Chaikin-Glättung, offene Linie (Endpunkte bleiben erhalten). */
  function chaikinOpen(pts, iterations) {
    iterations = iterations || 3;
    var cur = pts;
    if (cur.length < 3) return cur.slice();
    for (var it = 0; it < iterations; it++) {
      var n = cur.length, next = [cur[0]];
      for (var i = 0; i < n - 1; i++) {
        var p = cur[i], q = cur[i + 1];
        next.push({ x: p.x * 0.75 + q.x * 0.25, y: p.y * 0.75 + q.y * 0.25 });
        next.push({ x: p.x * 0.25 + q.x * 0.75, y: p.y * 0.25 + q.y * 0.75 });
      }
      next.push(cur[n - 1]);
      cur = next;
    }
    return cur;
  }

  /* Vereinfacht eine freie Punktwolke: Punkte unter minDist zum Vorgänger werden verworfen. */
  function simplify(pts, minDist) {
    if (pts.length === 0) return [];
    var out = [pts[0]];
    for (var i = 1; i < pts.length; i++) {
      if (dist(pts[i], out[out.length - 1]) >= minDist) out.push(pts[i]);
    }
    return out;
  }

  function polygonArea(pts) {
    var a = 0;
    for (var i = 0, n = pts.length; i < n; i++) {
      var p = pts[i], q = pts[(i + 1) % n];
      a += p.x * q.y - q.x * p.y;
    }
    return a / 2;
  }

  function pointInPolygon(pt, pts) {
    var inside = false, n = pts.length;
    for (var i = 0, j = n - 1; i < n; j = i++) {
      var xi = pts[i].x, yi = pts[i].y, xj = pts[j].x, yj = pts[j].y;
      if (((yi > pt.y) !== (yj > pt.y)) && (pt.x < (xj - xi) * (pt.y - yi) / (yj - yi) + xi)) inside = !inside;
    }
    return inside;
  }

  function centroid(pts) {
    var x = 0, y = 0;
    for (var i = 0; i < pts.length; i++) { x += pts[i].x; y += pts[i].y; }
    return { x: x / pts.length, y: y / pts.length };
  }

  /* Schnitt zweier Strecken. Liefert {t,u,x,y} oder null. */
  function segIntersect(p1, p2, p3, p4) {
    var d1x = p2.x - p1.x, d1y = p2.y - p1.y, d2x = p4.x - p3.x, d2y = p4.y - p3.y;
    var den = d1x * d2y - d1y * d2x;
    if (Math.abs(den) < 1e-12) return null;
    var t = ((p3.x - p1.x) * d2y - (p3.y - p1.y) * d2x) / den;
    var u = ((p3.x - p1.x) * d1y - (p3.y - p1.y) * d1x) / den;
    if (t < 0 || t > 1 || u < 0 || u > 1) return null;
    return { t: t, u: u, x: p1.x + t * d1x, y: p1.y + t * d1y };
  }

  function pointAtT(chain, t) {
    var i = Math.max(0, Math.min(Math.floor(t), chain.length - 2));
    return lerp(chain[i], chain[i + 1], t - i);
  }

  /* Alle vollen Ring-Knoten, die man passiert, wenn man vom Ereignis `from`
     vorwärts läuft, bis kurz vor das Ereignis `to`. Beide liegen auf einer
     Ringkante (zwischen Knoten ri und ri+1). */
  function ringForward(ring, from, to) {
    var n = ring.length, out = [], i = from.ri + 1, steps = 0;
    if (from.ri === to.ri) {
      if (from.u < to.u) return [];              /* kurzer Weg auf derselben Kante */
      for (var k = 0; k < n; k++) out.push({ x: ring[k].x, y: ring[k].y });
      return out;                                  /* einmal komplett herum */
    }
    while (steps <= n) {
      if (i % n === (to.ri + 1) % n) break;      /* to liegt vor diesem Knoten */
      out.push({ x: ring[i % n].x, y: ring[i % n].y });
      i++; steps++;
    }
    return out;
  }

  function bbox(pts) {
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (var i = 0; i < pts.length; i++) {
      if (pts[i].x < x0) x0 = pts[i].x;
      if (pts[i].y < y0) y0 = pts[i].y;
      if (pts[i].x > x1) x1 = pts[i].x;
      if (pts[i].y > y1) y1 = pts[i].y;
    }
    return { x0: x0, y0: y0, x1: x1, y1: y1 };
  }

  /* Verlängert die Enden der Linie weit über die Box hinaus, damit eine
     Teilung auch funktioniert, wenn innerhalb des Gebiets begonnen wird. */
  function extendEnds(chain, box) {
    var diag = Math.sqrt((box.x1 - box.x0) * (box.x1 - box.x0) + (box.y1 - box.y0) * (box.y1 - box.y0));
    var pad = Math.max(diag, 10) * 2;
    var out = chain.slice();
    var a = out[0], b = out[1] || out[0];
    var dx = b.x - a.x, dy = b.y - a.y, d = Math.sqrt(dx * dx + dy * dy) || 1;
    out.unshift({ x: a.x - dx / d * pad, y: a.y - dy / d * pad });
    var n = out.length, z = out[n - 1], w = out[n - 2] || z;
    dx = z.x - w.x; dy = z.y - w.y; d = Math.sqrt(dx * dx + dy * dy) || 1;
    out.push({ x: z.x + dx / d * pad, y: z.y + dy / d * pad });
    return out;
  }

  /*
    Teilt ein geschlossenes Polygon (ring, Punkte {x,y}) durch eine gezogene
    Linie (chain). Die chain wird an beiden Enden automatisch verlängert,
    deshalb funktioniert sie auch bei Beginn innerhalb des Gebiets.
    Liefert { error: '...' } oder
    { polyA, polyB, chain: [Punkte der neuen gemeinsamen Kante, Entry -> Exit] }.
  */
  function splitPolygon(ringOrig, chainOrig) {
    var n = ringOrig.length;
    if (n < 3 || chainOrig.length < 2) return { error: 'Zu wenig Punkte zum Teilen.' };
    var bb = bbox(ringOrig);
    var chain = bb.x0 === Infinity ? chainOrig.slice() : extendEnds(chainOrig, bb);
    var ring = ringOrig;
    if (chain.length < 2) return { error: 'Zu wenig Punkte zum Teilen.' };
    var events = [];
    for (var ci = 0; ci < chain.length - 1; ci++) {
      for (var ri = 0; ri < n; ri++) {
        var hit = segIntersect(chain[ci], chain[ci + 1], ring[ri], ring[(ri + 1) % n]);
        if (hit) events.push({ t: ci + hit.t, ri: ri, u: hit.u, x: hit.x, y: hit.y });
      }
    }
    if (events.length < 2) return { error: 'Die Linie muss das Gebiet vollständig durchqueren.' };
    events.sort(function (a, b) { return a.t - b.t; });

    /* Innere Abschnitte: Mittelpunkt zwischen je zwei Ereignissen prüfen. */
    var runs = [];
    for (var e = 0; e < events.length - 1; e++) {
      var mid = pointAtT(chain, (events[e].t + events[e + 1].t) / 2);
      if (pointInPolygon(mid, ring)) runs.push([e, e + 1]);
    }
    if (runs.length === 0) return { error: 'Die Linie verläuft nicht durch das Gebiet.' };

    var best = null, bestLen = -1;
    for (var r = 0; r < runs.length; r++) {
      var len = events[runs[r][1]].t - events[runs[r][0]].t;
      if (len > bestLen) { bestLen = len; best = runs[r]; }
    }
    var evIn = events[best[0]], evOut = events[best[1]];

    /* Gemeinsame Kante: Entry, gezogene Punkte dazwischen, Exit.
       Die Verlängerung hat 1 Punkt vorne angehängt (Indexverschiebung -1). */
    var shared = [{ x: evIn.x, y: evIn.y }];
    for (var k = Math.ceil(evIn.t); k < evOut.t; k++) {
      var oi = k - 1;
      if (k > evIn.t && k < evOut.t && oi >= 0 && oi < chainOrig.length) shared.push({ x: chainOrig[oi].x, y: chainOrig[oi].y });
    }
    shared.push({ x: evOut.x, y: evOut.y });
    if (shared.length < 2) return { error: 'Ungültige Teillinie.' };

    var polyA = shared.concat(ringForward(ring, evOut, evIn));            /* E -> chain -> X -> Ring */
    var polyB = shared.slice().reverse().concat(ringForward(ring, evIn, evOut)); /* X -> chain -> E -> Ring */

    if (polyA.length < 3 || polyB.length < 3) return { error: 'Teillinie erzeugt kein gültiges Gebiet.' };
    if (Math.abs(polygonArea(polyA)) < 1 || Math.abs(polygonArea(polyB)) < 1)
      return { error: 'Eines der Teile w\u00e4re zu klein.' };

    return { polyA: polyA, polyB: polyB, chain: shared };
  }

  return {
    dist: dist, lerp: lerp,
    chaikinClosed: chaikinClosed, chaikinOpen: chaikinOpen,
    simplify: simplify,
    polygonArea: polygonArea, pointInPolygon: pointInPolygon, centroid: centroid,
    segIntersect: segIntersect, splitPolygon: splitPolygon
  };
});
