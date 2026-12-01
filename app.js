'use strict';

/*
 * szekrenyneked.hu – Demo 1, I–VII. lépés (teszt)
 * Verge3D 4.14, sima JavaScript (Puzzles nélkül).
 *
 * Mit tud:
 *  - betölti a szobát (butorneked_demo_1.gltf)
 *  - betölti a bútor sablont (furniture.gltf) és a méretező jelölőt (size_helper.gltf)
 *  - kattintással kijelölés (egyszerre egy bútor, körvonallal)
 *  - mozgatás HTML gombokkal (ideiglenes), a szoba határán belül, ütközésvizsgálattal
 *  - bútor hozzáadása és a kijelölt törlése
 *  - SZERKESZTŐ MÓD: a kijelölt bútor átméretezése az empty_helper_* empty objektumoknál
 *    megjelenő jelölők húzásával (blendshape-ekkel). Szerkesztő módban nem lehet
 *    hozzáadni, törölni, mozgatni és másik bútort kijelölni.
 *  - POLCOK: szerkesztő módban a „Polcok” mezővel megadható a polcok száma. A polcok a
 *    furniture.gltf empty_helper_inner_bottom és empty_helper_inner_top empty-je között,
 *    egyenlő szabad távolságokkal helyezkednek el, és követik a bútor méretét (shelf.gltf).
 *  - TAKARÁS: szerkesztő módban a „Takarás” menüvel választható: polc (nyitott), ajtó vagy fiók.
 *    Ajtó: door_left.gltf / door_right.gltf, a bútor empty_hinge_left / empty_hinge_right
 *    empty-jénél forog (kétszárnyú vagy egyszárnyú). Fiók: drawer.gltf, a belső teret
 *    függőlegesen kitöltik. Mindkettő követi a bútor méretét blendshape-ekkel.
 *  - NYITÁS: szerkesztő módon kívül az ajtószárnyra / fiókra kattintva és az egérgombot
 *    (vagy ujjat) lenyomva tartva az ajtó követi a mutatót (0–180°), a fiók ki-be húzható.
 *    A fiók nem húzható ki teljesen a bútorból.
 *
 * Mértékegység: a jelenet méterben van, a UI milliméterben mutatja az értékeket.
 *
 * Tengelyek: a blendshape nevek Blender tengelyeket jelölnek (Z felfelé), a jelenetben
 * viszont glTF tengelyek vannak (Y felfelé):
 *   size_x = szélesség (jelenet X), size_y = mélység (jelenet Z), size_z = magasság (jelenet Y).
 *   Az empty_helper_x_plus / _x_minus / _y / _z empty-k ugyanezt a Blender-betűt követik
 *   (x = szélesség, két oldali helper; y = mélység; z = magasság).
 */

const CONFIG = {
  containerId: 'v3d-container',
  roomUrl: 'butorneked_demo_1.gltf',
  furnitureUrl: 'furniture.gltf',
  markerUrl: 'size_helper.gltf',
  roomNodeName: 'Plane',            // a szoba objektuma a butorneked_demo_1.gltf-ben
  furnitureNodeName: 'furniture',   // a bútor objektuma a furniture.gltf-ben
  markerNodeName: 'size_helper',    // a jelölő objektuma a size_helper.gltf-ben
  shelfUrl: 'shelf.gltf',
  shelfNodeNames: ['shelf', 'Cube'], // a polc objektuma a shelf.gltf-ben (a „Cube” csak tartalék név)
  innerBottomName: 'empty_helper_inner_bottom', // a belső tér alja a furniture.gltf-ben
  innerTopName: 'empty_helper_inner_top',       // a belső tér teteje a furniture.gltf-ben
  defaultShelfCount: 0,             // ennyi polccal kerül be egy új bútor
  maxShelves: 20,                   // legfeljebb ennyi polc adható meg
  doorLeftUrl: 'door_left.gltf',
  doorRightUrl: 'door_right.gltf',
  drawerUrl: 'drawer.gltf',
  doorLeftNodeNames: ['door_left'],   // az ajtószárny mesh-e (nem a root empty)
  doorRightNodeNames: ['door_right'],
  drawerNodeNames: ['drawer'],
  hingeLeftName: 'empty_hinge_left',   // a bal ajtószárny zsanérja a furniture.gltf-ben
  hingeRightName: 'empty_hinge_right', // a jobb ajtószárny zsanérja
  doorGap: 0.002,                   // m: a két ajtószárny közti rés (kétszárnyú ajtónál)
  doorMaxAngle: Math.PI,            // az ajtó legnagyobb kinyitási szöge (180°)
  defaultCover: 'shelf',            // 'shelf' | 'door' | 'drawer'
  defaultDoorMode: 'double',        // 'double' | 'left' | 'right'
  defaultDrawerCount: 2,            // ennyi fiókkal jelenik meg, ha fiókos takarást választanak
  maxDrawers: 10,
  minDrawerHeight: 0.06,            // m: egy fiók legkisebb magassága
  drawerGap: 0.003,                 // m: két fiók közti rés
  drawerMaxPull: 0.8,               // a fiók mélységének ekkora részéig húzható ki
  minShelfGap: 0.1,                 // m: két polc (vagy polc és bútorlap) közti legkisebb szabad távolság
  helperNamePattern: /^(?:empty|size)_helper_([xyz])/i, // pl. empty_helper_x_plus, empty_helper_x_minus, empty_helper_y, empty_helper_z
  spawnGrid: 0.1,                   // m: ennyi lépésekkel keres szabad helyet új bútornak
  collisionEps: 0.0005,             // m: ennyi átfedést még nem tekintünk ütközésnek (0,5 mm)
  outlineColor: 0xff8a00,
  clickMaxMovePx: 6                 // ennél kisebb mozgás a kurzorral = kattintás, nem forgatás
};

const AXES = {
  width:  { morph: 'size_x', world: 'x', label: 'szélesség' },
  depth:  { morph: 'size_y', world: 'z', label: 'mélység' },
  height: { morph: 'size_z', world: 'y', label: 'magasság' }
};
const AXIS_BY_LETTER = { x: 'width', y: 'depth', z: 'height' };

// Ha a betöltő nem adja meg a blendshape neveket, a jelenlegi furniture.gltf sorrendjét használjuk.
const DEFAULT_MORPH_ORDER = ['size_x', 'size_y', 'size_z'];

const BOX_EDGES = [
  [0, 1], [1, 2], [2, 3], [3, 0],
  [4, 5], [5, 6], [6, 7], [7, 4],
  [0, 4], [1, 5], [2, 6], [3, 7]
];

const state = {
  app: null,
  furnitureGroup: null,    // ide kerülnek a bútor példányok
  markerGroup: null,       // a méretező jelölők (csak szerkesztő módban látszanak)
  furnitureTemplate: null,
  shelfTemplate: null,
  parts: { doorLeft: null, doorRight: null, drawer: null }, // { template, cal } a takarás elemeihez
  shelf: null,             // a polc mérései: { thickness, centerY, axes }
  markerTemplate: null,
  roomBox: null,           // v3d.Box3: a szoba határai (méter)
  calib: null,             // blendshape kalibráció tengelyenként
  defaultSize: null,       // a sablon mérete (méter): { width, height, depth }
  selected: null,
  outline: null,           // körvonal a kijelölt bútor körül
  editMode: false,
  drag: null,
  partDrag: null,          // éppen húzott ajtó vagy fiók
  counter: 0,
  ready: false,
  raycaster: null,
  ndc: null,
  notice: ''
};

const handleInfo = new WeakMap(); // bútor -> [{ empty, axisKey, frac, holder }]
const innerInfo = new WeakMap();  // bútor -> { bottom, top }: a belső tér alsó és felső empty-je
const hingeInfo = new WeakMap();  // bútor -> { left, right }: az ajtók zsanér empty-jei

const ui = {
  add: document.getElementById('btn-add'),
  del: document.getElementById('btn-delete'),
  edit: document.getElementById('btn-edit'),
  shelfCount: document.getElementById('shelf-count'),
  shelfMinus: document.getElementById('btn-shelf-minus'),
  shelfPlus: document.getElementById('btn-shelf-plus'),
  cover: document.getElementById('cover-select'),
  doorMode: document.getElementById('door-mode'),
  drawerCount: document.getElementById('drawer-count'),
  drawerMinus: document.getElementById('btn-drawer-minus'),
  drawerPlus: document.getElementById('btn-drawer-plus'),
  selCover: document.getElementById('sel-cover'),
  xMinus: document.getElementById('btn-xminus'),
  xPlus: document.getElementById('btn-xplus'),
  zMinus: document.getElementById('btn-zminus'),
  zPlus: document.getElementById('btn-zplus'),
  step: document.getElementById('step-mm'),
  selName: document.getElementById('sel-name'),
  selPos: document.getElementById('sel-pos'),
  selSize: document.getElementById('sel-size'),
  selShelves: document.getElementById('sel-shelves'),
  selDrawers: document.getElementById('sel-drawers'),
  count: document.getElementById('count'),
  room: document.getElementById('room-info'),
  status: document.getElementById('status')
};

/* ---------------------------------------------------------------------------
 * Segédfüggvények
 * ------------------------------------------------------------------------ */

function log(...args) {
  console.log('[demo]', ...args);
}

function setStatus(text, isError) {
  ui.status.textContent = text;
  ui.status.classList.toggle('error', !!isError);
}

function mm(meters) {
  return Math.round(meters * 1000);
}

function isInside(ancestor, obj) {
  for (let o = obj; o; o = o.parent) {
    if (o === ancestor) {
      return true;
    }
  }
  return false;
}

/* --- Blendshape-kezelés ---------------------------------------------------- */

function morphIndex(mesh, name) {
  const n = mesh.morphTargetInfluences ? mesh.morphTargetInfluences.length : 0;
  if (mesh.morphTargetDictionary && name in mesh.morphTargetDictionary) {
    return mesh.morphTargetDictionary[name];
  }
  const names = mesh.userData && mesh.userData.targetNames;
  if (Array.isArray(names)) {
    const i = names.indexOf(name);
    if (i >= 0) {
      return i;
    }
  }
  const j = DEFAULT_MORPH_ORDER.indexOf(name);
  return j >= 0 && j < n ? j : -1;
}

