/* App: Werkzeuge, Eingabe (Touch + Maus), Undo/Redo, Speichern/Laden. */
(function () {
  'use strict';

  var AUTOSAVE_KEY = 'fantasykarte.autosave.v1';
  var canvas = document.getElementById('karte');
  var ctx = canvas.getContext('2d');
  var hintEl = document.getElementById('hinweis');
  var meldung = document.getElementById('meldung');

  var state = null;
  var view = { scale: 1, ox: 0, oy: 0 };
  var tool = 'auswahl';
  var sel = null;                 /* {type, id} */
  var preview = null;             /* laufende Zeichnung, Weltkoordinaten */
  var undoStack = [], redoStack = [];
  var renderPending = false;

  var HINWEISE = {
    auswahl: 'Antippen wählt aus. Anker verschieben, Kollision: Kante antippen fügt hinzu, Doppelantippen entfernt.',
    land: 'Küste umfahren: Eine geschlossene Landmasse zeichnen, Ende neben dem Start.',
    teilen: 'Linie über ein Gebiet ziehen, um es in zwei Gebiete zu teilen.',
    gebirge: 'Gebirgszug als geschlossene Fläche umfahren.',
    fluss: 'Fluss von der Quelle zur Mündung ziehen.',
    stadt: 'Antippen legt eine Stadt an.',
    burg: 'Antippen legt eine Burg an.'
  };
  var EBENEN_NAMEN = {
    land: 'Land', territories: 'Gebiete', realms: 'Reichsfarben',
    mountains: 'Gebirge', rivers: 'Flüsse', places: 'Orte'
  };

  /* ---------- Grundlagen ---------- */

  function touch() { state.__rev = (state.__rev || 0) + 1; }
  function requestRender() {
    if (renderPending) return;
    renderPending = true;
    requestAnimationFrame(function () {
      renderPending = false;
      Render.draw(ctx, state, view, sel, tool, preview);
    });
  }
  function zeigeMeldung(text, ok) {
    meldung.textContent = text;
    meldung.classList.remove('versteckt');
    meldung.classList.toggle('ok', !!ok);
    clearTimeout(zeigeMeldung._t);
    zeigeMeldung._t = setTimeout(function () { meldung.classList.add('versteckt'); }, 3200);
  }
  function setzeHinweis(text) {
    hintEl.textContent = text || HINWEISE[tool] || '';
  }

  function toWorld(e) {
    var r = canvas.getBoundingClientRect();
    var x = e.clientX - r.left, y = e.clientY - r.top;
    return { x: (x - view.ox) / view.scale, y: (y - view.oy) / view.scale };
  }
  function toScreen(p) { return { x: p.x * view.scale + view.ox, y: p.y * view.scale + view.oy }; }

  /* ---------- Undo / Redo ---------- */

  function pushUndo() {
    undoStack.push(JSON.stringify({ s: state }));
    if (undoStack.length > 60) undoStack.shift();
    redoStack = [];
    aktualisiereKnöpfe();
  }
  function applySnapshot(json) {
    var data = JSON.parse(json);
    state = data.s;
    sel = null;
    panelAktualisieren();
    touch();
    autospeichern();
    requestRender();
  }
  function undo() {
    if (!undoStack.length) return;
    redoStack.push(JSON.stringify({ s: state }));
    applySnapshot(undoStack.pop());
    aktualisiereKnöpfe();
  }
  function redo() {
    if (!redoStack.length) return;
    undoStack.push(JSON.stringify({ s: state }));
    applySnapshot(redoStack.pop());
    aktualisiereKnöpfe();
  }
  function aktualisiereKnöpfe() {
    document.getElementById('knRueck').disabled = undoStack.length === 0;
    document.getElementById('knVor').disabled = redoStack.length === 0;
  }

  /* ---------- Speichern / Laden ---------- */

  var speicherTimer = null;
  function autospeichern() {
    clearTimeout(speicherTimer);
    speicherTimer = setTimeout(function () {
      try {
        localStorage.setItem(AUTOSAVE_KEY, JSON.stringify({ s: state }));
        var info = document.getElementById('speicherHinweis');
        info.textContent = 'Automatisch gespeichert: ' + new Date().toLocaleTimeString('de-DE');
      } catch (err) {
        zeigeMeldung('Automatisches Speichern fehlgeschlagen: ' + err.message);
      }
    }, 500);
  }

  function sichern() {
    var name = (state.name || 'karte').replace(/[^\w\-äöüÄÖÜß ]+/g, '').trim() || 'karte';
    var blob = new Blob([JSON.stringify({ s: state }, null, 1)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name + '.json';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    zeigeMeldung('Projekt als Datei gesichert.', true);
  }

  function laden(text) {
    var data;
    try { data = JSON.parse(text); } catch (e) { zeigeMeldung('Datei ist keine gültige Karte.'); return; }
    var neu = data.s || data;
    if (!neu || !neu.territories || !neu.points) { zeigeMeldung('Datei ist keine gültige Karte.'); return; }
    var fehler = Model.validate(neu);
    if (fehler.length) { zeigeMeldung('Datei enthält ungültige Daten: ' + fehler[0]); return; }
    pushUndo();
    state = neu;
    document.getElementById('projektname').value = state.name || '';
    sel = null;
    panelAktualisieren();
    allesAnzeigen();
    autospeichern();
    zeigeMeldung('Projekt geladen.', true);
  }

  /* ---------- Ansicht ---------- */

  function allesAnzeigen() {
    var ids = Object.keys(state.points);
    if (!ids.length) { view = { scale: 1, ox: canvas.clientWidth / 2, oy: canvas.clientHeight / 2 }; requestRender(); return; }
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (var i = 0; i < ids.length; i++) {
      var p = state.points[ids[i]];
      if (p.x < x0) x0 = p.x; if (p.y < y0) y0 = p.y;
      if (p.x > x1) x1 = p.x; if (p.y > y1) y1 = p.y;
    }
    var w = canvas.clientWidth, h = canvas.clientHeight;
    var rand = 70;
    var sc = Math.min((w - 2 * rand) / (x1 - x0 || 1), (h - 2 * rand) / (y1 - y0 || 1));
    sc = Math.max(0.05, Math.min(4, sc));
    view = { scale: sc, ox: w / 2 - (x0 + x1) / 2 * sc, oy: h / 2 - (y0 + y1) / 2 * sc };
    requestRender();
  }

  /* ---------- Werkzeugwechsel ---------- */

  function setzeWerkzeug(w) {
    tool = w;
    var btns = document.querySelectorAll('.werkzeug');
    for (var i = 0; i < btns.length; i++) btns[i].classList.toggle('aktiv', btns[i].getAttribute('data-werk') === w);
    setzeHinweis();
    requestRender();
  }

  /* ---------- Auswahl ---------- */

  function objektVonSel() {
    if (!sel) return null;
    if (sel.type === 'territory') return Model.terrById(state, sel.id);
    if (sel.type === 'mountain') { for (var i = 0; i < state.mountains.length; i++) if (state.mountains[i].id === sel.id) return state.mountains[i]; }
    if (sel.type === 'river') { for (var j = 0; j < state.rivers.length; j++) if (state.rivers[j].id === sel.id) return state.rivers[j]; }
    if (sel.type === 'place') { for (var k = 0; k < state.places.length; k++) if (state.places[k].id === sel.id) return state.places[k]; }
    return null;
  }
  function ringVonSel() {
    var o = objektVonSel();
    if (!o) return null;
    return o.ring || o.path || null;
  }
  function ebeneVonSel() {
    return { territory: 'territories', mountain: 'mountains', river: 'rivers', place: 'places' }[sel && sel.type];
  }
  function selGesperrt() {
    if (!sel) return true;
    var eb = ebeneVonSel();
    if (sel.type === 'territory') return state.layers.territories.locked;
    return !state.layers[eb] || state.layers[eb].locked;
  }

  /* ---------- Anker-Bearbeitung ---------- */

  function ankerUnter(pxBildschirm) {
    var ring = ringVonSel();
    if (!ring || selGesperrt()) return null;
    var best = null, bestD = 18;
    for (var i = 0; i < ring.length; i++) {
      var s = toScreen(state.points[ring[i]]);
      var d = Math.hypot(s.x - pxBildschirm.x, s.y - pxBildschirm.y);
      if (d < bestD) { bestD = d; best = ring[i]; }
    }
    return best;
  }

  function kanteUnter(wPt) {
    /* Nächste Kante des Auswahl-Rings im Umkreis von 10 Bildschirmpixeln. */
    var ring = ringVonSel();
    if (!ring || selGesperrt()) return null;
    var best = null, bestD = 10 / view.scale;
    for (var i = 0; i < ring.length; i++) {
      var a = state.points[ring[i]];
      var bIdx = (sel.type === 'river') ? i + 1 : (i + 1) % ring.length;
      if (!ring[bIdx]) continue;
      var b = state.points[ring[bIdx]];
      var d = distZuStrecke(wPt, a, b);
      if (d < bestD) { bestD = d; best = [ring[i], ring[bIdx]]; }
    }
    return best;
  }

  function distZuStrecke(p, a, b) {
    var dx = b.x - a.x, dy = b.y - a.y;
    var l2 = dx * dx + dy * dy;
    if (l2 === 0) return Math.hypot(p.x - a.x, p.y - a.y);
    var t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  }

  /* ---------- Eingabe ---------- */

  var zeiger = {};            /* pointerId -> {x,y} */
  var aktion = null;          /* {art, ...} */
  var pinch = null;

  canvas.addEventListener('pointerdown', function (e) {
    pushUndoOnce._merker = null;
    canvas.setPointerCapture(e.pointerId);
    zeiger[e.pointerId] = { x: e.clientX, y: e.clientY };
    var ids = Object.keys(zeiger);
    if (ids.length === 2) {
      /* Pinch beginnt: Zeichnung abbrechen */
      if (aktion && aktion.art === 'zeichnen') { preview = null; aktion = null; }
      var p1 = zeiger[ids[0]], p2 = zeiger[ids[1]];
      pinch = {
        dist: Math.hypot(p1.x - p2.x, p1.y - p2.y),
        mitte: { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 },
        scale: view.scale, ox: view.ox, oy: view.oy
      };
      aktion = null;
      return;
    }
    if (ids.length > 2) return;

    var w = toWorld(e);
    if (tool === 'auswahl') startAuswahl(w, e);
    else if (tool === 'land' || tool === 'gebirge' || tool === 'fluss' || tool === 'teilen') {
      var ebene = (tool === 'land') ? 'land' : (tool === 'teilen') ? 'territories' : (tool === 'gebirge') ? 'mountains' : 'rivers';
      if (state.layers[ebene].locked) { zeigeMeldung('Diese Ebene ist gesperrt.'); return; }
      aktion = { art: 'zeichnen', start: w, pts: [w] };
      preview = aktion.pts;
    }
    // Stift/Werkzeug-Aktionen folgen in pointerup für Antippen
    if (tool === 'stadt' || tool === 'burg') aktion = { art: 'setzen', at: w };
  });

  canvas.addEventListener('pointermove', function (e) {
    if (!zeiger[e.pointerId]) return;
    zeiger[e.pointerId] = { x: e.clientX, y: e.clientY };
    var ids = Object.keys(zeiger);

    if (ids.length >= 2 && pinch) {
      var p1 = zeiger[ids[0]], p2 = zeiger[ids[1]];
      var dist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
      var mitte = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
      var neu = pinch.scale * (dist / pinch.dist || 1);
      neu = Math.max(0.05, Math.min(6, neu));
      var r = canvas.getBoundingClientRect();
      var cx = mitte.x - r.left, cy = mitte.y - r.top;
      var faktor = neu / view.scale;
      view.ox = cx - (cx - view.ox) * faktor;
      view.oy = cy - (cy - view.oy) * faktor;
      view.scale = neu;
      view.ox += (mitte.x - pinch.mitte.x);
      view.oy += (mitte.y - pinch.mitte.y);
      requestRender();
      return;
    }

    if (!aktion) {
      /* Ein-Finger-Verschieben (nur ohne laufende Aktion in Auswahl/Zeichnen) */
      return;
    }

    var w = toWorld(e);
    if (aktion.art === 'zeichnen') {
      var last = aktion.pts[aktion.pts.length - 1];
      if (Math.hypot(w.x - last.x, w.y - last.y) * view.scale > 3) aktion.pts.push(w);
      requestRender();
    } else if (aktion.art === 'anker') {
      pushUndoOnce();
      state.points[aktion.pid].x = w.x;
      state.points[aktion.pid].y = w.y;
      touch(); autospeichern(); requestRender();
    } else if (aktion.art === 'ort') {
      pushUndoOnce();
      var pl = objektVonSel();
      if (pl) { pl.x = w.x; pl.y = w.y; }
      touch(); autospeichern(); requestRender();
    } else if (aktion.art === 'pan') {
      view.ox += e.movementX || (w.x - aktion.last.x) * view.scale;
      view.oy += e.movementY || (w.y - aktion.last.y) * view.scale;
      aktion.last = w;
      requestRender();
    }
  });

  function endZeiger(e) {
    delete zeiger[e.pointerId];
    if (Object.keys(zeiger).length < 2) pinch = null;
    if (!aktion) return;
    var a = aktion; aktion = null;

    if (a.art === 'zeichnen') {
      preview = null;
      var pts = Geo.simplify(a.pts, 6 / view.scale);
      if (tool === 'land') {
        if (pts.length < 3) { zeigeMeldung('Eine Landmasse braucht mindestens 3 Punkte.'); requestRender(); return; }
        pushUndo();
        var erg = Model.addLand(state, pts);
        touch(); autospeichern(); requestRender();
        if (erg.error) zeigeMeldung(erg.error); else zeigeMeldung('Landmassen erstellt. Jetzt mit Teilen in Provinzen zerlegen.', true);
      } else if (tool === 'gebirge') {
        if (pts.length < 3) { zeigeMeldung('Ein Gebirge braucht mindestens 3 Punkte.'); requestRender(); return; }
        pushUndo();
        state.mountains.push({ id: 'm_' + Date.now(), ring: Model.addPoints(state, pts), name: 'Gebirge', notes: '' });
        touch(); autospeichern(); requestRender();
        zeigeMeldung('Gebirge erstellt.', true);
      } else if (tool === 'fluss') {
        if (pts.length < 2) { requestRender(); return; }
        pushUndo();
        state.rivers.push({ id: 'r_' + Date.now(), path: Model.addPoints(state, pts), name: 'Fluss', notes: '' });
        touch(); autospeichern(); requestRender();
        zeigeMeldung('Fluss erstellt.', true);
      } else if (tool === 'teilen') {
        var ziel = null;
        for (var zi = 0; zi < a.pts.length && !ziel; zi++) ziel = Model.hitTest(state, a.pts[zi]);
        if (!ziel) { zeigeMeldung('Die Teillinie muss über ein Gebiet verlaufen.'); requestRender(); return; }
        pushUndo();
        var r = Model.splitTerritory(state, ziel.id, a.pts);
        if (r.error) { undoStack.pop(); aktualisiereKnöpfe(); zeigeMeldung(r.error); }
        else { touch(); autospeichern(); zeigeMeldung('Gebiet geteilt.', true); }
        requestRender();
      }
    } else if (a.art === 'setzen') {
      if (state.layers.places.locked) { zeigeMeldung('Diese Ebene ist gesperrt.'); return; }
      var d = Math.hypot(a.at.x - toWorld(e).x, a.at.y - toWorld(e).y);
      if (d * view.scale < 12) {
        pushUndo();
        state.places.push({ id: 'o_' + Date.now(), x: toWorld(e).x, y: toWorld(e).y, type: tool, name: tool === 'stadt' ? 'Stadt' : 'Burg', notes: '' });
        touch(); autospeichern(); requestRender();
      }
    } else if (a.art === 'antip') {
      /* Tap auswerten */
      var w = toWorld(e);
      if (a.doppelt && a.pid) {
        pushUndo();
        var rem = Model.removeAnchor(state, a.pid);
        if (rem.error) { undoStack.pop(); aktualisiereKnöpfe(); zeigeMeldung(rem.error); }
        else { touch(); autospeichern(); }
        requestRender();
      } else if (a.kante) {
        pushUndo();
        Model.insertAnchorOnEdge(state, a.kante[0], a.kante[1], a.w);
        zeigeMeldung('Anker hinzugefügt.', true);
        touch(); autospeichern(); requestRender();
      } else if (a.ziel) {
        sel = a.ziel;
        panelAktualisieren();
        requestRender();
      }
    }
    pushUndoOnce._merker = null;
  }

  canvas.addEventListener('pointerup', endZeiger);
  canvas.addEventListener('pointercancel', endZeiger);

  function pushUndoOnce() {
    if (pushUndoOnce._merker) return;
    pushUndoOnce._merker = true;
    pushUndo();
  }

  /* Antippen im Auswahl-Werkzeug vorbereiten */
  var letzteTaps = [];
  function startAuswahl(w, e) {
    var r = canvas.getBoundingClientRect();
    var pxB = { x: e.clientX - r.left, y: e.clientY - r.top };

    /* 1. Anker der Auswahl? */
    var pid = ankerUnter(pxB);
    var jetzt = Date.now();
    var doppelt = letzteTaps.length && letzteTaps[0].pid === pid && (jetzt - letzteTaps[0].zeit) < 350 && pid;
    letzteTaps = [{ pid: pid, zeit: jetzt }];
    if (pid) {
      if (doppelt) { aktion = { art: 'antip', doppelt: true, pid: pid }; }
      else aktion = { art: 'anker', pid: pid };
      return;
    }
    /* 2. Ausgewählter Ort? */
    if (sel && sel.type === 'place') {
      var pl = objektVonSel();
      if (pl && Math.hypot((pl.x * view.scale + view.ox) - pxB.x, (pl.y * view.scale + view.oy) - pxB.y) < 20) {
        aktion = { art: 'ort' };
        return;
      }
    }
    /* 3. Kante der Auswahl? */
    var kante = kanteUnter(w);
    if (kante) { aktion = { art: 'antip', kante: kante, w: w }; return; }
    /* 4. Objekt unter dem Finger? */
    var ziel = treffer(w);
    if (ziel) { aktion = { art: 'antip', ziel: ziel }; return; }
    /* 5. Karte verschieben */
    aktion = { art: 'pan', last: w };
  }

  function treffer(w) {
    /* Orte zuerst (klein), dann Gebiete */
    if (state.layers.places.visible) {
      for (var i = 0; i < state.places.length; i++) {
        var pl = state.places[i];
        if (Math.hypot((pl.x - w.x) * view.scale, (pl.y - w.y) * view.scale) < 14)
          return { type: 'place', id: pl.id };
      }
    }
    if (state.layers.territories.visible) {
      var t = Model.hitTest(state, w);
      if (t) return { type: 'territory', id: t.id };
    }
    if (state.layers.mountains.visible) {
      for (var m = 0; m < state.mountains.length; m++) {
        var dichte = Geo.chaikinClosed(Model.ringPts(state, state.mountains[m].ring), Model.ITERS);
        if (Geo.pointInPolygon(w, dichte)) return { type: 'mountain', id: state.mountains[m].id };
      }
    }
    return null;
  }

  canvas.addEventListener('wheel', function (e) {
    e.preventDefault();
    var r = canvas.getBoundingClientRect();
    var cx = e.clientX - r.left, cy = e.clientY - r.top;
    var alt = view.scale;
    var neu = alt * (e.deltaY < 0 ? 1.15 : 0.87);
    neu = Math.max(0.05, Math.min(6, neu));
    view.ox = cx - (cx - view.ox) * (neu / alt);
    view.oy = cy - (cy - view.oy) * (neu / alt);
    view.scale = neu;
    requestRender();
  }, { passive: false });

  /* ---------- Panels ---------- */

  var panel = document.getElementById('panel');

  function panelAktualisieren() {
    var titel = document.getElementById('panelTitel');
    var name = document.getElementById('feldName');
    var notizen = document.getElementById('feldNotizen');
    var reichFeld = document.getElementById('reichFeld');
    var reichHinweis = document.getElementById('reichHinweis');
    var loeschen = document.getElementById('knLoeschen');
    var o = objektVonSel();
    if (!o || !sel) { panel.classList.add('versteckt'); return; }
    panel.classList.remove('versteckt');
    name.value = o.name || '';
    notizen.value = o.notes || '';
    if (sel.type === 'territory') {
      titel.textContent = 'Gebiet';
      var istProvinz = o.parent && Model.isRoot(Model.terrById(state, o.parent));
      reichFeld.style.display = '';
      reichFeld.querySelector('select').style.display = '';
      reicheInSelectFuellen(o.realmId, !istProvinz);
      reichHinweis.textContent = istProvinz
        ? 'Untergebiete erben dieses Reich.'
        : 'Nur oberste Provinzen bekommen ein Reich – dies ist ein Untergebiet.';
    } else {
      titel.textContent = { mountain: 'Gebirge', river: 'Fluss', place: 'Ort' }[sel.type] || 'Objekt';
      reichFeld.style.display = 'none';
      reichHinweis.textContent = '';
    }
    loeschen.style.display = (sel.type === 'territory' && !o.parent) ? 'none' : '';
  }

  function reicheInSelectFuellen(aktuell, deaktiviert) {
    var selEl = document.getElementById('feldReich');
    selEl.innerHTML = '';
    var opt = document.createElement('option');
    opt.value = ''; opt.textContent = '– kein Reich –';
    selEl.appendChild(opt);
    for (var i = 0; i < state.realms.length; i++) {
      var o = document.createElement('option');
      o.value = state.realms[i].id;
      o.textContent = state.realms[i].name;
      selEl.appendChild(o);
    }
    selEl.value = aktuell || '';
    selEl.disabled = !!deaktiviert;
  }

  /* Namensfelder */
  document.getElementById('feldName').addEventListener('focus', pushUndo);
  document.getElementById('feldName').addEventListener('input', function () {
    var o = objektVonSel();
    if (!o) return;
    o.name = this.value;
    touch(); autospeichern(); requestRender();
  });
  document.getElementById('feldNotizen').addEventListener('focus', pushUndo);
  document.getElementById('feldNotizen').addEventListener('input', function () {
    var o = objektVonSel();
    if (!o) return;
    o.notes = this.value;
    autospeichern();
  });
  document.getElementById('feldReich').addEventListener('change', function () {
    var o = objektVonSel();
    if (!o || sel.type !== 'territory') return;
    pushUndo();
    var r = Model.setRealm(state, o.id, this.value || null);
    if (r.error) { undoStack.pop(); zeigeMeldung(r.error); }
    else { touch(); autospeichern(); }
    aktualisiereKnöpfe();
    requestRender();
  });
  document.getElementById('knLoeschen').addEventListener('click', function () {
    var o = objektVonSel();
    if (!o) return;
    pushUndo();
    if (sel.type === 'territory') {
      var kinder = Model.childrenOf(state, o.id);
      for (var i = 0; i < kinder.length; i++) kinder[i].parent = o.parent;
      state.territories.splice(state.territories.indexOf(o), 1);
    } else if (sel.type === 'mountain') state.mountains.splice(state.mountains.indexOf(o), 1);
    else if (sel.type === 'river') state.rivers.splice(state.rivers.indexOf(o), 1);
    else if (sel.type === 'place') state.places.splice(state.places.indexOf(o), 1);
    sel = null;
    panelAktualisieren();
    touch(); autospeichern(); requestRender();
    zeigeMeldung('Gelöscht.', true);
  });
  document.getElementById('knSchliessen').addEventListener('click', function () {
    sel = null; panelAktualisieren(); requestRender();
  });

  /* Ebenen-Panel */
  var ebenenPanel = document.getElementById('ebenenPanel');
  function ebenenListeFuellen() {
    var ul = document.getElementById('ebenenListe');
    ul.innerHTML = '';
    Object.keys(EBENEN_NAMEN).forEach(function (key) {
      var L = state.layers[key];
      var li = document.createElement('li');
      var name = document.createElement('span');
      name.textContent = EBENEN_NAMEN[key];
      var auge = document.createElement('button');
      auge.textContent = L.visible ? '👁' : '–';
      auge.classList.toggle('aus', !L.visible);
      auge.setAttribute('aria-label', (L.visible ? 'Ausblenden: ' : 'Einblenden: ') + EBENEN_NAMEN[key]);
      var schloss = document.createElement('button');
      schloss.textContent = L.locked ? '🔒' : '🔓';
      schloss.classList.toggle('sperr', L.locked);
      schloss.setAttribute('aria-label', (L.locked ? 'Entsperren: ' : 'Sperren: ') + EBENEN_NAMEN[key]);
      auge.addEventListener('click', function () { L.visible = !L.visible; ebenenListeFuellen(); requestRender(); });
      schloss.addEventListener('click', function () { L.locked = !L.locked; ebenenListeFuellen(); });
      li.appendChild(name); li.appendChild(auge); li.appendChild(schloss);
      ul.appendChild(li);
    });
  }
  document.getElementById('knEbenen').addEventListener('click', function () {
    ebenenPanel.classList.toggle('versteckt');
    reichPanel.classList.add('versteckt');
    menuePanel.classList.add('versteckt');
    ebenenListeFuellen();
  });
  document.getElementById('knEbenenZu').addEventListener('click', function () { ebenenPanel.classList.add('versteckt'); });

  /* Reich-Panel */
  var reichPanel = document.getElementById('reichPanel');
  function reichListeFuellen() {
    var ul = document.getElementById('reichListe');
    ul.innerHTML = '';
    if (!state.realms.length) {
      var li = document.createElement('li');
      li.textContent = 'Noch keine Reiche angelegt.';
      ul.appendChild(li);
    }
    state.realms.forEach(function (r) {
      var li = document.createElement('li');
      var farbe = document.createElement('input');
      farbe.type = 'color'; farbe.value = r.color;
      farbe.addEventListener('focus', pushUndo);
      farbe.addEventListener('input', function () { r.color = this.value; autospeichern(); requestRender(); });
      var name = document.createElement('input');
      name.type = 'text'; name.value = r.name;
      name.addEventListener('focus', pushUndo);
      name.addEventListener('input', function () { r.name = this.value; autospeichern(); if (sel) panelAktualisieren(); });
      var weg = document.createElement('button');
      weg.textContent = 'Entfernen';
      weg.className = 'weg';
      weg.addEventListener('click', function () {
        pushUndo();
        state.realms.splice(state.realms.indexOf(r), 1);
        for (var i = 0; i < state.territories.length; i++)
          if (state.territories[i].realmId === r.id) state.territories[i].realmId = null;
        touch(); autospeichern(); reichListeFuellen(); requestRender();
      });
      li.appendChild(farbe); li.appendChild(name); li.appendChild(weg);
      ul.appendChild(li);
    });
  }
  document.getElementById('knReichNeu').addEventListener('click', function () {
    var n = document.getElementById('neuesReichName').value.trim();
    var f = document.getElementById('neuesReichFarbe').value;
    if (!n) { zeigeMeldung('Dem Reich fehlt ein Name.'); return; }
    pushUndo();
    state.realms.push({ id: 'reich_' + Date.now(), name: n, color: f });
    document.getElementById('neuesReichName').value = '';
    touch(); autospeichern(); reichListeFuellen();
    if (sel && sel.type === 'territory') panelAktualisieren();
    zeigeMeldung('Reich angelegt: ' + n, true);
  });
  document.getElementById('knReiche').addEventListener('click', function () {
    reichPanel.classList.toggle('versteckt');
    ebenenPanel.classList.add('versteckt');
    menuePanel.classList.add('versteckt');
    reichListeFuellen();
  });
  document.getElementById('knReichZu').addEventListener('click', function () { reichPanel.classList.add('versteckt'); });

  /* Menü */
  var menuePanel = document.getElementById('menuePanel');
  document.getElementById('knMenue').addEventListener('click', function () {
    menuePanel.classList.toggle('versteckt');
    ebenenPanel.classList.add('versteckt');
    reichPanel.classList.add('versteckt');
  });
  document.getElementById('knMenueZu').addEventListener('click', function () { menuePanel.classList.add('versteckt'); });
  document.getElementById('knSichern').addEventListener('click', sichern);
  document.getElementById('dateiEingabe').addEventListener('change', function () {
    var f = this.files[0];
    if (!f) return;
    var fr = new FileReader();
    fr.onload = function () { laden(fr.result); menuePanel.classList.add('versteckt'); };
    fr.readAsText(f);
    this.value = '';
  });
  document.getElementById('knNeu').addEventListener('click', function () {
    if (!window.confirm('Wirklich eine neue, leere Karte beginnen? Alles geht verloren.')) return;
    pushUndo();
    state = Model.newProject('Neue Karte');
    document.getElementById('projektname').value = state.name;
    sel = null; panelAktualisieren();
    allesAnzeigen(); autospeichern(); requestRender();
    menuePanel.classList.add('versteckt');
  });

  /* Kopfzeile */
  document.getElementById('projektname').addEventListener('input', function () {
    state.name = this.value; autospeichern();
  });
  document.getElementById('knRueck').addEventListener('click', undo);
  document.getElementById('knVor').addEventListener('click', redo);
  document.getElementById('knAlles').addEventListener('click', allesAnzeigen);

  var wz = document.querySelectorAll('.werkzeug');
  for (var i = 0; i < wz.length; i++) {
    (function (b) {
      b.addEventListener('click', function () { setzeWerkzeug(b.getAttribute('data-werk')); });
    })(wz[i]);
  }

  /* ---------- Start ---------- */

  function resize() {
    var dpr = window.devicePixelRatio || 1;
    canvas.width = canvas.clientWidth * dpr;
    canvas.height = canvas.clientHeight * dpr;
    requestRender();
  }
  window.addEventListener('resize', resize);

  function start() {
    var geladen = null;
    try { geladen = JSON.parse(localStorage.getItem(AUTOSAVE_KEY) || 'null'); } catch (e) {}
    if (geladen && geladen.s && geladen.s.territories && !Model.validate(geladen.s).length) {
      state = geladen.s;
      zeigeMeldung('Gespeicherte Karte wiederhergestellt.', true);
    } else {
      state = Model.newProject('Neue Karte');
    }
    document.getElementById('projektname').value = state.name || '';
    setzeWerkzeug('auswahl');
    aktualisiereKnöpfe();
    resize();
    allesAnzeigen();
  }
  start();

  /* Minimaler Hook für automatisierte Tests (kein Teil der Bedienoberfläche). */
  window.__karte = {
    holeState: function () { return state; },
    ansicht: function () { return view; },
    auswahl: function () { return sel; },
    nachBildschirm: toScreen,
    nachWelt: function (x, y) { return { x: (x - view.ox) / view.scale, y: (y - view.oy) / view.scale }; },
    setzeWerkzeug: setzeWerkzeug,
    undo: undo,
    redo: redo,
    ladeJson: laden
  };
})();
