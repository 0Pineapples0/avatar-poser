import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const RANGE = 2;
const SIDED = {
  ArmUp:["Arm down / up",-0.6], ArmFront:["Arm forward / back",0.3], ArmTwist:["Arm twist",0],
  Elbow:["Elbow bent / straight",1], Wrist:["Wrist down / up",0],
  LegFront:["Leg forward / back",0.6], LegSide:["Leg in / out",0], Knee:["Knee bent / straight",1],
  FootPitch:["Toes up / down",-0.5], FootTwist:["Toes in / out",0]
};
const CENTER = {
  SpineFront:["Lean forward / back",0], SpineSide:["Lean left / right",0], SpineTwist:["Twist left / right",0],
  HeadNod:["Head down / up",0], HeadTurn:["Head left / right",0], Height:["Body low / high",1]
};
const defaults = {}, labels = {};
for (const s of ["L","R"]) for (const k in SIDED) {
  defaults[s+k] = SIDED[k][1]; labels[s+k] = SIDED[k][0];
}
for (const k in CENTER) { labels[k] = CENTER[k][0]; defaults[k] = CENTER[k][1]; }
const pose = {...defaults};
const limit = k => k === "Height" ? 1 : RANGE;
const sliders = {};

const $ = id => document.getElementById(id);
const HELPER_URL = "http://127.0.0.1:8765/osc";
function status(ok) {
  const el = document.getElementById("status");
  el.textContent = ok ? "Connected" : "Run bridge.py";
  el.className = ok ? "ok" : "bad";
}
const queued = new Map();
let busy = false;
async function flush() {
  if (busy) return;
  busy = true;
  while (queued.size) {
    const batch = [...queued]; queued.clear();
    try {
      await fetch(HELPER_URL, {method:"POST", headers:{"Content-Type":"application/json"},
                           body:JSON.stringify(batch)}).then(r => { if (!r.ok) throw new Error(r.status); });
      status(true);
    } catch (e) { status(false); }
  }
  busy = false;
}
function send(address, value) { queued.set(address, value); flush(); }
const sendJoint = n => send("/avatar/parameters/" + n, pose[n] / limit(n));
const sendAll = () => Object.keys(pose).forEach(sendJoint);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1c1e24);
const camera = new THREE.PerspectiveCamera(45, innerWidth/innerHeight, 0.1, 50);
camera.position.set(0, 1.3, 3.2);
const renderer = new THREE.WebGLRenderer({antialias:true});
renderer.setSize(innerWidth, innerHeight);
document.body.appendChild(renderer.domElement);
addEventListener("resize", () => {
  camera.aspect = innerWidth/innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
scene.add(new THREE.HemisphereLight(0xffffff, 0x444455, 2.2));
scene.add(new THREE.GridHelper(4, 16, 0x555566, 0x333344));

const fig = new THREE.Group(); scene.add(fig);
const lit = c => new THREE.MeshStandardMaterial({color:c, roughness:0.8});
const BODY = lit(0xdddddd), LEFT = lit(0x6fa8dc), RIGHT = lit(0xe08a8a), DARK = lit(0x222222);
const V = (x,y,z=0) => new THREE.Vector3(x,y,z);
function group(parent, x, y, z=0) {
  const g = new THREE.Group(); g.position.set(x,y,z); parent.add(g); return g;
}
function bone(parent, to, mat) {
  const length = to.length();
  const m = new THREE.Mesh(new RoundedBoxGeometry(0.034, length, 0.034, 2, 0.011), mat);
  m.position.copy(to).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(V(0,1,0), to.clone().normalize());
  parent.add(m);
}
function box(parent, w, h, d, at, mat) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w,h,d), mat); m.position.copy(at); parent.add(m);
}
const handles = [];
function handle(parent, at, name, joints) {
  const h = new THREE.Mesh(new RoundedBoxGeometry(0.064, 0.064, 0.064, 2, 0.018),
    new THREE.MeshBasicMaterial({color:0xffd23f, depthTest:false, transparent:true, opacity:0.9}));
  h.renderOrder = 1; h.position.copy(at); h.userData = {name, joints};
  parent.add(h); handles.push(h);
}