function setWeights(root, weightMap) {
  root.traverse(mesh => {
    if (!mesh.isMesh || !mesh.morphTargetInfluences) {
      return;
    }
    if (mesh.userData.isPart && !root.userData.isPart) {
      return; // a polcok súlyait külön számoljuk (applyShelfMorphs)
    }
    for (const name in weightMap) {
      const i = morphIndex(mesh, name);
      if (i >= 0 && i < mesh.morphTargetInfluences.length) {
        mesh.morphTargetInfluences[i] = weightMap[name];
      }
    }
  });
}

/* A bútor befoglalója (világ koordináta, méter), a blendshape-eket figyelembe véve.
 * A v3d.Box3.setFromObject nem veszi figyelembe a blendshape-eket, ezért a csúcspontokat
 * mi számoljuk végig. weightMap megadásakor a mesh-ek aktuális súlyai helyett azt használja. */
function morphedBox(root, weightMap) {
  root.updateMatrixWorld(true);
  const box = new v3d.Box3();
  const v = new v3d.Vector3();

  root.traverse(mesh => {
    if (!mesh.isMesh || !mesh.geometry || !mesh.geometry.attributes.position) {
      return;
    }
    if (mesh.userData.isPart && !root.userData.isPart) {
      return; // a bútor befoglalójába a polcok nem számítanak bele
    }
    const geo = mesh.geometry;
    const pos = geo.attributes.position;
    const morphs = geo.morphAttributes && geo.morphAttributes.position;
    const relative = geo.morphTargetsRelative !== false;

    let infl = mesh.morphTargetInfluences;
    if (weightMap && infl) {
      infl = new Array(infl.length).fill(0);
      for (const name in weightMap) {
        const i = morphIndex(mesh, name);
        if (i >= 0 && i < infl.length) {
          infl[i] = weightMap[name];
        }
      }
    }

    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      if (morphs && infl) {
        const bx = v.x, by = v.y, bz = v.z;
        for (let m = 0; m < morphs.length; m++) {
          const w = infl[m];
          if (!w) {
            continue;
          }
          const a = morphs[m];
          if (relative) {
            v.x += w * a.getX(i);
            v.y += w * a.getY(i);
            v.z += w * a.getZ(i);
          } else {
            v.x += w * (a.getX(i) - bx);
            v.y += w * (a.getY(i) - by);
            v.z += w * (a.getZ(i) - bz);
          }
        }
      }
      v.applyMatrix4(mesh.matrixWorld);
      box.expandByPoint(v);
    }
  });
  return box;
}

function worldBox(obj) {
  return morphedBox(obj);
}

/* Egy blendshape-et 0 és 1 értéken megmérve kiderül, hogyan változik a méret.
 * Ebből számolja ki a kód a min/max méretet és a súly–méret összefüggést. */
function calibrate(template) {
  const zero = { size_x: 0, size_y: 0, size_z: 0 };
  const b0 = morphedBox(template, zero);
  const calib = {};
  const defaults = {};
  let valid = true;

  for (const key of Object.keys(AXES)) {
    const ax = AXES[key];
    const b1 = morphedBox(template, Object.assign({}, zero, { [ax.morph]: 1 }));
    const s0 = b0.max[ax.world] - b0.min[ax.world];
    const s1 = b1.max[ax.world] - b1.min[ax.world];
    const span = s1 - s0;
    const ok = Math.abs(span) > 1e-6;
    calib[key] = {
      s0, s1,
      min: Math.min(s0, s1),
      max: Math.max(s0, s1),
      dMin: ok ? (b1.min[ax.world] - b0.min[ax.world]) / span : 0,
      dMax: ok ? (b1.max[ax.world] - b0.max[ax.world]) / span : 0,
      valid: ok
    };
    defaults[key] = s0;
    valid = valid && ok;
    log('Blendshape ' + ax.morph + ' (' + ax.label + '): ' + mm(s0) + ' mm -> ' + mm(s1) + ' mm (0 -> 1)');
  }

  state.calib = calib;
  state.defaultSize = defaults;
  return valid;
}

/* --- Ütközés, szobahatár --------------------------------------------------- */

/* A bútor befoglalója a saját pozíciójához képest (méter). Így bármely
 * (x, z) pozícióra gyorsan kiszámolható, hol lenne a bútor. */
function footprint(obj) {
  const b = worldBox(obj);
  return {
    minX: b.min.x - obj.position.x,
    maxX: b.max.x - obj.position.x,
    minZ: b.min.z - obj.position.z,
    maxZ: b.max.z - obj.position.z,
    minY: b.min.y,
    maxY: b.max.y
  };
}

function otherBoxes(self) {
  return state.furnitureGroup.children
    .filter(child => child !== self)
    .map(worldBox);
}

function collides(fp, x, z, others) {
  const e = CONFIG.collisionEps;
  const aMinX = x + fp.minX;
  const aMaxX = x + fp.maxX;
  const aMinZ = z + fp.minZ;
  const aMaxZ = z + fp.maxZ;

  for (const o of others) {
    if (aMinX < o.max.x - e && aMaxX > o.min.x + e &&
        aMinZ < o.max.z - e && aMaxZ > o.min.z + e &&
        fp.minY < o.max.y - e && fp.maxY > o.min.y + e) {
      return true;
    }
  }
  return false;
}

function clampX(fp, x) {
  const lo = state.roomBox.min.x - fp.minX;
  const hi = state.roomBox.max.x - fp.maxX;
  return Math.min(Math.max(x, lo), hi);
}

function clampZ(fp, z) {
  const lo = state.roomBox.min.z - fp.minZ;
  const hi = state.roomBox.max.z - fp.maxZ;
  return Math.min(Math.max(z, lo), hi);
}

/* ---------------------------------------------------------------------------
 * Betöltés
 * ------------------------------------------------------------------------ */

function createApp() {
  if (typeof v3d === 'undefined') {
    setStatus('A v3d.js nem töltődött be. Ellenőrizd, hogy ott van-e az index.html mellett.', true);
    return;
  }

  const id = CONFIG.containerId;
  const preloader = v3d.SimplePreloader ? new v3d.SimplePreloader({ container: id }) : null;
  state.app = new v3d.App(id, null, preloader);

  state.app.loadScene(
    CONFIG.roomUrl,
    () => {
      state.app.enableControls();
      state.app.run();
      onRoomLoaded();
    },
    null,
    () => setStatus('Nem sikerült betölteni a szobát: ' + CONFIG.roomUrl, true)
  );
}

function onRoomLoaded() {
  const app = state.app;

  // A szoba határait a modellből olvassuk ki (méter).
  const room = app.scene.getObjectByName(CONFIG.roomNodeName);
  if (room) {
    room.updateMatrixWorld(true);
    state.roomBox = new v3d.Box3().setFromObject(room);
  } else {
    log('A szoba objektuma nem található (' + CONFIG.roomNodeName + '), 5 x 5 m a tartalék érték.');
    state.roomBox = new v3d.Box3(new v3d.Vector3(-2.5, 0, -2.5), new v3d.Vector3(2.5, 2.7, 2.5));
  }

  state.furnitureGroup = new v3d.Group();
  state.furnitureGroup.name = 'furniture_instances';
  app.scene.add(state.furnitureGroup);

  state.markerGroup = new v3d.Group();
  state.markerGroup.name = 'size_markers';
  app.scene.add(state.markerGroup);

  state.raycaster = new v3d.Raycaster();
  state.ndc = new v3d.Vector2();

  setupPicking();
  setupHandleDragging();
  loadTemplates();
  updateUI();
}

function isHelperName(name) {
  return CONFIG.helperNamePattern.test(name) ||
         name === CONFIG.hingeLeftName ||
         name === CONFIG.hingeRightName ||
         name === CONFIG.innerBottomName ||
         name === CONFIG.innerTopName;
}

/* Betölt egy glTF-et, kiveszi belőle a megadott nevű objektumot (több név is megadható,
 * sorban keresi őket), és sablonként eltárolja. A fájl többi objektumát eltávolítja a jelenetből.
 * collectHelpers: ha az empty_helper_* empty-k nem a bútor objektum gyerekei, hanem külön
 * gyökér objektumok a fájlban, akkor a bútorral egy csoportba kerülnek. */
function loadTemplate(url, nodeNames, collectHelpers, onDone, onFail) {
  const app = state.app;
  const names = Array.isArray(nodeNames) ? nodeNames : [nodeNames];

  const finish = (roots, removeRest) => {
    let node = null;
    for (const name of names) {
      for (const r of roots) {
        node = r.getObjectByName(name);
        if (node) {
          break;
        }
      }
      if (node) {
        if (name !== names[0]) {
          log('A(z) ' + names[0] + ' nem található itt: ' + url + ', helyette ezt használom: ' + name);
        }
        break;
      }
    }
    if (!node) {
      log('Nem található a(z) ' + names.join(' / ') + ' objektum ebben: ' + url);
      onFail();
      return;
    }

    let root = node;
    if (collectHelpers) {
      const outside = [];
      roots.forEach(r => r.traverse(o => {
        if (!o.isMesh && o !== node && isHelperName(o.name) && !isInside(node, o)) {
          outside.push(o);
        }
      }));
      if (outside.length) {
        log('Az empty_helper_* empty-k a bútoron kívül voltak, csoportba tettem őket: ' +
            outside.map(o => o.name).join(', '));
        root = new v3d.Group();
        root.name = node.name;
        root.add(node);
        outside.forEach(o => root.add(o));
      }
    }

    // A sablon nem marad a jelenetben, csak a belőle készült példányok.
    if (root.parent) {
      root.parent.remove(root);
    }
    // A fájl többi objektuma (pl. egy véletlenül exportált másik bútor) sem maradhat a jelenetben.
    if (removeRest) {
      const removed = [];
      roots.forEach(r => {
        if (r !== root && r !== node && r.parent) {
          removed.push(r.name || '(névtelen)');
          r.parent.remove(r);
        }
      });
      if (removed.length) {
        log('A(z) ' + url + ' további objektumait eltávolítottam a jelenetből: ' + removed.join(', '));
      }
    }
    root.position.set(0, 0, 0);
    onDone(root);
  };

  if (typeof app.appendScene === 'function') {
    log('Betöltés: app.appendScene ' + url);
    const before = new Set(app.scene.children);
    app.appendScene(url, () => {
      const added = app.scene.children.filter(c => !before.has(c));
      if (added.length) {
        finish(added, true);
      } else {
        finish([app.scene], false);
      }
    }, null, onFail);
  } else {
    log('Betöltés: v3d.GLTFLoader (tartalék) ' + url);
    new v3d.GLTFLoader().load(url, gltf => finish(gltf.scene.children.slice(), true), undefined, onFail);
  }
}

