"use client";

import { useEffect, useRef } from "react";
import {
  AmbientLight, BoxGeometry, BufferGeometry, Color, FogExp2, Float32BufferAttribute, Mesh, MeshStandardMaterial, PerspectiveCamera, Points,
  PointsMaterial, Scene, SpotLight, WebGLRenderer, Group, LineBasicMaterial, Line,
} from "three";

/** "The smoke yard": grey crates, one white spot light, low fog. Monochrome, generated in code, no assets. */
export default function SmokeYard({ onReady }: { onReady?: () => void }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
    } catch {
      return; // no WebGL: the static SVG underneath stays
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    renderer.setClearColor(0x08090a, 0);
    el.appendChild(renderer.domElement);
    renderer.domElement.setAttribute("aria-hidden", "true");

    const scene = new Scene();
    scene.fog = new FogExp2(0x08090a, 0.055);
    const camera = new PerspectiveCamera(42, 1, 0.1, 60);
    camera.position.set(0, 7.5, 13);
    camera.lookAt(0, 0.6, 0);

    scene.add(new AmbientLight(0x9ea7a6, 0.22));
    const spot = new SpotLight(0xffffff, 120, 40, Math.PI / 6, 0.7, 1.4);
    spot.position.set(0, 14, 2);
    spot.target.position.set(0, 0, 0);
    scene.add(spot, spot.target);

    const crates = new Group();
    const mat = new MeshStandardMaterial({ color: new Color(0x2c3335), roughness: 0.85, metalness: 0.05 });
    const heights = [1.1, 0.7, 1.6, 0.9, 1.3, 0.6, 1.0, 1.8, 0.8, 1.2, 0.7, 1.5, 0.9, 1.4, 0.6, 1.1, 1.7, 0.8, 1.0, 0.7, 1.3, 0.9, 1.5, 0.6];
    for (let r = 0; r < 4; r++)
      for (let c = 0; c < 6; c++) {
        const h = heights[r * 6 + c]!;
        const m = new Mesh(new BoxGeometry(1.5, h, 1.5), mat);
        m.position.set((c - 2.5) * 2.1, h / 2, (r - 1.5) * 2.1);
        crates.add(m);
      }
    scene.add(crates);

    // three thin load-rail lines on the front crates
    const railMat = new LineBasicMaterial({ color: 0xd5dad9 });
    for (let i = 0; i < 3; i++) {
      const g = new BufferGeometry();
      g.setAttribute("position", new Float32BufferAttribute([-1.1 + i * 0.1, 0.25 + i * 0.2, 4.4, 1.1 - i * 0.5, 0.25 + i * 0.2, 4.4], 3));
      const x = (i - 1) * 4.2;
      const line = new Line(g, railMat);
      line.position.x = x;
      scene.add(line);
    }
    // one subtle white path line from the left edge toward the centre
    const pg = new BufferGeometry();
    pg.setAttribute("position", new Float32BufferAttribute([-14, 0.03, 4.4, -8, 0.03, 4.4, -3, 0.03, 1.4, 0, 0.03, 1.4], 3));
    scene.add(new Line(pg, new LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 })));

    // low-lying fog particles
    const n = 140;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i * 3] = (Math.random() - 0.5) * 26; pos[i * 3 + 1] = Math.random() * 1.6; pos[i * 3 + 2] = (Math.random() - 0.5) * 14; }
    const pgeo = new BufferGeometry();
    pgeo.setAttribute("position", new Float32BufferAttribute(pos, 3));
    const pts = new Points(pgeo, new PointsMaterial({ color: 0xd5dad9, size: 0.09, transparent: true, opacity: 0.35, depthWrite: false }));
    scene.add(pts);

    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      renderer.setSize(w, h, false);
      renderer.domElement.style.width = "100%"; renderer.domElement.style.height = "100%";
      camera.aspect = w / Math.max(h, 1); camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    let raf = 0, visible = true, t0 = performance.now();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const t = (now - t0) / 1000;
      camera.position.x = Math.sin((t / 20) * Math.PI * 2) * 0.35; // slow 20 s drift, a few pixels
      camera.lookAt(0, 0.6, 0);
      pts.position.x = Math.sin(t / 9) * 0.25;
      renderer.render(scene, camera);
    };
    const start = () => { if (!raf && visible && !document.hidden) { t0 = performance.now(); raf = requestAnimationFrame(loop); } };
    const stop = () => { cancelAnimationFrame(raf); raf = 0; };
    const io = new IntersectionObserver((e) => { visible = !!e[0]?.isIntersecting; if (visible) start(); else stop(); });
    io.observe(el);
    const vis = () => (document.hidden ? stop() : start());
    document.addEventListener("visibilitychange", vis);
    start();
    onReady?.();

    return () => {
      stop(); io.disconnect(); ro.disconnect(); document.removeEventListener("visibilitychange", vis);
      scene.traverse((o) => { const m = o as Mesh; m.geometry?.dispose?.(); });
      mat.dispose(); railMat.dispose(); renderer.dispose();
      renderer.domElement.remove();
    };
  }, [onReady]);

  return <div ref={host} className="absolute inset-0" />;
}