const hips = group(fig, 0, 0.92);
for (const s of [-1,1]) bone(hips, V(s*0.1,-0.02), BODY);
bone(hips, V(0,0.05), BODY);
const spine = group(hips, 0, 0.05);
bone(spine, V(0,0.55), BODY);
for (const s of [-1,1]) box(spine, 0.2, 0.03, 0.03, V(s*0.1,0.44), BODY);
handle(spine, V(0,0.45), "Chest", ["SpineFront","SpineSide"]);
handles.at(-1).userData.extra = ["SpineTwist"];
handle(hips, V(0,0), "Hips", ["Height"]);
const head = group(spine, 0, 0.55);
bone(head, V(0,0.08), BODY);
const skull = new THREE.Mesh(new RoundedBoxGeometry(0.21, 0.22, 0.2, 3, 0.05), BODY);
skull.position.set(0,0.16,0); head.add(skull);
for (const x of [-0.045, 0.045]) box(head, 0.028, 0.028, 0.02, V(x,0.18,-0.115), DARK);
box(head, 0.03, 0.04, 0.06, V(0,0.14,-0.13), DARK);
handle(head, V(0,0.16,-0.18), "Head", ["HeadNod","HeadTurn"]);

const limbs = {};
for (const [side, s, mat, word] of [["L",-1,LEFT,"Left"], ["R",1,RIGHT,"Right"]]) {
  const shoulder = group(spine, s*0.2, 0.44);
  const elbow = group(shoulder, s*0.28, 0);
  const wrist = group(elbow, s*0.26, 0);
  const hip = group(hips, s*0.1, -0.02);
  const knee = group(hip, 0, -0.43);
  const ankle = group(knee, 0, -0.43);
  bone(shoulder, V(s*0.28,0), mat); bone(elbow, V(s*0.26,0), mat);
  bone(wrist, V(s*0.11,0), mat);
  bone(hip, V(0,-0.43), mat); bone(knee, V(0,-0.43), mat);
  bone(ankle, V(0,-0.02,-0.18), mat);
  const j = names => names.map(n => side + n);
  handle(elbow, V(0,0), word+" elbow", j(["ArmUp","ArmFront"]));
  handles.at(-1).userData.extra = j(["ArmTwist"]);
  handle(wrist, V(0,0), word+" arm", j(["ArmUp","ArmFront","Elbow"]));
  handles.at(-1).userData.extra = j(["ArmTwist"]);
  handle(wrist, V(s*0.13,0), word+" wrist", j(["Wrist"]));
  handle(knee, V(0,0), word+" knee", j(["LegFront","LegSide"]));
  handle(ankle, V(0,0), word+" leg", j(["LegFront","LegSide","Knee"]));
  handle(ankle, V(0,-0.02,-0.18), word+" toes", j(["FootPitch","FootTwist"]));
  limbs[side] = {s, shoulder, elbow, wrist, hip, knee, ankle};
}

const rad = THREE.MathUtils.degToRad;
const range = (v, min, max) => v < 0 ? -v*min : v*max;
const X = new THREE.Vector3(1,0,0), Y = new THREE.Vector3(0,1,0), Z = new THREE.Vector3(0,0,1);
const q = (axis, deg) => new THREE.Quaternion().setFromAxisAngle(axis, rad(deg));