/* Egy tartozék (polc, ajtó, fiók) blendshape-jeit a tengelyük szerint párosítja: megméri,
 * melyik blendshape melyik tengelyen nyújtja az elemet. Így a nevek sorrendje nem számít
 * (a shelf.gltf-ben pl. a „size_y” nevű blendshape valójában az X tengelyt mozgatja).
 * Visszaadja: { ok, warning, size0, box0, axes: { x|y|z: { index, span } } }. */
function calibratePart(part, label) {
  part.traverse(o => {
    o.userData.isPart = true;
    if (o.isMesh) {
      o.frustumCulled = false;
    }
  });

  const meshes = [];
  part.traverse(o => {
    if (o.isMesh && o.morphTargetInfluences && o.morphTargetInfluences.length) {
      meshes.push(o);
    }
  });
  const count = meshes.length ? meshes[0].morphTargetInfluences.length : 0;
  const setAll = (i, w) => meshes.forEach(m => { m.morphTargetInfluences[i] = w; });
  for (let i = 0; i < count; i++) {
    setAll(i, 0);
  }

  const box0 = morphedBox(part);
  if (box0.isEmpty()) {
    return { ok: false, warning: 'A(z) ' + label + ' üres, nincs benne mesh.' };
  }
  const size0 = box0.getSize(new v3d.Vector3());
  const axes = {};
  const dict = meshes.length ? meshes[0].morphTargetDictionary : null;
  const expected = { x: 'size_x', z: 'size_y', y: 'size_z' };

  for (let i = 0; i < count; i++) {
    setAll(i, 1);
    const size1 = morphedBox(part).getSize(new v3d.Vector3());
    setAll(i, 0);

    let best = null;
    let bestAbs = 1e-6;
    for (const a of ['x', 'y', 'z']) {
      const d = Math.abs(size1[a] - size0[a]);
      if (d > bestAbs) {
        bestAbs = d;
        best = a;
      }
    }
    if (!best) {
      continue;
    }
    const name = dict ? Object.keys(dict).find(k => dict[k] === i) : null;
    log(label + ' blendshape ' + i + (name ? ' (' + name + ')' : '') + ': ' + best.toUpperCase() +
        ' tengely, 0 -> 1 változás ' + mm(size1[best] - size0[best]) + ' mm');
    if (name && name !== expected[best]) {
      log('Figyelem: a(z) ' + label + ' „' + name + '” blendshape-je az ' + best.toUpperCase() +
          ' tengelyt mozgatja. A kód a tengely alapján párosítja, ezért ez nem gond.');
    }
    if (!axes[best]) {
      axes[best] = { index: i, span: size1[best] - size0[best] };
    }
  }
  log(label + ' mérete: ' + mm(size0.x) + ' × ' + mm(size0.y) + ' × ' + mm(size0.z) + ' mm (X × Y × Z)');
  return { ok: true, warning: '', size0, box0, axes };
}

function calibrateShelf(shelf) {
  const res = calibratePart(shelf, 'Polc');
  if (!res.ok) {
    return res;
  }
  state.shelf = {
    thickness: res.size0.y,
    centerY: (res.box0.min.y + res.box0.max.y) / 2,
    axes: res.axes
  };
  log('Polc vastagsága: ' + mm(res.size0.y) + ' mm');

  if (res.size0.y < 1e-4) {
    return { ok: false, warning: 'A polc vastagsága nulla, ellenőrizd a shelf.gltf-et.' };
  }
  if (!res.axes.x || !res.axes.z) {
    return { ok: true, warning: 'A polc blendshape-jei nem nyújtják az X és Z tengelyt, ezért a polcok nem követik a bútor szélességét és mélységét.' };
  }
  return { ok: true, warning: '' };
}

/* Ajtó vagy fiók sablon betöltése és mérése. needAxes: mely tengelyeken kell blendshape-nek lennie. */
function loadPartTemplate(url, nodeNames, label, needAxes, done) {
  loadTemplate(url, nodeNames, false, node => {
    const cal = calibratePart(node, label);
    if (!cal.ok) {
      done(null, cal.warning);
      return;
    }
    const missing = needAxes.filter(a => !cal.axes[a]);
    if (missing.length) {
      done({ template: node, cal }, 'A(z) ' + label + ' blendshape-jei nem nyújtják a(z) ' +
           missing.map(a => a.toUpperCase()).join(', ') + ' tengelyt, ezért nem követi teljesen a bútor méretét.');
      return;
    }
    done({ template: node, cal }, '');
  }, () => done(null, 'Nem sikerült betölteni: ' + url + ' (' + label + ').'));
}

function loadTemplates() {
  const failFurniture = () => setStatus('Nem sikerült betölteni a bútort: ' + CONFIG.furnitureUrl, true);
  const failMarker = () => setStatus('Nem sikerült betölteni a jelölőt: ' + CONFIG.markerUrl, true);
  const warnings = [];

  const loadMarker = () => {
    loadTemplate(CONFIG.markerUrl, CONFIG.markerNodeName, false, marker => {
      state.markerTemplate = marker;
      state.ready = true;
      const note = warnings.join(' ');
      setStatus(note || 'Kész. Kattints a „Bútor hozzáadása” gombra.', !!note);
      updateUI();
    }, failMarker);
  };

  const loadPartsChain = () => {
    const steps = [
      ['doorLeft', CONFIG.doorLeftUrl, CONFIG.doorLeftNodeNames, 'Bal ajtószárny', ['x', 'y']],
      ['doorRight', CONFIG.doorRightUrl, CONFIG.doorRightNodeNames, 'Jobb ajtószárny', ['x', 'y']],
      ['drawer', CONFIG.drawerUrl, CONFIG.drawerNodeNames, 'Fiók', ['x', 'y', 'z']]
    ];
    const next = i => {
      if (i >= steps.length) {
        loadMarker();
        return;
      }
      const [key, url, names, label, need] = steps[i];
      loadPartTemplate(url, names, label, need, (part, warning) => {
        state.parts[key] = part;
        if (warning) {
          warnings.push(warning);
        }
        next(i + 1);
      });
    };
    next(0);
  };

  loadTemplate(CONFIG.furnitureUrl, CONFIG.furnitureNodeName, true, furniture => {
    state.furnitureTemplate = furniture;

    if (!calibrate(furniture)) {
      setStatus('A bútor blendshape-ei (size_x, size_y, size_z) nem változtatják a méretet. Nézd meg a konzolt (F12).', true);
      return;
    }

    loadTemplate(CONFIG.shelfUrl, CONFIG.shelfNodeNames, false, shelf => {
      const res = calibrateShelf(shelf);
      if (res.ok) {
        state.shelfTemplate = shelf;
      } else {
        state.shelf = null;
      }
      if (res.warning) {
        warnings.push(res.warning);
      }
      loadPartsChain();
    }, () => {
      log('A polc nem töltődött be: ' + CONFIG.shelfUrl);
      warnings.push('Nem sikerült betölteni a polcot (' + CONFIG.shelfUrl + '), ezért a polcok nem használhatók.');
      loadPartsChain();
    });
  }, failFurniture);
}

/* ---------------------------------------------------------------------------
 * Bútorok hozzáadása és törlése
 * ------------------------------------------------------------------------ */

function findFreeSpot(obj) {
  const fp = footprint(obj);
  const others = otherBoxes(obj);
  const g = CONFIG.spawnGrid;

  const x0 = state.roomBox.min.x - fp.minX;
  const x1 = state.roomBox.max.x - fp.maxX;
  const z0 = state.roomBox.min.z - fp.minZ;
  const z1 = state.roomBox.max.z - fp.maxZ;
  if (x1 < x0 || z1 < z0) {
    return null;
  }

  // A sarokból indulunk (a két fal mellől), sorról sorra.
  for (let iz = 0; z0 + iz * g <= z1 + 1e-9; iz++) {
    for (let ix = 0; x0 + ix * g <= x1 + 1e-9; ix++) {
      const x = x0 + ix * g;
      const z = z0 + iz * g;
      if (!collides(fp, x, z, others)) {
        return { x, z };
      }
    }
  }
  return null;
}

function initInstance(obj) {
  obj.userData.weights = { size_x: 0, size_y: 0, size_z: 0 };
  obj.userData.size = Object.assign({}, state.defaultSize); // méter
  obj.userData.shelfWanted = 0;  // a felhasználó által kért polcszám
  obj.userData.shelfCount = 0;   // a ténylegesen megjelenő polcok száma
  obj.userData.cover = CONFIG.defaultCover;       // 'shelf' | 'door' | 'drawer'
  obj.userData.doorMode = CONFIG.defaultDoorMode; // 'double' | 'left' | 'right'
  obj.userData.drawerWanted = CONFIG.defaultDrawerCount; // a kért fiókszám
  obj.userData.drawerCount = 0;                   // a ténylegesen megjelenő fiókok száma
  // A blendshape kinyújthatja a bútort az eredeti befoglaló gömbön túlra.
  obj.traverse(o => {
    if (o.isMesh) {
      o.frustumCulled = false;
    }
  });
}

/* Megkeresi a bútor empty_helper_* empty objektumait, és eltárolja, hol vannak a bútor
 * befoglalójához képest (0–1 arány tengelyenként). Átméretezéskor ez alapján igazítjuk
 * őket az új mérethez, így követik a bútort. */
function initHandles(obj) {
  obj.updateMatrixWorld(true);
  const box = worldBox(obj);
  const size = box.getSize(new v3d.Vector3());
  const list = [];

  obj.traverse(o => {
    if (o === obj || o.isMesh) {
      return;
    }
    const m = CONFIG.helperNamePattern.exec(o.name);
    if (!m) {
      return;
    }
    const p = o.getWorldPosition(new v3d.Vector3());
    list.push({
      empty: o,
      axisKey: AXIS_BY_LETTER[m[1].toLowerCase()],
      frac: new v3d.Vector3(
        size.x > 1e-9 ? (p.x - box.min.x) / size.x : 0.5,
        size.y > 1e-9 ? (p.y - box.min.y) / size.y : 0.5,
        size.z > 1e-9 ? (p.z - box.min.z) / size.z : 0.5
      ),
      holder: null
    });
  });

  handleInfo.set(obj, list);
}

