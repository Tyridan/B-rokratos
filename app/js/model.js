/* Datenmodell: Projekt-Zustand, geteilte Ankerpunkte, Gebiets-Hierarchie,
   effektive Flächen (Land ∩ Kontur − Kinder), Reiche mit Vererbung.
   UMD: Browser window.Model / Node module.exports. Benötigt Geo und PolyBool. */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    var PB = null;
    try {
      var fs = require('fs'), vm = require('vm');
      var src = fs.readFileSync(__dirname + '/vendor/polybool.min.js', 'utf8');
      var sandbox = { window: {}, self: {}, document: {} };
      vm.runInNewContext(src, sandbox);
      PB = sandbox.window.PolyBool;
    } catch (e) { PB = null; }
    module.exports = factory(require('./geometry.js'), PB);
  } else root.Model = factory(root.Geo, root.PolyBool);
})(typeof self !== 'undefined' ? self : this, function (Geo, PolyBool) {
  'use strict';

  var ITERS = 3;      /* Chaikin-Durchläufe, überall identisch */

  function newId(prefix, state) {
    state.__idc = (state.__idc || 0) + 1;
    return prefix + '_' + state.__idc;
  }

  function newProject(name) {
    return {
      v: 1,
      name: name || 'Neue Karte',
      points: {},
      land: [],
      territories: [],
      realms: [],
      mountains: [],
      rivers: [],
      places: [],
      layers: {
        land: { visible: true, locked: false },
        territories: { visible: true, locked: false },
        realms: { visible: true, locked: false },
        mountains: { visible: true, locked: false },
        rivers: { visible: true, locked: false },
        places: { visible: true, locked: false }
      }
    };
  }

  function clone(state) { return JSON.parse(JSON.stringify(state)); }

  /* ---------- Punkte & Ringe ---------- */

  function addPoints(state, pts) {
    var ids = [];
    for (var i = 0; i < pts.length; i++) {
      var id = newId('p', state);
      state.points[id] = { x: pts[i].x, y: pts[i].y };
      ids.push(id);
    }
    return ids;
  }

  function ringPts(state, ringIds) {
    var out = [];
    for (var i = 0; i < ringIds.length; i++) out.push(state.points[ringIds[i]]);
    return out;
  }

  /* Alle Ringe (Land, Gebiete, Gebirge), die die Kante (a,b) in einer
     Richtung enthalten. Liefert Objekt { owner, index }-Liste. */
  function ringsWithEdge(state, a, b) {
    var found = [];
    function scan(list, kind) {
      for (var i = 0; i < list.length; i++) {
        var ring = list[i].ring || list[i].path;
        if (!ring) continue;
        for (var j = 0; j < ring.length; j++) {
          var p = ring[j], q = ring[(j + 1) % ring.length];
          if (kind === 'open') q = ring[j + 1];
          if (p === a && q === b) { found.push({ owner: list[i], index: j }); break; }
        }
      }
    }
    scan(state.land, 'closed');
    scan(state.territories, 'closed');
    scan(state.mountains, 'closed');
    return found;
  }

  /* Fügt einen neuen Punkt zwischen a und b ein – in JEDEM Ring, der die
     Kante (a,b) oder (b,a) enthält. Hält geteilte Grenzen exakt synchron. */
  function insertAnchorOnEdge(state, a, b, pos) {
    var id = newId('p', state);
    state.points[id] = { x: pos.x, y: pos.y };
    var hits = ringsWithEdge(state, a, b).concat(ringsWithEdge(state, b, a));
    for (var h = 0; h < hits.length; h++) {
      var ring = hits[h].owner.ring || hits[h].owner.path;
      ring.splice(hits[h].index + 1, 0, id);
    }
    return id;
  }

  function removeAnchor(state, pid) {
    var owners = [state.land, state.territories, state.mountains, state.rivers];
    for (var o = 0; o < owners.length; o++) {
      for (var i = 0; i < owners[o].length; i++) {
        var obj = owners[o][i];
        var ring = obj.ring || obj.path;
        if (!ring) continue;
        var idx = ring.indexOf(pid);
        if (idx !== -1 && ring.length <= 3) return { error: 'Mindestens 3 Anker müssen übrig bleiben.' };
      }
    }
    for (var o2 = 0; o2 < owners.length; o2++) {
      for (var i2 = 0; i2 < owners[o2].length; i2++) {
        var obj2 = owners[o2][i2];
        var ring2 = obj2.ring || obj2.path;
        if (!ring2) continue;
        var idx2 = ring2.indexOf(pid);
        if (idx2 !== -1) ring2.splice(idx2, 1);
      }
    }
    delete state.points[pid];
    return { ok: true };
  }

  /* ---------- Land ---------- */

  function addLand(state, pts) {
    if (pts.length < 3) return { error: 'Eine Landmasse braucht mindestens 3 Punkte.' };
    var ids = addPoints(state, pts);
    var land = { id: newId('l', state), ring: ids };
    state.land.push(land);
    /* Wurzelgebiet über derselben Küste (gleiche Punkt-IDs => identische Grenze) */
    state.territories.push({
      id: newId('t', state), parent: null, ring: ids.slice(),
      name: 'Land', notes: '', realmId: null
    });
    return { ok: true, landId: land.id };
  }

  /* ---------- Effektive Flächen ----------
     domain(T)   = Kontur(T) ∩ Land ∩ domain(Elternteil)  – Raum von T inkl. Untergebiete
     drawn(T)    = domain(T) − domain aller Kinder       – sichtbare Fläche
     Regel: alles wird laufend gegen das Land geschnitten; Provinzen können
     daher niemals über das Land hinausragen, auch nicht nach Landänderungen. */

  function toPolyBool(pts) {
    var regions = [], cur = [];
    for (var i = 0; i < pts.length; i++) {
      var p = [pts[i].x, pts[i].y];
      if (!cur.length || p[0] !== cur[cur.length - 1][0] || p[1] !== cur[cur.length - 1][1]) cur.push(p);
    }
    if (cur.length > 2) regions.push(cur);
    return { regions: regions, inverted: false };
  }

  function fromPolyBool(pb) {
    var out = [];
    if (!pb || !pb.regions) return out;
    for (var i = 0; i < pb.regions.length; i++) {
      var pts = [];
      for (var j = 0; j < pb.regions[i].length; j++) pts.push({ x: pb.regions[i][j][0], y: pb.regions[i][j][1] });
      if (pts.length > 2) out.push(pts);
    }
    return out;
  }

  function landPoly(state) {
    var result = { regions: [], inverted: false };
    for (var i = 0; i < state.land.length; i++) {
      var ring = Geo.chaikinClosed(ringPts(state, state.land[i].ring), ITERS);
      var pb = toPolyBool(ring);
      result = result.regions.length ? PolyBool.union(result, pb) : pb;
    }
    return result;
  }

  function terrById(state, id) {
    for (var i = 0; i < state.territories.length; i++) if (state.territories[i].id === id) return state.territories[i];
    return null;
  }

  function domainPoly(state, terr) {
    state.__cache = state.__cache || {};
    var key = 'd' + terr.id;
    if (state.__cache.rev === state.__rev && state.__cache[key]) return state.__cache[key];
    if (state.__cache.rev !== state.__rev) state.__cache = { rev: state.__rev };
    var ring = Geo.chaikinClosed(ringPts(state, terr.ring), ITERS);
    var area = PolyBool.intersect(toPolyBool(ring), landPoly(state));
    if (terr.parent) {
      var p = terrById(state, terr.parent);
      if (p) area = PolyBool.intersect(area, domainPoly(state, p));
    }
    state.__cache[key] = area;
    return area;
  }

  /* Sichtbare Fläche eines Gebiets als Liste von Polygonen (Punktlisten). */
  function effectivePolys(state, terr) {
    state.__cache = state.__cache || {};
    var key = 'e' + terr.id;
    if (state.__cache.rev === state.__rev && state.__cache[key]) return state.__cache[key];
    if (state.__cache.rev !== state.__rev) state.__cache = { rev: state.__rev };
    var area = domainPoly(state, terr);
    var children = childrenOf(state, terr.id);
    for (var c = 0; c < children.length; c++) {
      area = PolyBool.difference(area, domainPoly(state, children[c]));
    }
    var polys = fromPolyBool(area);
    state.__cache[key] = polys;
    return polys;
  }

  function hitTest(state, pt) {
    /* Blätter (ohne Kinder) bevorzugen, Container nur als Rückfallebene. */
    var bestLeaf = null, bestLeafArea = Infinity;
    var bestCont = null, bestContArea = Infinity;
    for (var i = 0; i < state.territories.length; i++) {
      var t = state.territories[i];
      var polys = effectivePolys(state, t);
      var hit = false, area = 0;
      for (var p = 0; p < polys.length; p++) {
        area += Math.abs(Geo.polygonArea(polys[p]));
        if (Geo.pointInPolygon(pt, polys[p])) hit = true;
      }
      if (!hit || area <= 0) continue;
      var hatKinder = false;
      for (var k = 0; k < state.territories.length; k++)
        if (state.territories[k].parent === t.id) { hatKinder = true; break; }
      if (hatKinder) { if (area < bestContArea) { bestCont = t; bestContArea = area; } }
      else { if (area < bestLeafArea) { bestLeaf = t; bestLeafArea = area; } }
    }
    return bestLeaf || bestCont;
  }

  /* ---------- Hierarchie & Reiche ---------- */

  function childrenOf(state, id) {
    var out = [];
    for (var i = 0; i < state.territories.length; i++)
      if (state.territories[i].parent === id) out.push(state.territories[i]);
    return out;
  }

  function isRoot(terr) { return !terr.parent; }

  /* Oberste Provinz eines Gebiets: im Baum aufsteigen, bis der Elternteil
     ein Wurzelgebiet (Landmasse) ist. */
  function provinceOf(state, terr) {
    var t = terr;
    while (t && t.parent) {
      var p = terrById(state, t.parent);
      if (!p || isRoot(p)) break;
      t = p;
    }
    return t;
  }

  /* Vererbung: Reich kommt von der obersten Provinz. */
  function realmOf(state, terr) {
    return provinceOf(state, terr).realmId || null;
  }

  function realmById(state, id) {
    for (var i = 0; i < state.realms.length; i++) if (state.realms[i].id === id) return state.realms[i];
    return null;
  }

  function setRealm(state, terrId, realmId) {
    var t = terrById(state, terrId);
    if (!t) return { error: 'Gebiet nicht gefunden.' };
    var p = t.parent ? terrById(state, t.parent) : null;
    if (!p || !isRoot(p))
      return { error: 'Nur oberste Provinzen bekommen ein Reich. Untergebiete erben es.' };
    t.realmId = realmId;
    return { ok: true };
  }

  /* ---------- Gebiet teilen ---------- */

  function splitTerritory(state, terrId, chainPts) {
    var terr = null;
    for (var i = 0; i < state.territories.length; i++) if (state.territories[i].id === terrId) terr = state.territories[i];
    if (!terr) return { error: 'Gebiet nicht gefunden.' };

    var anchorRing = ringPts(state, terr.ring);
    var ringIdsSnap = terr.ring.slice();          /* Snapshot VOR dem Einfügen */
    var res = Geo.splitPolygon(anchorRing, chainPts);
    if (res.error) return { error: res.error };

    /* Neue Anker für Entry/Exit auf der alten Grenze erzeugen und überall
       dort einfügen, wo die betroffene Kante geteilt wird. */
    var chain = res.chain;               /* [Entry, ...innenliegende..., Exit] */
    var inner = chain.slice(1, chain.length - 1);

    var firstOld = res.polyA[0], lastA = res.polyA[0];
    /* Entry liegt auf Kante (ringIdx) zwischen zwei vorhandenen Anker-IDs;
       wir bestimmen sie über den ursprünglichen Ring. */
    var evOnEdge = findEdgeFor(anchorRing, terr.ring, chain[0]);
    var exOnEdge = findEdgeFor(anchorRing, terr.ring, chain[chain.length - 1]);
    if (evOnEdge.error || exOnEdge.error) return { error: 'Teilung fehlgeschlagen: Kante nicht gefunden.' };

    var ePid = insertAnchorOnEdge(state, evOnEdge.a, evOnEdge.b, chain[0]);
    var xPid = insertAnchorOnEdge(state, exOnEdge.a, exOnEdge.b, chain[chain.length - 1]);
    if (ePid === xPid) return { error: 'Teillinie zu kurz.' };

    var innerIds = addPoints(state, inner);

    /* polyA: Entry -> chain -> Exit -> Ringknoten (gerundete Anker-IDs). */
    var ringIdsA = [];
    for (var a = 0; a < res.polyA.length; a++) {
      var p = res.polyA[a];
      if (same(p, chain[0])) ringIdsA.push(ePid);
      else if (same(p, chain[chain.length - 1])) ringIdsA.push(xPid);
      else if (findInnerIndex(p, inner) !== -1) ringIdsA.push(innerIds[findInnerIndex(p, inner)]);
      else ringIdsA.push(pidOfPoint(state, p, ringIdsSnap, anchorRing));
    }
    var ringIdsB = [];
    for (var b = 0; b < res.polyB.length; b++) {
      var p2 = res.polyB[b];
      if (same(p2, chain[0])) ringIdsB.push(ePid);
      else if (same(p2, chain[chain.length - 1])) ringIdsB.push(xPid);
      else if (findInnerIndex(p2, inner) !== -1) ringIdsB.push(innerIds[findInnerIndex(p2, inner)]);
      else ringIdsB.push(pidOfPoint(state, p2, ringIdsSnap, anchorRing));
    }

    /* Alte Anker-IDs, die in keinem der beiden Teile liegen, sind jetzt
       überflüssig – aber sie können noch zu Küste/Nachbarn gehören und
       werden daher nicht gelöscht. */

    var idA = newId('t', state);
    var idB = newId('t', state);
    var children = childrenOf(state, terr.id);

    /* Das geteilte Gebiet bleibt als Container bestehen; die beiden Teile
       werden seine Kinder (so entsteht die Hierarchie der Untergebiete). */
    var partA = { id: idA, parent: terr.id, ring: dedupe(ringIdsA), name: 'Neues Gebiet', notes: '', realmId: null };
    var partB = { id: idB, parent: terr.id, ring: dedupe(ringIdsB), name: 'Neues Gebiet', notes: '', realmId: null };
    state.territories.push(partA, partB);

    /* Bisherige Kinder dem Teil zuordnen, in dem ihr Mittelpunkt liegt. */
    for (var c = 0; c < children.length; c++) {
      var cc = Geo.centroid(ringPts(state, children[c].ring));
      var inA = Geo.pointInPolygon(cc, res.polyA);
      var inB = Geo.pointInPolygon(cc, res.polyB);
      children[c].parent = (inB && !inA) ? idB : idA;
    }
    return { ok: true, a: idA, b: idB };
  }

  function findEdgeFor(anchorRing, ringIds, pt) {
    for (var i = 0; i < anchorRing.length; i++) {
      var a = anchorRing[i], b = anchorRing[(i + 1) % anchorRing.length];
      var len = Geo.dist(a, b);
      var dPt = Geo.dist(pt, a) + Geo.dist(pt, b);
      if (Math.abs(dPt - len) < 0.01) return { a: ringIds[i], b: ringIds[(i + 1) % ringIds.length] };
    }
    return { error: 'keine Kante' };
  }

  function pidOfPoint(state, pt, ringIds, anchorRing) {
    for (var i = 0; i < anchorRing.length; i++) {
      if (same(anchorRing[i], pt)) return ringIds[i];
    }
    return null;
  }

  function same(p, q) { return Math.abs(p.x - q.x) < 0.01 && Math.abs(p.y - q.y) < 0.01; }
  function findInnerIndex(p, inner) {
    for (var i = 0; i < inner.length; i++) if (same(p, inner[i])) return i;
    return -1;
  }
  function dedupe(ids) {
    var out = [];
    for (var i = 0; i < ids.length; i++) if (ids[i] && out[out.length - 1] !== ids[i]) out.push(ids[i]);
    if (out.length > 1 && out[0] === out[out.length - 1]) out.pop();
    return out;
  }

  /* ---------- Validierung (für Tests und nach dem Laden) ---------- */

  function validate(state) {
    var errs = [];
    var byId = {};
    for (var i = 0; i < state.territories.length; i++) byId[state.territories[i].id] = state.territories[i];
    for (var j = 0; j < state.territories.length; j++) {
      var t = state.territories[j];
      if (t.parent && !byId[t.parent]) errs.push('Verweis auf fehlendes Elternteil: ' + t.id);
      if (t.parent === t.id) errs.push('Gebiet ist sein eigener Elternteil: ' + t.id);
      for (var k = 0; k < t.ring.length; k++) if (!state.points[t.ring[k]]) errs.push('Fehlender Anker in ' + t.id);
      if (t.realmId && !(t.parent && byId[t.parent] && isRoot(byId[t.parent])))
        errs.push('Reich nur auf obersten Provinzen erlaubt: ' + t.id);
    }
    /* Genau ein Platz in der Hierarchie: Zyklen ausschließen. */
    for (var m = 0; m < state.territories.length; m++) {
      var seen = {}, cur = state.territories[m], steps = 0;
      while (cur && cur.parent && steps < 1000) {
        if (seen[cur.id]) { errs.push('Zyklus in Hierarchie bei ' + cur.id); break; }
        seen[cur.id] = true;
        cur = byId[cur.parent];
        steps++;
      }
    }
    return errs;
  }

  return {
    ITERS: ITERS,
    newProject: newProject, clone: clone,
    addPoints: addPoints, ringPts: ringPts, insertAnchorOnEdge: insertAnchorOnEdge,
    removeAnchor: removeAnchor,
    addLand: addLand, landPoly: landPoly, domainPoly: domainPoly, effectivePolys: effectivePolys, hitTest: hitTest,
    terrById: terrById, childrenOf: childrenOf, provinceOf: provinceOf, isRoot: isRoot,
    realmOf: realmOf, realmById: realmById,
    setRealm: setRealm, splitTerritory: splitTerritory,
    validate: validate
  };
});