function update() {
  fig.position.y = -(1 - pose.Height)/2 * 0.83;
  spine.rotation.set(rad(pose.SpineFront*40), rad(-pose.SpineTwist*40), rad(-pose.SpineSide*40), "YXZ");
  head.rotation.set(rad(pose.HeadNod*40), rad(-pose.HeadTurn*40), 0, "YXZ");
  for (const side in limbs) {
    const {s, shoulder, elbow, wrist, hip, knee, ankle} = limbs[side], p = k => pose[side+k];
    shoulder.quaternion
      .copy(q(Y, s*(30 - range(p("ArmFront"), -100, 100))))
      .multiply(q(Z, s*(range(p("ArmUp"), -60, 100) - 40)))
      .multiply(q(X, s*p("ArmTwist")*90));
    elbow.quaternion.copy(q(Y, s*(1 - p("Elbow"))*80));
    wrist.quaternion.copy(q(Z, s*p("Wrist")*80));
    hip.quaternion
      .copy(q(Z, s*p("LegSide")*60))
      .multiply(q(X, 30 - range(p("LegFront"), -90, 50)));
    knee.quaternion.copy(q(X, -(1 - p("Knee"))*80));
    ankle.quaternion
      .copy(q(Y, -s*p("FootTwist")*30))
      .multiply(q(X, (-0.5 - p("FootPitch"))*50));
  }
  for (const k in sliders) sliders[k].value = pose[k];
  scene.updateMatrixWorld(true);
}

function solve(h, target) {
  const before = {...pose};
  const at = new THREE.Vector3();
  const error = () => {
    update(); h.getWorldPosition(at);
    let e = at.distanceToSquared(target);
    for (const j of h.userData.joints) e += 0.0004 * (pose[j] - before[j])**2;
    return e;
  };
  let best = error();
  for (let step = 0.25; step > 0.004; step /= 2) {
    for (let pass = 0; pass < 6; pass++) {
      for (const j of h.userData.joints) {
        for (const d of [step, -step]) {
          const old = pose[j];
          pose[j] = THREE.MathUtils.clamp(old + d, -limit(j), limit(j));
          const e = error();
          if (e < best) best = e; else pose[j] = old;
        }
      }
    }
  }
  update();
  h.userData.joints.forEach(sendJoint);
}

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1, 0); controls.update();

const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
const plane = new THREE.Plane(), point = new THREE.Vector3();
let held = null, press = null;
function pick(e) {
  mouse.set(e.clientX/innerWidth*2 - 1, -e.clientY/innerHeight*2 + 1);
  ray.setFromCamera(mouse, camera);
  return ray.intersectObjects(handles)[0]?.object;
}
const moved = e => Math.hypot(e.clientX - press.x, e.clientY - press.y) > 4;

const card = $("card");
function closeCard() {
  card.hidden = true;
  for (const k in sliders) delete sliders[k];
  $("rows").replaceChildren();
}
function openCard(h, x, y) {
  closeCard();
  $("part").textContent = h.userData.name;
  for (const k of [...h.userData.joints, ...(h.userData.extra || [])]) {
    const row = document.createElement("label"), input = document.createElement("input");
    Object.assign(input, {type:"range", min:-limit(k), max:limit(k), step:0.02, value:pose[k]});
    input.oninput = () => { pose[k] = Number(input.value); update(); sendJoint(k); };
    row.append(labels[k], input); $("rows").append(row); sliders[k] = input;
  }
  card.hidden = false;
  $("tip").style.display = "none";
  const left = x + 24 + card.offsetWidth > innerWidth ? x - 24 - card.offsetWidth : x + 24;
  card.style.left = Math.max(8, left) + "px";
  card.style.top = Math.max(8, Math.min(y - 30, innerHeight - card.offsetHeight - 80)) + "px";
}
$("close").onclick = closeCard;

addEventListener("pointerdown", e => {
  if (e.target !== renderer.domElement || e.button !== 0) return;
  press = {x:e.clientX, y:e.clientY, dragged:false};
  held = pick(e);
  if (!held) return;
  controls.enabled = false;
  held.getWorldPosition(point);
  plane.setFromNormalAndCoplanarPoint(camera.getWorldDirection(new THREE.Vector3()), point);
}, true);
addEventListener("pointermove", e => {
  if (press && moved(e)) press.dragged = true;
  if (!held || !press.dragged) return;
  pick(e);
  if (ray.ray.intersectPlane(plane, point)) solve(held, point);
});
addEventListener("pointerup", e => {
  if (press && !press.dragged) held ? openCard(held, e.clientX, e.clientY) : closeCard();
  held = press = null;
  controls.enabled = true;
});
const tip = $("tip");
addEventListener("pointermove", e => {
  const h = held || (e.target === renderer.domElement && pick(e));
  tip.style.display = h ? "block" : "none";
  if (h) { tip.textContent = h.userData.name; tip.style.left = e.clientX+14+"px"; tip.style.top = e.clientY+14+"px"; }
});