function updateHandleEmpties(obj) {
  const list = handleInfo.get(obj);
  if (!list || !list.length) {
    return;
  }
  obj.updateMatrixWorld(true);
  const box = worldBox(obj);
  const size = box.getSize(new v3d.Vector3());
  const p = new v3d.Vector3();

  for (const h of list) {
    p.set(
      box.min.x + h.frac.x * size.x,
      box.min.y + h.frac.y * size.y,
      box.min.z + h.frac.z * size.z
    );
    placeEmptyAtWorld(h.empty, p);
  }
  obj.updateMatrixWorld(true);
}

/* Az empty-t a megadott világ koordinátára teszi (a szülője transzformációját figyelembe véve). */
function placeEmptyAtWorld(empty, worldPos) {
  if (empty.parent) {
    empty.parent.updateWorldMatrix(true, false);
    empty.position.copy(empty.parent.worldToLocal(worldPos.clone()));
  } else {
    empty.position.copy(worldPos);
  }
}

function listEmpties(obj) {
  const names = [];
  obj.traverse(o => {
    if (o !== obj && !o.isMesh) {
      names.push(o.name || '(névtelen)');
    }
  });
  return names;
}

/* ---------------------------------------------------------------------------
 * Polcok
 * ------------------------------------------------------------------------ */

function findMainMesh(obj) {
  if (obj.isMesh && !obj.userData.isPart) {
    return obj;
  }
  let found = null;
  obj.traverse(o => {
    if (!found && o.isMesh && !o.userData.isPart) {
      found = o;
    }
  });
  return found;
}

/* Az empty magasságát a bútor egyik csúcspontjához köti (az empty magasságához legközelebbi
 * csúcs). A blendshape ezt a csúcsot mozgatja, így az empty mindig a valódi belső lapon marad,
 * akkor is, ha a lap vastagsága a méretezéskor nem arányosan változik. */
function bindEmptyToVertexY(mesh, empty) {
  mesh.updateMatrixWorld(true);
  const local = mesh.worldToLocal(empty.getWorldPosition(new v3d.Vector3()));
  const pos = mesh.geometry.attributes.position;
  let best = -1;
  let bestDy = Infinity;
  let bestD2 = Infinity;

  for (let i = 0; i < pos.count; i++) {
    const dy = Math.abs(pos.getY(i) - local.y);
    const d2 = Math.pow(pos.getX(i) - local.x, 2) + Math.pow(pos.getZ(i) - local.z, 2);
    if (dy < bestDy - 1e-6 || (Math.abs(dy - bestDy) <= 1e-6 && d2 < bestD2)) {
      best = i;
      bestDy = dy;
      bestD2 = d2;
    }
  }
  return best < 0 ? null : { index: best, dy: local.y - pos.getY(best) };
}

/* Egy csúcs helye a blendshape-ek figyelembevételével (a mesh saját koordinátarendszerében). */
function morphedVertexLocal(mesh, index, out) {
  const geo = mesh.geometry;
  const pos = geo.attributes.position;
  const morphs = geo.morphAttributes && geo.morphAttributes.position;
  const infl = mesh.morphTargetInfluences;
  const relative = geo.morphTargetsRelative !== false;

  const bx = pos.getX(index), by = pos.getY(index), bz = pos.getZ(index);
  let x = bx, y = by, z = bz;
  if (morphs && infl) {
    for (let m = 0; m < morphs.length; m++) {
      const w = infl[m];
      if (!w) {
        continue;
      }
      const a = morphs[m];
      if (relative) {
        x += w * a.getX(index);
        y += w * a.getY(index);
        z += w * a.getZ(index);
      } else {
        x += w * (a.getX(index) - bx);
        y += w * (a.getY(index) - by);
        z += w * (a.getZ(index) - bz);
      }
    }
  }
  return out.set(x, y, z);
}

/* Ugyanez világ koordinátában. */
function morphedVertexWorld(mesh, index, out) {
  return morphedVertexLocal(mesh, index, out).applyMatrix4(mesh.matrixWorld);
}

/* Megkeresi a belső tér alsó és felső empty-jét, és eltárolja, hol vannak a bútorhoz képest. */
function initInner(obj) {
  const find = name => {
    let f = null;
    obj.traverse(o => {
      if (!f && o !== obj && o.name === name) {
        f = o;
      }
    });
    return f;
  };
  const bottom = find(CONFIG.innerBottomName);
  const top = find(CONFIG.innerTopName);
  if (!bottom || !top) {
    innerInfo.delete(obj);
    log('Hiányzik a(z) ' + CONFIG.innerBottomName + ' vagy a(z) ' + CONFIG.innerTopName + ', a polcok nem használhatók.');
    return;
  }

  const mesh = findMainMesh(obj);
  obj.updateMatrixWorld(true);
  const box = worldBox(obj);
  const size = box.getSize(new v3d.Vector3());

  const make = empty => {
    const p = empty.getWorldPosition(new v3d.Vector3());
    return {
      empty,
      frac: new v3d.Vector3(
        size.x > 1e-9 ? (p.x - box.min.x) / size.x : 0.5,
        size.y > 1e-9 ? (p.y - box.min.y) / size.y : 0.5,
        size.z > 1e-9 ? (p.z - box.min.z) / size.z : 0.5
      ),
      bind: mesh ? bindEmptyToVertexY(mesh, empty) : null
    };
  };
  innerInfo.set(obj, { bottom: make(bottom), top: make(top) });
}

/* A két belső empty átméretezés közben követi a bútort: vízszintesen a bútor közepén marad,
 * függőlegesen a hozzákötött belső lappal mozog. */
function updateInnerEmpties(obj) {
  const inner = innerInfo.get(obj);
  if (!inner) {
    return;
  }
  obj.updateMatrixWorld(true);
  const box = worldBox(obj);
  const size = box.getSize(new v3d.Vector3());
  const mesh = findMainMesh(obj);
  const p = new v3d.Vector3();
  const q = new v3d.Vector3();

  for (const h of [inner.bottom, inner.top]) {
    p.set(
      box.min.x + h.frac.x * size.x,
      box.min.y + h.frac.y * size.y,
      box.min.z + h.frac.z * size.z
    );
    if (h.bind && mesh) {
      morphedVertexWorld(mesh, h.bind.index, q);
      p.y = q.y + h.bind.dy;
    }
    placeEmptyAtWorld(h.empty, p);
  }
  obj.updateMatrixWorld(true);
}

/* A belső tér alja és teteje a bútor saját koordinátarendszerében (méter). */
function innerRange(obj) {
  const inner = innerInfo.get(obj);
  if (!inner) {
    return null;
  }
  obj.updateMatrixWorld(true);
  const v = new v3d.Vector3();
  const yOf = e => obj.worldToLocal(e.getWorldPosition(v)).y;
  return { bottom: yOf(inner.bottom.empty), top: yOf(inner.top.empty) };
}

/* Legfeljebb hány polc fér el úgy, hogy a szabad távolságok legalább minShelfGap nagyságúak. */
function shelfLimit(obj) {
  const r = innerRange(obj);
  if (!r || !state.shelf) {
    return 0;
  }
  const g = CONFIG.minShelfGap;
  const n = Math.floor((r.top - r.bottom - g) / (g + state.shelf.thickness) + 1e-9);
  return Math.max(0, Math.min(CONFIG.maxShelves, n));
}

/* A polc blendshape-jei követik a bútor méretét. */
function applyShelfMorphs(shelf, obj) {
  const axes = state.shelf.axes;
  const size = obj.userData.size;
  shelf.traverse(m => {
    if (!m.isMesh || !m.morphTargetInfluences) {
      return;
    }
    for (const key of Object.keys(AXES)) {
      const a = axes[AXES[key].world];
      if (a && a.index < m.morphTargetInfluences.length) {
        m.morphTargetInfluences[a.index] = (size[key] - state.defaultSize[key]) / a.span;
      }
    }
  });
}

/* Elrendezi a polcokat a belső tér alja és teteje között úgy, hogy a polcok közti szabad
 * távolságok (és az első és az utolsó polc távolsága a lapoktól) egyenlők legyenek.
 * A kért polcszámot (shelfWanted) megjegyzi: ha a bútor alacsonyabb lesz és kevesebb polc fér el,
 * a felesleges polcok eltűnnek, és a bútor újra magasabbra húzásakor visszajönnek. */
function layoutShelves(obj) {
  const r = innerRange(obj);
  if (!r || !state.shelfTemplate || !state.shelf) {
    return { reduced: false, limit: 0 };
  }

  const limit = shelfLimit(obj);
  const active = obj.userData.cover !== 'drawer'; // fiókos takarásnál nincsenek polcok
  const wanted = obj.userData.shelfWanted || 0;
  const n = active ? Math.min(wanted, limit) : 0;
  obj.userData.shelfCount = n;

  const shelves = partsOf(obj, 'shelf');
  while (shelves.length > n) {
    obj.remove(shelves.pop());
  }
  while (shelves.length < n) {
    const s = state.shelfTemplate.clone(true);
    s.name = 'shelf_' + (shelves.length + 1);
    s.userData.partType = 'shelf';
    s.position.set(0, 0, 0);
    obj.add(s);
    shelves.push(s);
  }

  const t = state.shelf.thickness;
  const gap = (r.top - r.bottom - n * t) / (n + 1);
  shelves.forEach((s, i) => {
    s.position.set(0, r.bottom + (i + 1) * gap + (i + 0.5) * t - state.shelf.centerY, 0);
    applyShelfMorphs(s, obj);
  });
  obj.updateMatrixWorld(true);
  return { reduced: active && n < wanted, limit };
}

/* A „Polcok” mezőből vagy a +/− gombokról érkező érték. Csak szerkesztő módban működik. */
function setShelfCount(value) {
  const obj = state.selected;
  if (!obj || !state.editMode || !state.shelfTemplate || !innerInfo.get(obj) || obj.userData.cover === 'drawer') {
    return;
  }
  const limit = shelfLimit(obj);
  const text = String(value).trim();
  let target = text === '' ? NaN : Math.round(Number(text));
  if (!Number.isFinite(target)) {
    target = obj.userData.shelfCount || 0;
  }
  const wanted = Math.min(Math.max(target, 0), limit);
  obj.userData.shelfWanted = wanted;
  layoutShelves(obj);

  setStatus(wanted < target
    ? 'Ennyi polc nem fér el, legfeljebb ' + limit + ' polc rakható be (legalább ' +
      mm(CONFIG.minShelfGap) + ' mm szabad hellyel).'
    : '');
  updateUI();
}

