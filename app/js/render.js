/* Zeichnen der Karte auf Canvas 2D. Abhängig von Geo, Model (global). */
(function () {
  'use strict';

  var SEE = '#9dbbd4';
  var LAND = '#e7dcb8';
  var KUESTE = '#5d6b52';
  var GEBIET_RAHMEN = '#4d4132';
  var GEBIET_STD = '#dfd7bd';
  var GEBIRGE = '#a89a85';
  var GEBIRGE_RAND = '#6b5f4e';
  var FLUSS = '#4f7fa8';
  var STADT = '#6b1f1f';
  var BURG = '#33333d';

  function pathPolygon(ctx, pts) {
    if (!pts.length) return;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
  }
  function pathLine(ctx, pts) {
    if (!pts.length) return;
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (var i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  }

  function landPath(ctx, state) {
    ctx.beginPath();
    for (var i = 0; i < state.land.length; i++) {
      var dense = Geo.chaikinClosed(Model.ringPts(state, state.land[i].ring), Model.ITERS);
      if (dense.length < 3) continue;
      ctx.moveTo(dense[0].x, dense[0].y);
      for (var j = 1; j < dense.length; j++) ctx.lineTo(dense[j].x, dense[j].y);
      ctx.closePath();
    }
  }

  function farbeFuerGebiet(state, terr) {
    var realmId = Model.realmOf(state, terr);
    if (!state.layers.realms.visible) return GEBIET_STD;
    if (!realmId) return GEBIET_STD;
    var r = Model.realmById(state, realmId);
    return r ? r.color : GEBIET_STD;
  }

  /* Hauptzeichnung. view: {scale, ox, oy}. loeschbar: Callbacks nicht nötig. */
  function draw(ctx, state, view, sel, tool, preview) {
    var w = ctx.canvas.width / (window.devicePixelRatio || 1);
    var h = ctx.canvas.height / (window.devicePixelRatio || 1);
    ctx.setTransform(window.devicePixelRatio || 1, 0, 0, window.devicePixelRatio || 1, 0, 0);
    ctx.fillStyle = SEE;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    ctx.translate(view.ox, view.oy);
    ctx.scale(view.scale, view.scale);

    /* Land */
    if (state.layers.land.visible && state.land.length) {
      landPath(ctx, state);
      ctx.fillStyle = LAND;
      ctx.fill();
      ctx.strokeStyle = KUESTE;
      ctx.lineWidth = 2.5 / view.scale;
      ctx.stroke();
    }

    /* Gebiete: Blätter füllen, Grenzen zeichnen */
    if (state.layers.territories.visible) {
      for (var i = 0; i < state.territories.length; i++) {
        var t = state.territories[i];
        var polys = Model.effectivePolys(state, t);
        if (!polys.length) continue;
        ctx.fillStyle = farbeFuerGebiet(state, t);
        for (var p = 0; p < polys.length; p++) {
          pathPolygon(ctx, polys[p]);
          ctx.fill();
        }
        ctx.strokeStyle = GEBIET_RAHMEN;
        ctx.lineWidth = 1.4 / view.scale;
        for (var p2 = 0; p2 < polys.length; p2++) {
          pathPolygon(ctx, polys[p2]);
          ctx.stroke();
        }
      }
      /* Namen der sichtbaren Gebiete */
      ctx.fillStyle = '#3a3126';
      ctx.font = (13 / view.scale) + 'px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (var n = 0; n < state.territories.length; n++) {
        var tn = state.territories[n];
        if (!tn.name) continue;
        var np = Model.effectivePolys(state, tn);
        if (!np.length) continue;
        var biggest = np[0], ba = 0;
        for (var q = 0; q < np.length; q++) {
          var a = Math.abs(Geo.polygonArea(np[q]));
          if (a > ba) { ba = a; biggest = np[q]; }
        }
        if (ba * view.scale * view.scale < 4200) continue;
        var c = Geo.centroid(biggest);
        ctx.fillText(tn.name, c.x, c.y);
      }
    }

    /* Gebirge */
    if (state.layers.mountains.visible) {
      for (var m = 0; m < state.mountains.length; m++) {
        var mo = state.mountains[m];
        var dense = Geo.chaikinClosed(Model.ringPts(state, mo.ring), Model.ITERS);
        if (dense.length < 3) continue;
        pathPolygon(ctx, dense);
        ctx.fillStyle = GEBIRGE;
        ctx.fill();
        ctx.strokeStyle = GEBIRGE_RAND;
        ctx.lineWidth = 1.2 / view.scale;
        ctx.stroke();
        ctx.save();
        ctx.clip();
        ctx.strokeStyle = 'rgba(107,95,78,.6)';
        ctx.lineWidth = 1 / view.scale;
        var bb = bboxOf(dense);
        for (var x = bb.x0 - ((bb.y0 - bb.x0) % 9); x < bb.x1 + bb.y1; x += 9) {
          ctx.beginPath();
          ctx.moveTo(x, bb.y0);
          ctx.lineTo(x + (bb.y1 - bb.y0), bb.y1);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    /* Flüsse */
    if (state.layers.rivers.visible) {
      ctx.strokeStyle = FLUSS;
      ctx.lineCap = 'round';
      for (var r = 0; r < state.rivers.length; r++) {
        var ri = state.rivers[r];
        var rd = Geo.chaikinOpen(Model.ringPts(state, ri.path), Model.ITERS);
        if (rd.length < 2) continue;
        ctx.lineWidth = 3 / view.scale;
        pathLine(ctx, rd);
        ctx.stroke();
      }
    }

    /* Orte */
    if (state.layers.places.visible) {
      var s = 1 / view.scale;
      for (var c = 0; c < state.places.length; c++) {
        var pl = state.places[c];
        var aufLand = aufLandPunkt(state, pl);
        if (pl.type === 'stadt') {
          ctx.beginPath();
          ctx.arc(pl.x, pl.y, 5.5 * s, 0, Math.PI * 2);
          ctx.fillStyle = aufLand ? STADT : '#c47f2a';
          ctx.fill();
          ctx.fillStyle = '#fff';
          ctx.beginPath();
          ctx.arc(pl.x, pl.y, 2 * s, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = aufLand ? BURG : '#c47f2a';
          ctx.fillRect(pl.x - 4.5 * s, pl.y - 4.5 * s, 9 * s, 9 * s);
          ctx.fillRect(pl.x - 1.5 * s, pl.y - 8 * s, 3 * s, 4 * s);
        }
        if (!aufLand) {
          ctx.strokeStyle = '#c47f2a';
          ctx.lineWidth = 2 * s;
          ctx.beginPath();
          ctx.arc(pl.x, pl.y, 9 * s, 0, Math.PI * 2);
          ctx.stroke();
        }
        if (pl.name) {
          ctx.fillStyle = '#2c2620';
          ctx.font = (12 * s) + 'px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'top';
          ctx.fillText(pl.name, pl.x, pl.y + 8 * s);
        }
      }
    }

    /* Auswahl: Anker und Hervorhebung */
    if (sel) drawSelection(ctx, state, sel, view);

    /* Vorschau der gerade gezogenen Linie/Fläche */
    if (preview && preview.length > 1) {
      ctx.strokeStyle = 'rgba(217,164,65,.9)';
      ctx.lineWidth = 2 / view.scale;
      pathLine(ctx, preview);
      ctx.stroke();
      if (tool === 'land' || tool === 'gebirge') {
        pathPolygon(ctx, preview);
        ctx.fillStyle = 'rgba(231,220,184,.45)';
        ctx.fill();
      }
    }

    ctx.restore();
  }

  function bboxOf(pts) {
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (var i = 0; i < pts.length; i++) {
      if (pts[i].x < x0) x0 = pts[i].x;
      if (pts[i].y < y0) y0 = pts[i].y;
      if (pts[i].x > x1) x1 = pts[i].x;
      if (pts[i].y > y1) y1 = pts[i].y;
    }
    return { x0: x0, y0: y0, x1: x1, y1: y1 };
  }

  /* Ist ein Punkt auf dem Land? (für Warnung bei Orten) */
  function aufLandPunkt(state, pt) {
    for (var i = 0; i < state.land.length; i++) {
      var dense = Geo.chaikinClosed(Model.ringPts(state, state.land[i].ring), Model.ITERS);
      if (Geo.pointInPolygon(pt, dense)) return true;
    }
    return false;
  }

  function drawSelection(ctx, state, sel, view) {
    var s = 1 / view.scale;
    var ring = null;
    if (sel.type === 'territory') {
      var t = Model.terrById(state, sel.id);
      if (t) {
        var polys = Model.effectivePolys(state, t);
        ctx.strokeStyle = '#d9a441';
        ctx.lineWidth = 3 * s;
        for (var p = 0; p < polys.length; p++) { pathPolygon(ctx, polys[p]); ctx.stroke(); }
        ring = t.ring;
      }
    } else if (sel.type === 'mountain') {
      var m = null;
      for (var i = 0; i < state.mountains.length; i++) if (state.mountains[i].id === sel.id) m = state.mountains[i];
      if (m) {
        var d = Geo.chaikinClosed(Model.ringPts(state, m.ring), Model.ITERS);
        pathPolygon(ctx, d);
        ctx.strokeStyle = '#d9a441';
        ctx.lineWidth = 3 * s;
        ctx.stroke();
        ring = m.ring;
      }
    } else if (sel.type === 'river') {
      var r = null;
      for (var j = 0; j < state.rivers.length; j++) if (state.rivers[j].id === sel.id) r = state.rivers[j];
      if (r) {
        var rd = Geo.chaikinOpen(Model.ringPts(state, r.path), Model.ITERS);
        pathLine(ctx, rd);
        ctx.strokeStyle = '#d9a441';
        ctx.lineWidth = 4 * s;
        ctx.stroke();
        ring = r.path;
      }
    } else if (sel.type === 'place') {
      for (var k = 0; k < state.places.length; k++) {
        if (state.places[k].id === sel.id) {
          ctx.strokeStyle = '#d9a441';
          ctx.lineWidth = 3 * s;
          ctx.beginPath();
          ctx.arc(state.places[k].x, state.places[k].y, 11 * s, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }
    /* Ankerpunkte (nur wenn die Ebene nicht gesperrt ist) */
    if (ring) {
      for (var a = 0; a < ring.length; a++) {
        var pt = state.points[ring[a]];
        if (!pt) continue;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 6 * s, 0, Math.PI * 2);
        ctx.fillStyle = '#fff';
        ctx.fill();
        ctx.strokeStyle = '#b0392e';
        ctx.lineWidth = 2 * s;
        ctx.stroke();
      }
    }
  }

  window.Render = { draw: draw, aufLandPunkt: aufLandPunkt, bboxOf: bboxOf };
})();