const keys = new Set();
function drive() {
  const axis = (a, b) => (keys.has(a) ? 1 : 0) - (keys.has(b) ? 1 : 0);
  send("/input/Vertical", axis("KeyW","KeyS"));
  send("/input/Horizontal", axis("KeyD","KeyA"));
  send("/input/LookHorizontal", axis("KeyE","KeyQ")*0.6);
}
const MOVE = ["KeyW","KeyA","KeyS","KeyD","KeyQ","KeyE"];
addEventListener("keydown", e => {
  if (!$("on").checked && MOVE.includes(e.code) && !e.repeat && !e.ctrlKey) { keys.add(e.code); drive(); }
});
addEventListener("keyup", e => { if (keys.delete(e.code)) drive(); });
addEventListener("blur", () => { keys.clear(); drive(); });

function apply(values) {
  for (const k in pose)
    if (Number.isFinite(values[k])) pose[k] = THREE.MathUtils.clamp(values[k], -limit(k), limit(k));
  update(); sendAll();
}
function mirror(from, to) {
  apply(Object.fromEntries(Object.keys(SIDED).map(k => [to+k, pose[from+k]])));
}
$("on").onchange = () => {
  keys.clear(); drive();
  send("/avatar/parameters/PoseMode", $("on").checked); sendAll();
};
const both = o => Object.fromEntries(Object.entries(o).flatMap(([k,v]) => [["L"+k,v], ["R"+k,v]]));
const PRESETS = {
  "Stand": {},
  "T-pose": both({ArmUp:0.4, ArmFront:0.3}),
  "Arms up": both({ArmUp:1.25}),
  "Chair sit": {...both({LegFront:-0.67, Knee:-0.1}), Height:0.1},
  "Floor sit": {...both({LegFront:-0.67, Knee:1}), Height:-0.82},
  "Kneel": {...both({Knee:-0.15}), Height:-0.05}
};
const menus = document.querySelectorAll(".menu");
const closeMenus = () => menus.forEach(m => m.hidden = true);
for (const b of document.querySelectorAll("[data-menu]"))
  b.onclick = () => {
    const menu = $(b.dataset.menu), show = menu.hidden;
    closeMenus(); menu.hidden = !show;
    menu.style.left = b.offsetLeft + $("dock").offsetLeft + "px";
  };
renderer.domElement.addEventListener("pointerdown", closeMenus);
for (const [name, values] of Object.entries(PRESETS)) {
  const b = document.createElement("button");
  b.textContent = name; b.onclick = () => { apply({...defaults, ...values}); closeMenus(); };
  $("poses").append(b);
}
const VIEWS = {front:[0,1.1,-3.2], back:[0,1.1,3.2], side:[3.2,1.1,0]};
for (const b of document.querySelectorAll("[data-view]"))
  b.onclick = () => {
    camera.position.set(...VIEWS[b.dataset.view]); controls.target.set(0,0.9,0); controls.update();
    closeCard(); closeMenus();
  };
$("mirrorL").onclick = () => mirror("L","R");
$("mirrorR").onclick = () => mirror("R","L");
$("save").onclick = () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(pose, null, 2)]));
  a.download = "pose.json"; a.click();
};
$("load").onclick = () => $("file").click();
$("file").onchange = async e => {
  const f = e.target.files[0];
  if (f) apply(JSON.parse(await f.text()));
  e.target.value = "";
};

update();
send("/input/Vertical", 0);
renderer.setAnimationLoop(() => renderer.render(scene, camera));