/* ---------------------------------------------------------------------------
 * Takarás: ajtók és fiókok
 * ------------------------------------------------------------------------ */

function partsOf(obj, type) {
  return obj.children.filter(c => c.userData.isPart && c.userData.partType === type);
}

/* A bútor befoglalója a bútor saját koordinátarendszerében (méter). */
function localBox(obj) {
  const b = worldBox(obj);
  return { min: obj.worldToLocal(b.min.clone()), max: obj.worldToLocal(b.max.clone()) };
}

/* A tartozék blendshape-jeit úgy állítja be, hogy a mérete (méter, világ tengelyek szerint)
 * a megadott legyen. A nem megadott tengelyek az alapméreten maradnak. */
function partSet(root, cal, targets) {
  const w = [];
  for (const axis of Object.keys(cal.axes)) {
    const a = cal.axes[axis];
    w[a.index] = targets[axis] === undefined ? 0 : (targets[axis] - cal.size0[axis]) / a.span;
  }
  root.traverse(m => {
    if (m.isMesh && m.morphTargetInfluences) {
      for (let i = 0; i < m.morphTargetInfluences.length; i++) {
        m.morphTargetInfluences[i] = w[i] || 0;
      }
    }
  });
}

/* A sablon befoglalója a megadott méretnél (a sablon saját terében). */
function partBox(template, cal, targets) {
  partSet(template, cal, targets);
  return morphedBox(template);
}

/* A zsanér empty-k követik a bútort: vízszintesen a bútor oldalán / elején maradnak,
 * függőlegesen a hozzákötött csúcsponttal mozognak (mint a belső empty-k). */
function initHinges(obj) {
  const find = name => {
    let f = null;
    obj.traverse(o => {
      if (!f && o !== obj && o.name === name) {
        f = o;
      }
    });
    return f;
  };
  const left = find(CONFIG.hingeLeftName);
  const right = find(CONFIG.hingeRightName);
  if (!left && !right) {
    hingeInfo.delete(obj);
    log('Nincs ' + CONFIG.hingeLeftName + ' / ' + CONFIG.hingeRightName + ' a bútorban, az ajtók nem használhatók.');
    return;
  }

  const mesh = findMainMesh(obj);
  obj.updateMatrixWorld(true);
  const box = worldBox(obj);
  const size = box.getSize(new v3d.Vector3());
  const make = empty => {
    if (!empty) {
      return null;
    }
    const p = empty.getWorldPosition(new v3d.Vector3());
    return {
      empty,
      frac: new v3d.Vector3(
        size.x > 1e-9 ? (p.x - box.min.x) / size.x : 0.5,
        size.y > 1e-9 ? (p.y - box.min.y) / size.y : 0.5,
        size.z > 1e-9 ? (p.z - box.min.z) / size.z : 0.5
      ),
      bind: mesh ? bindEmptyToVertexY(mesh, empty) : null
    };
  };
  hingeInfo.set(obj, { left: make(left), right: make(right) });
}

function updateHinges(obj) {
  const info = hingeInfo.get(obj);
  if (!info) {
    return;
  }
  obj.updateMatrixWorld(true);
  const box = worldBox(obj);
  const size = box.getSize(new v3d.Vector3());
  const mesh = findMainMesh(obj);
  const p = new v3d.Vector3();
  const q = new v3d.Vector3();

  for (const h of [info.left, info.right]) {
    if (!h) {
      continue;
    }
    p.set(
      box.min.x + h.frac.x * size.x,
      box.min.y + h.frac.y * size.y,
      box.min.z + h.frac.z * size.z
    );
    if (h.bind && mesh) {
      morphedVertexLocal(mesh, h.bind.index, q).applyMatrix4(mesh.matrixWorld);
      p.y = q.y + h.bind.dy;
    }
    placeEmptyAtWorld(h.empty, p);
  }
  obj.updateMatrixWorld(true);
}

/* --- Ajtók ---------------------------------------------------------------- */

function doorSides(obj) {
  const mode = obj.userData.doorMode;
  return mode === 'left' ? ['left'] : mode === 'right' ? ['right'] : ['left', 'right'];
}

function doorInfo(side) {
  return side === 'left' ? state.parts.doorLeft : state.parts.doorRight;
}

/* Az ajtó szögét állítja (0 = zárva). A bal szárny a bal oldali zsanérnál, a jobb szárny a jobb
 * oldalinál fordul, mindkettő a bútor eleje (+Z) felé nyílik. */
function setDoorAngle(pivot, angle) {
  const a = Math.min(Math.max(angle, 0), CONFIG.doorMaxAngle);
  pivot.userData.angle = a;
  pivot.rotation.y = pivot.userData.side === 'left' ? -a : a;
  pivot.updateMatrixWorld(true);
}

function layoutDoors(obj) {
  const hinges = hingeInfo.get(obj);
  const want = obj.userData.cover === 'door' ? doorSides(obj) : [];
  const usable = side => !!(doorInfo(side) && hinges && hinges[side]);

  partsOf(obj, 'door').forEach(d => {
    if (!want.includes(d.userData.side) || !usable(d.userData.side)) {
      obj.remove(d);
    }
  });
  const doors = partsOf(obj, 'door');
  if (!want.length) {
    return;
  }

  const box = localBox(obj);
  const W = obj.userData.size.width;
  const v = new v3d.Vector3();

  for (const side of want) {
    if (!usable(side)) {
      continue;
    }
    const info = doorInfo(side);
    let pivot = doors.find(d => d.userData.side === side);
    if (!pivot) {
      pivot = new v3d.Group();
      pivot.name = 'door_' + side;
      pivot.userData.isPart = true;
      pivot.userData.partType = 'door';
      pivot.userData.side = side;
      pivot.userData.angle = 0;
      const leaf = info.template.clone(true);
      leaf.name = 'door_leaf_' + side;
      pivot.add(leaf);
      obj.add(pivot);
      doors.push(pivot);
    }
    const leaf = pivot.children[0];
    obj.updateMatrixWorld(true);
    const hingePos = obj.worldToLocal(hinges[side].empty.getWorldPosition(v));
    const targets = {
      x: want.length === 2 ? (W - CONFIG.doorGap) / 2 : W,
      y: Math.max(0.01, box.max.y - hingePos.y)
    };
    const tb = partBox(info.template, info.cal, targets);
    partSet(leaf, info.cal, targets);
    // A zsanér oldali él kerül a forgásponthoz (a bal szárnynál a bal él, a jobbnál a jobb él).
    leaf.position.set(side === 'left' ? -tb.min.x : -tb.max.x, -tb.min.y, -tb.min.z);
    pivot.position.copy(hingePos);
    setDoorAngle(pivot, pivot.userData.angle);
  }
}

/* --- Fiókok --------------------------------------------------------------- */

/* Legfeljebb hány fiók fér el a belső térben (legalább minDrawerHeight magasan). */
function drawerLimit(obj) {
  const r = innerRange(obj);
  if (!r || !state.parts.drawer) {
    return 0;
  }
  const g = CONFIG.drawerGap;
  const n = Math.floor((r.top - r.bottom + g) / (CONFIG.minDrawerHeight + g) + 1e-9);
  return Math.max(0, Math.min(CONFIG.maxDrawers, n));
}

function setDrawerPull(drawer, pull) {
  const p = Math.min(Math.max(pull, 0), drawer.userData.maxPull || 0);
  drawer.userData.pull = p;
  drawer.position.z = drawer.userData.closedZ + p;
  drawer.updateMatrixWorld(true);
}

/* A fiókok a belső tér alja és teteje között függőlegesen kitöltik a helyet (egyenlő magasságúak). */
function layoutDrawers(obj) {
  const info = state.parts.drawer;
  const r = innerRange(obj);
  const active = obj.userData.cover === 'drawer' && !!info && !!r;
  const limit = drawerLimit(obj);
  const wanted = obj.userData.drawerWanted || 0;
  const n = active ? Math.min(wanted, limit) : 0;
  obj.userData.drawerCount = n;

  const drawers = partsOf(obj, 'drawer');
  while (drawers.length > n) {
    obj.remove(drawers.pop());
  }
  while (drawers.length < n) {
    const d = info.template.clone(true);
    d.name = 'drawer_' + (drawers.length + 1);
    d.userData.partType = 'drawer';
    d.userData.pull = 0;
    obj.add(d);
    drawers.push(d);
  }
  if (!n) {
    return { reduced: active && n < wanted, limit };
  }

  obj.updateMatrixWorld(true);
  const box = localBox(obj);
  const g = CONFIG.drawerGap;
  const H = (r.top - r.bottom - (n - 1) * g) / n;
  const size = obj.userData.size;
  const def = state.defaultSize;
  const targets = {
    x: info.cal.size0.x + (size.width - def.width),
    y: H,
    z: info.cal.size0.z + (size.depth - def.depth)
  };
  const tb = partBox(info.template, info.cal, targets);
  const fb = morphedBox(state.furnitureTemplate, { size_x: 0, size_y: 0, size_z: 0 });
  const backClear = info.cal.box0.min.z - fb.min.z; // a fiók háta ennyivel van a bútor hátlapja előtt

  drawers.forEach((d, i) => {
    partSet(d, info.cal, targets);
    d.position.x = (box.min.x + box.max.x) / 2 - (tb.min.x + tb.max.x) / 2;
    d.position.y = r.bottom + i * (H + g) - tb.min.y;
    d.userData.closedZ = box.min.z + backClear - tb.min.z;
    d.userData.maxPull = (tb.max.z - tb.min.z) * CONFIG.drawerMaxPull;
    setDrawerPull(d, d.userData.pull || 0);
  });
  return { reduced: n < wanted, limit };
}

/* Elrendezi a polcokat, ajtókat és fiókokat a kiválasztott takarásnak megfelelően.
 * Visszaadja a felhasználónak szóló figyelmeztetést (vagy üres szöveget). */
function applyCover(obj) {
  const sh = layoutShelves(obj);
  layoutDoors(obj);
  const dr = layoutDrawers(obj);
  obj.updateMatrixWorld(true);
  if (sh.reduced) {
    return 'A bútor belső magassága miatt csak ' + obj.userData.shelfCount + ' polc fér el (kért: ' + obj.userData.shelfWanted + ').';
  }
  if (dr.reduced) {
    return 'A bútor belső magassága miatt csak ' + obj.userData.drawerCount + ' fiók fér el (kért: ' + obj.userData.drawerWanted + ').';
  }
  return '';
}

