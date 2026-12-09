import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { NetworkEdge, PHCNode } from "../lib/types";

interface Props {
  nodes: PHCNode[];
  edges: NetworkEdge[];
  hotEdges?: Set<string>;
  className?: string;
}

const BRANCH: [RegExp, number, string][] = [
  [/central|hub|district/i, 0x38bdf8, "#38BDF8"],
  [/north|hill/i, 0x10b981, "#10B981"],
  [/river|valley/i, 0xef233c, "#EF233C"],
];
const branchOf = (n: PHCNode): [number, string] => {
  const s = `${n.phc_id} ${n.name}`;
  for (const [re, hex, css] of BRANCH) if (re.test(s)) return [hex, css];
  return [0xa1a1aa, "#A1A1AA"];
};
const RING_Z = [0, Math.PI / 3, -Math.PI / 3];
const RX = 2.15, RY = 0.72, TAIL = 24;

const shortName = (s: string) => s.replace(/\s*PHC\s*$/i, "").replace(/\s*District\s*Hub\s*$/i, " Hub");
const clinicOrder = (ns: PHCNode[]) =>
  [...ns].sort((a, b) => {
    const k = (s: string) => (/central|hub|district/i.test(s) ? 0 : /north|hill/i.test(s) ? 1 : 2);
    return k(`${a.phc_id} ${a.name}`) - k(`${b.phc_id} ${b.name}`);
  });
const badge = (n: PHCNode) => {
  const c = n.risk_counts ?? {}, crit = c.CRITICAL ?? 0, warn = c.WARNING ?? 0;
  if (crit) return { t: "CRITICAL", cls: "border-crimson/50 bg-crimson/15 text-crimson" };
  if (warn) return { t: `${warn} WARNING`, cls: "border-warn/50 bg-warn/15 text-warn" };
  return { t: "STABLE", cls: "border-healthy/50 bg-healthy/15 text-healthy" };
};

function glowTexture(): THREE.Texture {
  const s = 128, cv = document.createElement("canvas");
  cv.width = cv.height = s;
  const ctx = cv.getContext("2d")!, g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, "rgba(255,255,255,0.95)"); g.addColorStop(0.35, "rgba(255,255,255,0.3)"); g.addColorStop(1, "transparent");
  ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
  return new THREE.CanvasTexture(cv);
}

