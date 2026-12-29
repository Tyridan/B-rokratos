/* Logik-Tests für Geometrie und Datenmodell. Ausführen: node app/tests/logik-tests.js */
process.chdir(__dirname + '/..');
const M = require('../js/model.js');
const Geo = require('../js/geometry.js');

let fehler = 0;
function check(name, bedingung, extra) {
  if (bedingung) console.log('OK   ' + name);
  else { fehler++; console.log('FEHLER ' + name + (extra !== undefined ? ' -> ' + JSON.stringify(extra) : '')); }
}

/* ---- Geo.splitPolygon ---- */
const quadrat = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
const lForm = [{ x: 0, y: 0 }, { x: 200, y: 0 }, { x: 200, y: 100 }, { x: 100, y: 100 }, { x: 100, y: 200 }, { x: 0, y: 200 }];

let r = Geo.splitPolygon(quadrat, [{ x: 50, y: -20 }, { x: 50, y: 120 }]);
check('Quadrat vertikal geteilt (2 Teile)', !r.error && r.polyA.length >= 3 && r.polyB.length >= 3, r.error);
check('Teilflächen ergeben das Ganze (Quadrat)',
  Math.abs(Geo.polygonArea(r.polyA)) + Math.abs(Geo.polygonArea(r.polyB)) === 10000);

r = Geo.splitPolygon(quadrat, [{ x: 50, y: 50 }, { x: 50, y: 120 }]);
check('Teillinie darf innerhalb beginnen', !r.error, r.error);

r = Geo.splitPolygon(quadrat, [{ x: 150, y: -20 }, { x: 150, y: 120 }]);
check('Nicht durchquerende Linie wird abgelehnt', !!r.error);

r = Geo.splitPolygon(lForm, [{ x: 50, y: -20 }, { x: 50, y: 250 }]);
check('Konkave L-Form geteilt', !r.error &&
  Math.abs(Geo.polygonArea(r.polyA)) + Math.abs(Geo.polygonArea(r.polyB)) === 30000, r.error);

/* ---- Modell: Land, Teilen, Hierarchie, Reiche ---- */
let s = M.newProject('Test');
M.addLand(s, [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }]);
check('Land: 1 Landmasse + 1 Wurzelgebiet', s.land.length === 1 && s.territories.length === 1);
const root = s.territories[0];
check('Wurzelgebiet teilt Küstenanker (gemeinsame IDs)', root.ring.join() === s.land[0].ring.join());

const r1 = M.splitTerritory(s, root.id, [{ x: 50, y: -20 }, { x: 50, y: 120 }]);
check('Erste Teilung: 2 Provinzen als Kinder', r1.ok && M.childrenOf(s, root.id).length === 2, r1.error);
const A = M.terrById(s, r1.a), B = M.terrById(s, r1.b);
check('Geteilte Grenze: identische Anker-IDs', A.ring.filter(id => B.ring.includes(id)).length >= 2);

const r2 = M.splitTerritory(s, B.id, [{ x: 75, y: 20 }, { x: 75, y: 80 }]);
check('Zweite Teilung: Untergebiete', r2.ok && M.childrenOf(s, B.id).length === 2, r2.error);

s.realms.push({ id: 'r1', name: 'Nordreich', color: '#c33' });
const B1 = M.terrById(s, r2.a), B2 = M.terrById(s, r2.b);
check('Reich nur auf oberste Provinz', M.setRealm(s, A.id, 'r1').ok && !!M.setRealm(s, B1.id, 'r1').error);
check('Reich wird vererbt', M.setRealm(s, B.id, 'r1').ok && M.realmOf(s, B1) === 'r1' && M.realmOf(s, B2) === 'r1');
check('Ohne Reich: null', M.realmOf(s, M.terrById(s, root.id)) === null);

const flaeche = t => M.effectivePolys(s, t).reduce((a, p) => a + Math.abs(Geo.polygonArea(p)), 0);
check('Blatt-Flächen vorhanden', flaeche(A) > 500 && flaeche(B1) > 200 && flaeche(B2) > 200,
  { A: flaeche(A), B1: flaeche(B1), B2: flaeche(B2) });
check('Antippen trifft tiefstes Gebiet',
  M.hitTest(s, { x: 10, y: 50 }).id === A.id &&
  M.hitTest(s, { x: 60, y: 50 }).id === B1.id &&
  M.hitTest(s, { x: 90, y: 50 }).id === B2.id);

/* Land schrumpfen: Provinzen werden automatisch zurückgeschnitten */
const ecke = Object.keys(s.points).find(id => s.points[id].x === 100 && s.points[id].y === 100);
const vorC = flaeche(B2);
s.points[ecke] = { x: 60, y: 60 };
s.__rev = 1;
check('Provinz bleibt nach Landschrumpfung gültig und kleiner', M.effectivePolys(s, B2).length > 0 && flaeche(B2) < vorC,
  { vor: vorC, nach: flaeche(B2) });
check('Validierung ohne Fehler', M.validate(s).length === 0, M.validate(s));

/* Anker entfernen (min. 3) und Einfügen überall auf der Kante */
const geteilt = A.ring.find(id => B.ring.includes(id));
check('Gemeinsamen Anker entfernen', M.removeAnchor(s, geteilt).ok);
s.__rev = 2;
check('Nach Entfernen gültig', M.validate(s).length === 0);
const a0 = A.ring[0], a1 = A.ring[1];
const davor = s.land[0].ring.length;
const neuId = M.insertAnchorOnEdge(s, a0, a1, { x: (s.points[a0].x + s.points[a1].x) / 2, y: (s.points[a0].y + s.points[a1].y) / 2 });
check('Anker-Einfügen wirkt in allen Ringen dieser Kante', s.land[0].ring.includes(neuId) && s.land[0].ring.length === davor + 1);

/* Serialisierungs-Rundflug */
const s2 = JSON.parse(JSON.stringify(s));
check('JSON-Rundflug bleibt gültig', M.validate(s2).length === 0 && M.effectivePolys(s2, s2.territories[0]).length >= 0);

/* Mehrfachteilung entlang derselben Kante (Splitter-Empfindlichkeit) */
let s3 = M.newProject('T2');
M.addLand(s3, [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }]);
const r3a = M.splitTerritory(s3, s3.territories[0].id, [{ x: 50, y: -20 }, { x: 50, y: 120 }]);
const r3b = M.splitTerritory(s3, r3a.a, [{ x: 25, y: -20 }, { x: 25, y: 120 }]);
const r3c = M.splitTerritory(s3, r3b.a, [{ x: 12, y: -20 }, { x: 12, y: 120 }]);
check('Mehrfachteilung in der gleichen Richtung', r3a.ok && r3b.ok && r3c.ok, [r3a.error, r3b.error, r3c.error]);
check('Hierarchie nach Mehrfachteilung gültig', M.validate(s3).length === 0, M.validate(s3));

console.log(fehler === 0 ? '\nALLE LOGIK-TESTS BESTANDEN' : '\n' + fehler + ' FEHLER');
process.exit(fehler === 0 ? 0 : 1);