function coverAvailable(obj, cover) {
  if (cover === 'shelf') {
    return true;
  }
  if (cover === 'door') {
    const h = hingeInfo.get(obj);
    return !!h && ((!!h.left && !!state.parts.doorLeft) || (!!h.right && !!state.parts.doorRight));
  }
  if (cover === 'drawer') {
    return !!state.parts.drawer && !!innerInfo.get(obj);
  }
  return false;
}

/* A „Takarás” menü. Csak szerkesztő módban működik. */
function setCover(value) {
  const obj = state.selected;
  if (!obj || !state.editMode) {
    return;
  }
  if (!['shelf', 'door', 'drawer'].includes(value)) {
    return;
  }
  if (!coverAvailable(obj, value)) {
    setStatus(value === 'door'
      ? 'Az ajtóhoz kell a ' + CONFIG.hingeLeftName + ' / ' + CONFIG.hingeRightName + ' a furniture.gltf-ben és a door_left / door_right.gltf.'
      : 'A fiókhoz kell a drawer.gltf és a belső tér empty-jei (' + CONFIG.innerBottomName + ', ' + CONFIG.innerTopName + ').', true);
    updateUI();
    return;
  }
  obj.userData.cover = value;
  state.notice = applyCover(obj);
  setStatus(state.notice);
  updateOutline();
  updateUI();
}

function setDoorMode(value) {
  const obj = state.selected;
  if (!obj || !state.editMode || !['double', 'left', 'right'].includes(value)) {
    return;
  }
  const sides = value === 'left' ? ['left'] : value === 'right' ? ['right'] : ['left', 'right'];
  const h = hingeInfo.get(obj);
  if (!h || !sides.every(sd => h[sd] && doorInfo(sd))) {
    setStatus('Ehhez az ajtótípushoz hiányzik a zsanér empty vagy az ajtó modell.', true);
    updateUI();
    return;
  }
  obj.userData.doorMode = value;
  state.notice = applyCover(obj);
  setStatus(state.notice);
  updateUI();
}

/* A „Fiókok” mező: legfeljebb annyi fiók, amennyi legalább minDrawerHeight magassággal elfér. */
function setDrawerCount(value) {
  const obj = state.selected;
  if (!obj || !state.editMode || obj.userData.cover !== 'drawer' || !state.parts.drawer || !innerInfo.get(obj)) {
    return;
  }
  const limit = drawerLimit(obj);
  const text = String(value).trim();
  let target = text === '' ? NaN : Math.round(Number(text));
  if (!Number.isFinite(target)) {
    target = obj.userData.drawerCount || 0;
  }
  const wanted = Math.min(Math.max(target, 0), limit);
  obj.userData.drawerWanted = wanted;
  applyCover(obj);
  setStatus(wanted < target
    ? 'Ennyi fiók nem fér el, legfeljebb ' + limit + ' fiók rakható be (legalább ' +
      mm(CONFIG.minDrawerHeight) + ' mm magas fiókokkal).'
    : '');
  updateUI();
}

/* --- Nyitás: ajtó és fiók húzása ---------------------------------------- */

/* Egy mesh befoglalója a saját koordinátarendszerében, a blendshape-ekkel (a v3d sugárvizsgálata
 * a blendshape-eket nem biztosan veszi figyelembe, ezért a sugarat a mesh terébe visszük). */
function meshLocalBox(mesh) {
  const box = new v3d.Box3();
  const v = new v3d.Vector3();
  const pos = mesh.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    box.expandByPoint(morphedVertexLocal(mesh, i, v));
  }
  return box;
}

/* Megkeresi a sugár által legelőször eltalált ajtót vagy fiókot (minden bútoron). */
function pickPart(ev) {
  const ray = rayFromEvent(ev);
  const world = new v3d.Ray(ray.origin.clone(), ray.direction.clone());
  const inv = new v3d.Matrix4();
  const local = new v3d.Ray();
  const hit = new v3d.Vector3();
  let best = null;

  for (const obj of state.furnitureGroup.children) {
    obj.updateMatrixWorld(true);
    for (const part of obj.children) {
      const type = part.userData.partType;
      if (!part.userData.isPart || (type !== 'door' && type !== 'drawer')) {
        continue;
      }
      part.traverse(mesh => {
        if (!mesh.isMesh || !mesh.geometry || !mesh.geometry.attributes.position) {
          return;
        }
        const box = meshLocalBox(mesh);
        if (box.isEmpty()) {
          return;
        }
        inv.copy(mesh.matrixWorld);
        if (typeof inv.invert === 'function') {
          inv.invert();
        } else {
          inv.getInverse(mesh.matrixWorld);
        }
        local.copy(world).applyMatrix4(inv);
        if (local.intersectBox(box, hit)) {
          const point = hit.clone().applyMatrix4(mesh.matrixWorld);
          const dist = point.distanceTo(world.origin);
          if (!best || dist < best.dist) {
            best = { obj, part, point, dist };
          }
        }
      });
    }
  }
  return best;
}

function wrapAngle(a) {
  while (a > Math.PI) {
    a -= 2 * Math.PI;
  }
  while (a < -Math.PI) {
    a += 2 * Math.PI;
  }
  return a;
}

/* Az egér sugarának a „zsanér körüli” szöge: a vízszintes síkra (planeY magasság) vetítve,
 * a zárt ajtó irányától (a bútor eleje felé pozitív). */
function doorPointerAngle(obj, pivot, planeY, ev) {
  const ray = rayFromEvent(ev);
  if (Math.abs(ray.direction.y) < 0.03) {
    return null; // a sugár (majdnem) párhuzamos a vízszintes síkkal
  }
  const t = (planeY - ray.origin.y) / ray.direction.y;
  if (t < 0) {
    return null;
  }
  const p = ray.origin.clone().addScaledVector(ray.direction, t);
  obj.updateMatrixWorld(true);
  const local = obj.worldToLocal(p);
  const vx = local.x - pivot.position.x;
  const vz = local.z - pivot.position.z;
  if (Math.hypot(vx, vz) < 0.01) {
    return null;
  }
  const s = pivot.userData.side === 'left' ? 1 : -1;
  return Math.atan2(vz, vx * s);
}

function startPartDrag(hit, ev) {
  const { obj, part, point } = hit;
  const base = { obj, part, pointerId: ev.pointerId };

  if (part.userData.partType === 'door') {
    const a0 = doorPointerAngle(obj, part, point.y, ev);
    if (a0 === null) {
      return false;
    }
    state.partDrag = Object.assign(base, {
      type: 'door', planeY: point.y, lastA: a0, angle0: part.userData.angle || 0, cont: 0
    });
  } else {
    obj.updateMatrixWorld(true);
    const D = new v3d.Vector3(0, 0, 1).transformDirection(obj.matrixWorld);
    const r = rayFromEvent(ev).direction;
    const n = r.clone().addScaledVector(D, -r.dot(D));
    if (n.length() < 0.05) {
      return false; // a kamera a fiók kihúzási irányában néz, onnan nem húzható
    }
    n.normalize();
    state.partDrag = Object.assign(base, { type: 'drawer', G: point.clone(), D, n, pull0: part.userData.pull || 0 });
  }
  select(obj);
  state.app.renderer.domElement.style.cursor = 'grabbing';
  return true;
}

function movePartDrag(ev) {
  const d = state.partDrag;
  if (!d) {
    return;
  }
  if (d.type === 'door') {
    const a = doorPointerAngle(d.obj, d.part, d.planeY, ev);
    if (a === null) {
      return;
    }
    // A szöget lépésenként összegezzük, így a mutató átmehet a ±180°-os átfordulási ponton, és az
    // ajtó 180°-on marad, nem pattan vissza. A túlhúzás (a határon túli mozgás) legfeljebb ~57°.
    d.cont += wrapAngle(a - d.lastA);
    d.lastA = a;
    d.cont = Math.min(Math.max(d.cont, -d.angle0 - 1), CONFIG.doorMaxAngle - d.angle0 + 1);
    setDoorAngle(d.part, d.angle0 + d.cont);
    const deg = Math.round(((d.part.userData.angle || 0) * 180) / Math.PI);
    setStatus(deg >= 180 ? 'Az ajtó teljesen nyitva (180°).' : '');
  } else {
    const ray = rayFromEvent(ev);
    const denom = ray.direction.dot(d.n);
    if (Math.abs(denom) < 1e-3) {
      return;
    }
    const t = d.G.clone().sub(ray.origin).dot(d.n) / denom;
    if (t < 0) {
      return;
    }
    const p = ray.origin.clone().addScaledVector(ray.direction, t);
    const s = p.sub(d.G).dot(d.D);
    setDrawerPull(d.part, d.pull0 + s);
    setStatus(d.part.userData.pull >= d.part.userData.maxPull - 1e-6 ? 'A fiók nem húzható ki tovább.' : '');
  }
}

function endPartDrag() {
  state.partDrag = null;
  if (state.app) {
    state.app.renderer.domElement.style.cursor = '';
  }
}

function addFurniture() {
  if (!state.ready || state.editMode) {
    return;
  }

  const obj = state.furnitureTemplate.clone(true);
  state.counter += 1;
  obj.name = 'Bútor ' + state.counter;
  obj.position.set(0, 0, 0);
  state.furnitureGroup.add(obj);
  initInstance(obj);

  const spot = findFreeSpot(obj);
  if (!spot) {
    state.furnitureGroup.remove(obj);
    state.counter -= 1;
    setStatus('Nincs szabad hely a szobában.', true);
    return;
  }

  obj.position.set(spot.x, 0, spot.z);
  obj.updateMatrixWorld(true);
  initHandles(obj);
  initInner(obj);
  initHinges(obj);
  obj.userData.shelfWanted = Math.min(CONFIG.defaultShelfCount, shelfLimit(obj));
  applyCover(obj);
  select(obj);
  setStatus(obj.name + ' hozzáadva.');
}

function deleteSelected() {
  const obj = state.selected;
  if (!obj || state.editMode) {
    return;
  }
  select(null);
  state.furnitureGroup.remove(obj);
  // A geometria és az anyag a sablonnal közös, ezért nem szabadítjuk fel.
  setStatus(obj.name + ' törölve.');
  updateUI();
}

/* ---------------------------------------------------------------------------
 * Kijelölés és körvonal
 * ------------------------------------------------------------------------ */

