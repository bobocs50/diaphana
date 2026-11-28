import { useFrame } from "@react-three/fiber";
import type { RefObject } from "react";
import * as THREE from "three";
import type { Part } from "../api/types";

// Our own pins instead of drei <Html>: Html mounts one React root per label, and under
// StrictMode in React 19 the first label's root is torn down and never comes back.
// Here plain DOM nodes are moved each frame, which also keeps label updates off React.
const v = new THREE.Vector3();

interface Props {
  manifest: Part[];
  pins: RefObject<Map<string, HTMLElement>>;
  // Placed first, so the part being looked at always keeps its label.
  priority: string | null;
}

export function PinTracker({ manifest, pins, priority }: Props) {
  useFrame(({ camera, size }) => {
    // Centroids of neighbouring parts cluster; a label that would overlap one
    // already placed is hidden instead of piling up on it.
    const placed: [number, number, number, number][] = [];
    const ordered = priority ? [...manifest].sort((a, b) => Number(b.name === priority) - Number(a.name === priority)) : manifest;
    for (const p of ordered) {
      const el = pins.current?.get(p.name);
      if (!el) continue;
      v.set(p.centroid[0], p.centroid[1], p.centroid[2]).project(camera);
      const x = ((v.x + 1) / 2) * size.width;
      const y = ((1 - v.y) / 2) * size.height;
      const w = el.offsetWidth / 2 + 3;
      const h = el.offsetHeight / 2 + 2;
      const onScreen = v.z < 1 && Math.abs(v.x) <= 1.05 && Math.abs(v.y) <= 1.05;
      const clear = !placed.some(([px, py, pw, ph]) => Math.abs(px - x) < pw + w && Math.abs(py - y) < ph + h);
      const visible = onScreen && clear;
      if (visible) placed.push([x, y, w, h]);
      el.style.visibility = visible ? "visible" : "hidden";
      el.style.transform = `translate(-50%, -50%) translate(${x}px, ${y}px)`;
    }
  });
  return null;
}
