import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import { useMemo, useRef, useState } from "react";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { NoToneMapping, type Group } from "three";

function withShadow(model: Group) {
  const clone = model.clone();
  clone.traverse(child => {
    child.castShadow = true;
    child.receiveShadow = true;
  });
  return clone;
}

function Parcels({ count }: { count: number }) {
  const [truck, box] = useLoader(GLTFLoader, ["/models/truck.glb", "/models/boxes.glb"]);
  const vehicle = useMemo(() => withShadow(truck.scene), [truck]);
  const truckMesh = useRef<Group>(null);
  const copies = useMemo(() => Array.from({ length: 17 }, () => withShadow(box.scene)), [box]);
  const lift = useRef<Group>(null);
  const elapsed = useRef(0);
  useFrame(({ invalidate }, delta) => {
    if (!lift.current || elapsed.current >= 1.4) return;
    elapsed.current += Math.min(delta, .05);
    lift.current.position.y = .31 + 1.08 * (1 - Math.cos(Math.min(1, elapsed.current / 1.4) * Math.PI)) / 2;
    const platform = truckMesh.current?.getObjectByName("platform");
    if (platform) platform.position.y = lift.current.position.y - .09;
    invalidate();
  });
  return <>
    <primitive ref={truckMesh} object={vehicle} />
    {copies.slice(0, count).map((object, i) => <primitive key={i} object={object}
      position={[-1.21 + i % 4 * 1.28, 1.39 + Math.floor(i / 8) * .95, -.54 + Math.floor(i / 4) % 2 * 1.08]} />)}
    <group ref={lift} position={[4.07, .31, 0]}><primitive object={copies[16]} /></group>
  </>;
}

export default function Truck({ count }: { count: number }) {
  const [lost, setLost] = useState(false);
  if (lost) return null;
  return <div className="absolute inset-0">
    <Canvas shadows orthographic frameloop="demand" dpr={[1, 2]} gl={{ toneMapping: NoToneMapping }}
      camera={{ position: [-320, 312.8, 640], far: 1500 }}
      onCreated={({ gl }) => gl.domElement.addEventListener("webglcontextlost", () => setLost(true), { once: true })}>
      <color attach="background" args={["#ffffff"]} />
      <hemisphereLight intensity={1.55} color="#ffffff" groundColor="#98afd3" />
      <directionalLight castShadow position={[-200, 500, 250]} intensity={1.72}
        shadow-mapSize={[1024, 1024]} shadow-camera-left={-230} shadow-camera-right={230}
        shadow-camera-top={230} shadow-camera-bottom={-230} shadow-camera-far={950}
        shadow-normalBias={.42} />
      <Model count={count} />
    </Canvas>
  </div>;
}


function Model({ count }: { count: number }) {
  const scale = useThree(state => state.viewport.width) / 14.3;
  return <group scale={scale}><group position={[0, -1.18, 0]}><Parcels count={count} /></group></group>;
}