function createOutline() {
  const geo = new v3d.BufferGeometry();
  geo.setAttribute('position', new v3d.BufferAttribute(new Float32Array(BOX_EDGES.length * 2 * 3), 3));
  const line = new v3d.LineSegments(geo, new v3d.LineBasicMaterial({ color: CONFIG.outlineColor }));
  line.frustumCulled = false;
  return line;
}

function updateOutline() {
  if (!state.outline || !state.selected) {
    return;
  }
  const b = worldBox(state.selected);
  const c = [
    [b.min.x, b.min.y, b.min.z], [b.max.x, b.min.y, b.min.z],
    [b.max.x, b.min.y, b.max.z], [b.min.x, b.min.y, b.max.z],
    [b.min.x, b.max.y, b.min.z], [b.max.x, b.max.y, b.min.z],
    [b.max.x, b.max.y, b.max.z], [b.min.x, b.max.y, b.max.z]
  ];
  const attr = state.outline.geometry.attributes.position;
  let k = 0;
  for (const [i, j] of BOX_EDGES) {
    attr.array.set(c[i], k); k += 3;
    attr.array.set(c[j], k); k += 3;
  }
  attr.needsUpdate = true;
}

function select(obj) {
  if (state.selected === obj) {
    return;
  }

  if (state.outline) {
    state.app.scene.remove(state.outline);
    state.outline.geometry.dispose();
    state.outline.material.dispose();
    state.outline = null;
  }

  state.selected = obj || null;

  if (state.selected) {
    state.outline = createOutline();
    state.app.scene.add(state.outline);
    updateOutline();
  }
  updateUI();
}

function rayFromEvent(ev) {
  const el = state.app.renderer.domElement;
  const r = el.getBoundingClientRect();
  state.ndc.set(
    ((ev.clientX - r.left) / r.width) * 2 - 1,
    -((ev.clientY - r.top) / r.height) * 2 + 1
  );
  state.raycaster.setFromCamera(state.ndc, state.app.camera);
  return state.raycaster.ray;
}

/* A bútor kiválasztása a befoglaló dobozára lőtt sugárral történik, mert a blendshape-ekkel
 * átméretezett bútoron a mesh saját sugárvizsgálata az eredeti méretet használná. */
function pickFurniture(ev) {
  const ray = rayFromEvent(ev);
  const hit = new v3d.Vector3();
  let best = null;
  let bestDist = Infinity;

  for (const obj of state.furnitureGroup.children) {
    if (ray.intersectBox(worldBox(obj), hit)) {
      const d = hit.distanceTo(ray.origin);
      if (d < bestDist) {
        bestDist = d;
        best = obj;
      }
    }
  }
  return best;
}

function setupPicking() {
  const el = state.app.renderer.domElement;
  let down = null;

  el.addEventListener('pointerdown', ev => {
    down = ev.button === 0 ? { x: ev.clientX, y: ev.clientY } : null;
  });

  el.addEventListener('pointercancel', () => {
    down = null;
  });

  el.addEventListener('pointerup', ev => {
    if (!down) {
      return;
    }
    const moved = Math.hypot(ev.clientX - down.x, ev.clientY - down.y);
    down = null;
    if (moved > CONFIG.clickMaxMovePx) {
      return; // kamera forgatás volt, nem kattintás
    }
    if (state.editMode) {
      return; // szerkesztő módban a kijelölés nem változhat
    }
    select(pickFurniture(ev));
  });
}

/* ---------------------------------------------------------------------------
 * Mozgatás
 * ------------------------------------------------------------------------ */

function moveSelected(dxMeters, dzMeters) {
  const obj = state.selected;
  if (!obj || state.editMode) {
    return;
  }

  const fp = footprint(obj);
  const x = clampX(fp, obj.position.x + dxMeters);
  const z = clampZ(fp, obj.position.z + dzMeters);

  if (Math.abs(x - obj.position.x) < 1e-6 && Math.abs(z - obj.position.z) < 1e-6) {
    setStatus('A bútor a szoba falánál áll, tovább nem mozdítható.');
    return;
  }

  if (collides(fp, x, z, otherBoxes(obj))) {
    setStatus('Ütközne egy másik bútorral, ezért nem mozdult.', true);
    return;
  }

  const clamped = Math.abs(x - (obj.position.x + dxMeters)) > 1e-6 ||
                  Math.abs(z - (obj.position.z + dzMeters)) > 1e-6;

  obj.position.x = x;
  obj.position.z = z;
  obj.updateMatrixWorld(true);
  updateOutline();
  setStatus(clamped ? 'A szoba faláig mozdult.' : '');
  updateUI();
}

function stepMeters() {
  return parseFloat(ui.step.value) / 1000;
}

/* ---------------------------------------------------------------------------
 * Átméretezés (szerkesztő mód)
 * ------------------------------------------------------------------------ */

/* Beállítja a bútor egy méretét (méter). A min/max határ a blendshape 0–1 tartományából jön.
 * Ha az új méret miatt a bútor kilógna a szobából, a kód eltolja; ha ütközne, nem hajtja végre. */
function applySize(obj, axisKey, sizeM) {
  const c = state.calib[axisKey];
  if (!c || !c.valid) {
    return false;
  }
  const morph = AXES[axisKey].morph;
  const size = Math.min(Math.max(sizeM, c.min), c.max);
  const weight = (size - c.s0) / (c.s1 - c.s0);
  const prevWeight = obj.userData.weights[morph];

  setWeights(obj, { [morph]: weight });

  const fp = footprint(obj);
  const x = clampX(fp, obj.position.x);
  const z = clampZ(fp, obj.position.z);
  if (collides(fp, x, z, otherBoxes(obj))) {
    setWeights(obj, { [morph]: prevWeight });
    return false;
  }

  obj.position.x = x;
  obj.position.z = z;
  obj.userData.weights[morph] = weight;
  obj.userData.size[axisKey] = size;

  updateHandleEmpties(obj);
  updateInnerEmpties(obj);
  updateHinges(obj);
  state.notice = applyCover(obj);
  updateOutline();
  updateMarkers();
  updateUI();
  return true;
}

function buildMarkers(obj) {
  clearMarkers();
  for (const h of handleInfo.get(obj) || []) {
    const holder = new v3d.Group();
    holder.add(state.markerTemplate.clone(true));
    holder.userData.handle = h;
    h.holder = holder;
    state.markerGroup.add(holder);
  }
  updateMarkers();
}

function clearMarkers() {
  for (const child of state.markerGroup.children.slice()) {
    state.markerGroup.remove(child);
  }
}

/* A jelölő a bútor felületéről kifelé mutat (a size_helper.gltf +Y irányba áll). */
function updateMarkers() {
  const obj = state.selected;
  if (!state.editMode || !obj) {
    return;
  }
  obj.updateMatrixWorld(true);
  const up = new v3d.Vector3(0, 1, 0);
  const dir = new v3d.Vector3();

  for (const h of handleInfo.get(obj) || []) {
    if (!h.holder) {
      continue;
    }
    const world = AXES[h.axisKey].world;
    dir.set(0, 0, 0);
    dir[world] = h.frac[world] >= 0.5 ? 1 : -1;
    h.empty.getWorldPosition(h.holder.position);
    h.holder.quaternion.setFromUnitVectors(up, dir);
    h.holder.updateMatrixWorld(true);
  }
}

function enterEdit() {
  const obj = state.selected;
  if (!obj || !state.ready || state.editMode) {
    return;
  }

  const list = handleInfo.get(obj) || [];
  if (!list.length) {
    const found = listEmpties(obj);
    setStatus(
      'Nem találtam empty_helper_x_plus / _x_minus / _y / _z nevű empty objektumot a bútorban. ' +
      'A bútorban lévő empty-k: ' + (found.length ? found.join(', ') : 'nincs') + '.',
      true
    );
    log('Empty-k a bútorban:', found);
    return;
  }

  endPartDrag();
  state.editMode = true;
  buildMarkers(obj);

  const limits = Object.keys(AXES).map(key => {
    const c = state.calib[key];
    return AXES[key].label + ' ' + mm(c.min) + '–' + mm(c.max);
  }).join(', ');
  const shelfNote = !state.shelfTemplate
    ? ' A polcok nem használhatók (a shelf.gltf nem töltődött be).'
    : !innerInfo.get(obj)
      ? ' Figyelem: a bútorban nincs ' + CONFIG.innerBottomName + ' / ' + CONFIG.innerTopName + ', ezért a polcok nem állíthatók.'
      : ' A takarást (polc / ajtó / fiók) a „Takarás” menüben választhatod.';
  setStatus('Szerkesztő mód: húzd a jelölőket az átméretezéshez. Határok (mm): ' + limits + '.' + shelfNote);
  updateUI();
}

function exitEdit() {
  if (!state.editMode) {
    return;
  }
  state.drag = null;
  state.editMode = false;
  clearMarkers();
  setStatus('Kilépés a szerkesztő módból.');
  updateUI();
}

function toggleEdit() {
  if (state.editMode) {
    exitEdit();
  } else {
    enterEdit();
  }
}

/* Az egér sugarához legközelebbi pont paramétere egy egyenesen (P0 + t * D). */
function closestParamOnLine(P0, D, ray) {
  const w0 = P0.clone().sub(ray.origin);
  const b = D.dot(ray.direction);
  const d = D.dot(w0);
  const e = ray.direction.dot(w0);
  const denom = 1 - b * b;
  if (denom < 1e-4) {
    return null; // a sugár (majdnem) párhuzamos a tengellyel
  }
  return (b * e - d) / denom;
}

function pickHandle(ev) {
  const ray = rayFromEvent(ev);
  state.raycaster.ray.copy(ray);
  const hits = state.raycaster.intersectObjects(state.markerGroup.children, true);
  for (const hit of hits) {
    for (let o = hit.object; o; o = o.parent) {
      if (o.userData && o.userData.handle) {
        return o.userData.handle;
      }
    }
  }
  return null;
}

function startDrag(handle, ev) {
  const obj = state.selected;
  const ax = AXES[handle.axisKey];
  const c = state.calib[handle.axisKey];
  const D = new v3d.Vector3();
  D[ax.world] = 1;

  const P0 = handle.empty.getWorldPosition(new v3d.Vector3());
  const t0 = closestParamOnLine(P0, D, rayFromEvent(ev));
  // Mennyit mozdul a jelölő helye, ha a méret 1 m-rel nő:
  const f = handle.frac[ax.world];
  const deriv = c.dMin * (1 - f) + c.dMax * f;
  if (t0 === null || Math.abs(deriv) < 1e-6) {
    return false;
  }

  state.drag = {
    handle, P0, D, t0, deriv,
    size0: obj.userData.size[handle.axisKey],
    pointerId: ev.pointerId
  };
  return true;
}

