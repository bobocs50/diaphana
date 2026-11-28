// A flat board that stands in the 3D scene, made of ordinary page elements: three's CSS renderer gives it
// the scene camera's own perspective, so it turns, nears and slides with the body as the camera moves.
// Where it stands is the scene's word (StageScene.stand, set by focusOn).
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Matrix4, Scene, Vector3 } from "three";
import { CSS3DObject, CSS3DRenderer } from "three/addons/renderers/CSS3DRenderer.js";
import type { StageScene } from "./stageScene";
import styles from "./StageBody.module.css";

export type SceneStandProps = {
  /** The running scene, or null while there is none. */
  scene: StageScene | null;
  /** How wide the board's content is on the page, in pixels; in the scene it is as wide as the stand says. */
  width: number;
  children: ReactNode;
};

export function SceneStand({ scene, width, children }: SceneStandProps) {
  const layer = useRef<HTMLDivElement>(null);
  // The element the board's content is drawn into; three moves it, React fills it, the content gives it its size.
  const [board] = useState(() => (typeof document === "undefined" ? null : document.createElement("div")));

  useEffect(() => {
    const host = layer.current;
    if (!host || !scene || !board) return;
    const renderer = new CSS3DRenderer();
    const el = renderer.domElement;
    el.style.position = "absolute";
    el.style.inset = "0";
    // The layer lies over the canvas; only the board itself may take the pointer.
    el.style.pointerEvents = "none";
    host.appendChild(el);
    const object = new CSS3DObject(board);
    object.matrixAutoUpdate = false;
    object.visible = false;
    const world = new Scene();
    world.add(object);
    const size = () => renderer.setSize(host.clientWidth, host.clientHeight);
    size();
    const observer = new ResizeObserver(size);
    observer.observe(host);
    let raf = 0;
    const basis = new Matrix4(), x = new Vector3(), y = new Vector3(), z = new Vector3();
    const tick = () => {
      raf = requestAnimationFrame(tick);
      // The last place stays while the scene names none: a board that is fading out fades where it stood.
      const stand = scene.stand;
      if (stand) {
        const k = stand.width / width;
        basis.makeBasis(x.fromArray(stand.right).multiplyScalar(k), y.fromArray(stand.up).multiplyScalar(k), z.fromArray(stand.normal).multiplyScalar(k));
        basis.setPosition(stand.at[0], stand.at[1], stand.at[2]);
        object.matrix.copy(basis);
        object.matrixWorldNeedsUpdate = true;
        object.visible = true;
      }
      if (object.visible) renderer.render(world, scene.lens);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      el.remove();
    };
  }, [scene, board, width]);

  return (
    <div ref={layer} className={styles.stand}>
      {board && createPortal(children, board)}
    </div>
  );
}