export default function NetworkScene({ nodes, hotEdges, className }: Props) {
  const mountRef = useRef<HTMLDivElement>(null);
  const hoverRef = useRef<string | null>(null);
  const ordered = useMemo(() => clinicOrder(nodes), [nodes]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount || ordered.length === 0) return;
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
    camera.position.set(0, 0, 6.2);
    camera.lookAt(0, 0, 0);
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    mount.appendChild(renderer.domElement);
    scene.add(new THREE.AmbientLight(0xffffff, 0.8));
    const key = new THREE.PointLight(0xffffff, 60, 60); key.position.set(4, 6, 6); scene.add(key);
    const rim = new THREE.PointLight(0xef233c, 25, 50); rim.position.set(-5, 3, -4); scene.add(rim);

    // Atom assembly: dead-center at origin, shared tilt
    const atom = new THREE.Group();
    atom.rotation.set(0.28, -0.18, 0);
    scene.add(atom);

    // Sleek dark nucleus: obsidian core + 2 wireframe geodesic cages + tight glow
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.34, 32, 32),
      new THREE.MeshBasicMaterial({ color: 0x09090b }));
    atom.add(core);
    const inner = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1),
      new THREE.MeshBasicMaterial({ color: 0xef233c, wireframe: true, transparent: true, opacity: 0.85 }));
    atom.add(inner);
    const outer = new THREE.Mesh(new THREE.IcosahedronGeometry(0.56, 1),
      new THREE.MeshBasicMaterial({ color: 0xef233c, wireframe: true, transparent: true, opacity: 0.22 }));
    atom.add(outer);
    const glowTex = glowTexture();
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xef233c, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }));
    halo.scale.set(1.8, 1.8, 1); atom.add(halo);

    // 3 symmetric elliptical rings: same center, rotated 60deg apart on Z
    const ringGeo = (() => {
      const pts = new THREE.EllipseCurve(0, 0, RX, RY, 0, Math.PI * 2, false, 0)
        .getPoints(120).map((p) => new THREE.Vector3(p.x, p.y, 0));
      return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 120, 0.012, 8, true);
    })();
    const electrons = ordered.slice(0, 3).map((node, i) => {
      const rg = new THREE.Group();
      rg.rotation.z = RING_Z[i % 3];
      const rmat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18 });
      rg.add(new THREE.Mesh(ringGeo, rmat));
      atom.add(rg);

      const [hex, branchCss] = branchOf(node);
      const grp = new THREE.Group();
      scene.add(grp);
      grp.add(new THREE.Mesh(new THREE.SphereGeometry(0.085, 16, 16), new THREE.MeshBasicMaterial({ color: hex })));
      grp.add(new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 12), new THREE.MeshBasicMaterial({ color: 0xffffff })));
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: branchCss, transparent: true, opacity: 0.6, depthWrite: false }));
      glow.scale.set(0.6, 0.6, 1); grp.add(glow);
      const tpos = new Float32Array(TAIL * 3), tcol = new Float32Array(TAIL * 3);
      const tgeo = new THREE.BufferGeometry();
      tgeo.setAttribute("position", new THREE.BufferAttribute(tpos, 3));
      tgeo.setAttribute("color", new THREE.BufferAttribute(tcol, 3));
      const tail = new THREE.Line(tgeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      scene.add(tail);
      return { node, rg, rmat, grp, tail, tpos, tcol, hist: Array.from({ length: TAIL }, () => new THREE.Vector3()), rgb: new THREE.Color(hex), theta: Math.random() * Math.PI * 2, speed: 0.4 + Math.random() * 0.15, world: new THREE.Matrix4() };

    });
    scene.updateMatrixWorld(true);
    electrons.forEach((e) => { e.world.copy(e.rg.matrixWorld); });

    // Supply sparks: crimson packets shuttle nucleus <-> at-risk clinics on active transfers
    const sparks: { s: THREE.Sprite; e: (typeof electrons)[number]; ph: number }[] = [];
    if (hotEdges && hotEdges.size > 0) {
      for (const e of electrons) {
        const c = e.node.risk_counts ?? {};
        if (!((c.CRITICAL ?? 0) + (c.WARNING ?? 0) > 0)) continue;
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xef233c, transparent: true, opacity: 0.95, depthWrite: false }));
        s.scale.set(0.4, 0.4, 1); scene.add(s);
        sparks.push({ s, e, ph: Math.random() });
      }
    }

    const resize = () => {
      const w = mount.clientWidth || 1, h = mount.clientHeight || 1;
      renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(mount);

    let raf = 0, t = 0;
    const clock = new THREE.Clock();
    const c = new THREE.Color(), lp = new THREE.Vector3(), origin = new THREE.Vector3();
    const tick = () => {
      const dt = Math.min(clock.getDelta(), 0.05); t += dt;
      inner.rotation.x += dt * 0.7; inner.rotation.y += dt * 0.9;
      outer.rotation.x -= dt * 0.3; outer.rotation.y -= dt * 0.22;

      for (const e of electrons) {
        e.theta += dt * e.speed;
        lp.set(RX * Math.cos(e.theta), RY * Math.sin(e.theta), 0).applyMatrix4(e.world);
        e.grp.position.copy(lp);
        const target = hoverRef.current === e.node.phc_id ? 0.55 : 0.18;
        e.rmat.opacity += (target - e.rmat.opacity) * 0.15;
        e.hist.pop(); e.hist.unshift(lp.clone());
        for (let i = 0; i < TAIL; i++) {
          const h = e.hist[i];
          e.tpos[i * 3] = h.x; e.tpos[i * 3 + 1] = h.y; e.tpos[i * 3 + 2] = h.z;
          const f = Math.pow(1 - i / TAIL, 1.4) * 0.9;
          c.copy(e.rgb).multiplyScalar(f);
          e.tcol[i * 3] = c.r; e.tcol[i * 3 + 1] = c.g; e.tcol[i * 3 + 2] = c.b;
        }
        e.tail.geometry.attributes.position.needsUpdate = true; e.tail.geometry.attributes.color.needsUpdate = true;
      }
      for (const sp of sparks) {
        const u = 1 - Math.abs(1 - ((t * 0.9 + sp.ph * 2) % 2));
        sp.s.position.lerpVectors(origin, sp.e.grp.position, u);
      }
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      mount.removeChild(renderer.domElement);
      scene.traverse((o) => {
        if (o instanceof THREE.Mesh || o instanceof THREE.Line || o instanceof THREE.Sprite) {
          o.geometry?.dispose?.();
          const ms = o.material as THREE.Material | THREE.Material[];
          (Array.isArray(ms) ? ms : [ms]).forEach((m) => { (m as THREE.SpriteMaterial).map?.dispose?.(); m.dispose(); });
        }
      });
      ringGeo.dispose(); glowTex.dispose();
      renderer.dispose();
    };
  }, [ordered, hotEdges]);

  return (
    <div className={className ?? "relative h-full w-full"}>
      <div ref={mountRef} className="absolute inset-0" />
      <div className="pointer-events-none absolute bottom-3 inset-x-3 grid grid-cols-3 gap-2">
        {ordered.slice(0, 3).map((n) => {
          const b = badge(n), [, branchCss] = branchOf(n);
          return (
            <button
              key={n.phc_id}
              type="button"
              onMouseEnter={() => (hoverRef.current = n.phc_id)}
              onMouseLeave={() => (hoverRef.current = null)}
              className="pointer-events-auto rounded-xl border border-[#27272A] bg-[#121215]/85 px-3 py-2 text-left shadow-lg backdrop-blur-md transition hover:border-white/25 hover:bg-white/5"
            >
              <div className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: branchCss }} />
                <span className="truncate text-[11px] font-semibold text-[#F4F4F5]">{shortName(n.name)}</span>
              </div>
              <span className={`mt-1 inline-block rounded-full border px-1.5 py-px text-[9px] font-bold uppercase tracking-wide ${b.cls}`}>{b.t}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