function moveDrag(ev) {
  const d = state.drag;
  const obj = state.selected;
  if (!d || !obj) {
    return;
  }
  const t = closestParamOnLine(d.P0, d.D, rayFromEvent(ev));
  if (t === null) {
    return;
  }

  const newSize = d.size0 + (t - d.t0) / d.deriv;
  const c = state.calib[d.handle.axisKey];
  const label = AXES[d.handle.axisKey].label;

  if (!applySize(obj, d.handle.axisKey, newSize)) {
    setStatus('Nem fér el: ütközne egy másik bútorral.', true);
  } else if (state.notice) {
    setStatus(state.notice);
  } else if (newSize < c.min - 1e-6 || newSize > c.max + 1e-6) {
    setStatus('A ' + label + ' határát elérted (' + mm(c.min) + '–' + mm(c.max) + ' mm).');
  } else {
    setStatus('');
  }
}

/* A jelölők húzását az ablak szintjén, capture fázisban figyeljük, hogy a kamera
 * vezérlés ne kapja meg az eseményt, amikor egy jelölőre kattintasz. */
function setupHandleDragging() {
  const el = state.app.renderer.domElement;
  let swallow = false;

  const swallowEvent = ev => {
    if (swallow) {
      ev.stopImmediatePropagation();
      if (ev.cancelable) {
        ev.preventDefault();
      }
    }
  };

  window.addEventListener('pointerdown', ev => {
    if (state.drag || state.partDrag) {
      return; // egy húzás már folyamatban van (pl. második ujj)
    }
    swallow = false;
    if (ev.target !== el || ev.button !== 0) {
      return;
    }
    if (state.editMode) {
      const handle = pickHandle(ev);
      if (handle && startDrag(handle, ev)) {
        swallow = true;
        swallowEvent(ev);
      }
      return;
    }
    // Szerkesztő módon kívül az ajtók és fiókok húzhatók.
    const hit = pickPart(ev);
    if (hit && startPartDrag(hit, ev)) {
      swallow = true;
      swallowEvent(ev);
    }
  }, true);

  window.addEventListener('mousedown', swallowEvent, true);
  window.addEventListener('touchstart', swallowEvent, { capture: true, passive: false });

  window.addEventListener('pointermove', ev => {
    if (state.drag && ev.pointerId === state.drag.pointerId) {
      moveDrag(ev);
      swallowEvent(ev);
    } else if (state.partDrag && ev.pointerId === state.partDrag.pointerId) {
      movePartDrag(ev);
      swallowEvent(ev);
    } else if (!state.editMode && ev.pointerType === 'mouse' && ev.target === el && !state.partDrag) {
      el.style.cursor = pickPart(ev) ? 'grab' : '';
    }
  }, true);

  const end = ev => {
    if (state.drag && ev.pointerId === state.drag.pointerId) {
      state.drag = null;
      swallowEvent(ev);
      swallow = false;
    } else if (state.partDrag && ev.pointerId === state.partDrag.pointerId) {
      endPartDrag();
      swallowEvent(ev);
      swallow = false;
      updateOutline();
      updateUI();
    }
  };
  window.addEventListener('pointerup', end, true);
  window.addEventListener('pointercancel', end, true);
}

/* ---------------------------------------------------------------------------
 * UI
 * ------------------------------------------------------------------------ */

function updateUI() {
  const sel = state.selected;
  const hasSel = !!sel;
  const editing = state.editMode;

  ui.add.disabled = !state.ready || editing;
  ui.del.disabled = !hasSel || editing;
  [ui.xMinus, ui.xPlus, ui.zMinus, ui.zPlus, ui.step].forEach(b => { b.disabled = !hasSel || editing; });

  ui.edit.disabled = !state.ready || (!hasSel && !editing);
  ui.edit.textContent = editing ? 'Szerkesztés vége' : 'Szerkesztés (átméretezés)';
  ui.edit.classList.toggle('active', editing);

  ui.selName.textContent = hasSel ? sel.name : 'nincs';
  ui.selPos.textContent = hasSel
    ? 'X ' + mm(sel.position.x) + ', Z ' + mm(sel.position.z) + ' mm'
    : '–';
  ui.selSize.textContent = hasSel && sel.userData.size
    ? mm(sel.userData.size.width) + ' × ' + mm(sel.userData.size.height) + ' × ' + mm(sel.userData.size.depth) + ' mm'
    : '–';
  const hasInner = hasSel && !!innerInfo.get(sel);
  const cover = hasSel ? (sel.userData.cover || 'shelf') : 'shelf';
  const canCover = editing && hasSel;
  const canShelves = editing && hasInner && !!state.shelfTemplate && cover !== 'drawer';
  const shelfCount = hasSel ? (sel.userData.shelfCount || 0) : 0;
  const shelfWanted = hasSel ? (sel.userData.shelfWanted || 0) : 0;
  const shelfMax = canShelves ? shelfLimit(sel) : CONFIG.maxShelves;
  ui.shelfCount.disabled = !canShelves;
  ui.shelfMinus.disabled = !canShelves || shelfCount <= 0;
  ui.shelfPlus.disabled = !canShelves || shelfCount >= shelfMax;
  ui.shelfCount.max = String(shelfMax);
  if (document.activeElement !== ui.shelfCount) {
    ui.shelfCount.value = String(shelfCount);
  }
  ui.selShelves.textContent = hasSel
    ? String(shelfCount) + (shelfWanted > shelfCount ? ' (kért: ' + shelfWanted + ')' : '')
    : '–';

  // Takarás
  ui.cover.disabled = !canCover;
  ui.cover.value = cover;
  for (const opt of ui.cover.options) {
    opt.disabled = hasSel ? !coverAvailable(sel, opt.value) : false;
  }
  const doorOk = side => !!(hasSel && hingeInfo.get(sel) && hingeInfo.get(sel)[side] && doorInfo(side));
  const modeOk = { double: doorOk('left') && doorOk('right'), left: doorOk('left'), right: doorOk('right') };
  ui.doorMode.disabled = !(canCover && cover === 'door');
  ui.doorMode.value = hasSel ? (sel.userData.doorMode || 'double') : 'double';
  for (const opt of ui.doorMode.options) {
    opt.disabled = !modeOk[opt.value];
  }
  const canDrawers = canCover && cover === 'drawer' && hasInner && !!state.parts.drawer;
  const drawerCount = hasSel ? (sel.userData.drawerCount || 0) : 0;
  const drawerWanted = hasSel ? (sel.userData.drawerWanted || 0) : 0;
  const drawerMax = canDrawers ? drawerLimit(sel) : CONFIG.maxDrawers;
  ui.drawerCount.disabled = !canDrawers;
  ui.drawerMinus.disabled = !canDrawers || drawerCount <= 0;
  ui.drawerPlus.disabled = !canDrawers || drawerCount >= drawerMax;
  ui.drawerCount.max = String(drawerMax);
  if (document.activeElement !== ui.drawerCount) {
    ui.drawerCount.value = String(drawerCount);
  }
  const coverNames = { shelf: 'Polc (nyitott)', door: 'Ajtó', drawer: 'Fiók' };
  const doorNames = { double: 'két szárny', left: 'bal szárny', right: 'jobb szárny' };
  ui.selCover.textContent = hasSel
    ? coverNames[cover] + (cover === 'door' ? ' (' + doorNames[sel.userData.doorMode || 'double'] + ')' : '')
    : '–';
  ui.selDrawers.textContent = hasSel
    ? String(drawerCount) + (cover === 'drawer' && drawerWanted > drawerCount ? ' (kért: ' + drawerWanted + ')' : '')
    : '–';
  ui.count.textContent = state.furnitureGroup ? String(state.furnitureGroup.children.length) : '0';

  if (state.roomBox) {
    const size = new v3d.Vector3();
    state.roomBox.getSize(size);
    ui.room.textContent = mm(size.x) + ' × ' + mm(size.z) + ' mm, magasság ' + mm(size.y) + ' mm';
  }
}

ui.add.addEventListener('click', addFurniture);
ui.del.addEventListener('click', deleteSelected);
ui.edit.addEventListener('click', toggleEdit);
ui.xMinus.addEventListener('click', () => moveSelected(-stepMeters(), 0));
ui.xPlus.addEventListener('click', () => moveSelected(stepMeters(), 0));
ui.zMinus.addEventListener('click', () => moveSelected(0, -stepMeters()));
ui.zPlus.addEventListener('click', () => moveSelected(0, stepMeters()));

function stepShelves(delta) {
  if (state.selected) {
    setShelfCount((state.selected.userData.shelfCount || 0) + delta);
  }
}
function stepDrawers(delta) {
  if (state.selected) {
    setDrawerCount((state.selected.userData.drawerCount || 0) + delta);
  }
}
ui.drawerMinus.addEventListener('click', () => stepDrawers(-1));
ui.drawerPlus.addEventListener('click', () => stepDrawers(1));
ui.drawerCount.addEventListener('change', () => {
  setDrawerCount(ui.drawerCount.value);
  ui.drawerCount.value = String(state.selected ? (state.selected.userData.drawerCount || 0) : 0);
});
ui.cover.addEventListener('change', () => setCover(ui.cover.value));
ui.doorMode.addEventListener('change', () => setDoorMode(ui.doorMode.value));
ui.shelfMinus.addEventListener('click', () => stepShelves(-1));
ui.shelfPlus.addEventListener('click', () => stepShelves(1));
ui.shelfCount.addEventListener('change', () => {
  setShelfCount(ui.shelfCount.value);
  // a mező a ténylegesen beállított értéket mutassa (pl. ha a beírt szám nem fért el)
  ui.shelfCount.value = String(state.selected ? (state.selected.userData.shelfCount || 0) : 0);
});

/* ---------------------------------------------------------------------------
 * Indítás
 * ------------------------------------------------------------------------ */

createApp();

// Hibakereséshez a böngésző konzolból (F12) elérhető.
window.demo = {
  state, addFurniture, deleteSelected, moveSelected, select, toggleEdit, applySize, setShelfCount,
  setCover, setDoorMode, setDrawerCount, setDoorAngle, setDrawerPull, pickPart
};
