import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { CatmullRomCurve3, MathUtils, Vector3, type Mesh } from 'three';
import type { FaunaPlacement } from '../data/scenes';
import { agents, heads, leaders, useApp, type Agent } from '../state';
import { anzuRig } from '../three/anzu';
import { terrainHeight, WATER_LEVEL } from '../world/terrain';

const down = new Vector3(0, -1, 0);

function motion(path: FaunaPlacement['path'], start: number, cruise: number) {
  const curve = new CatmullRomCurve3(path.map(([x, z]) => new Vector3(x, 0, z)), true);
  const length = curve.getLength();
  const rig = anzuRig(useApp.getState().quality === 'high');
  const { root, body, head, neck, tail, legs } = rig;
  const agent: Agent = { species: 'anzu', position: root.position, heading: 0,
    feet: legs.map((leg) => leg.sole), landings: legs.map((leg) => leg.planted) };
  const point = new Vector3(), tangent = new Vector3(), axis = new Vector3();
  const hip = new Vector3(), knee = new Vector3(), heel = new Vector3(), bend = new Vector3();
  let distance = start * length, time = 0, phase = 0, speed = 0, alert = 0;
  function sample(d: number, side: number, target: Vector3) {
    const u = (d / length) % 1;
    curve.getPointAt(u, target);
    curve.getTangentAt(u, tangent);
    target.x += tangent.z * side * 0.117;
    target.z -= tangent.x * side * 0.117;
    target.y = terrainHeight(target.x, target.z);
  }
  function link(mesh: Mesh, a: Vector3, b: Vector3) {
    mesh.position.copy(a);
    mesh.scale.y = axis.subVectors(b, a).length();
    mesh.quaternion.setFromUnitVectors(down, axis.normalize());
  }
  sample(distance, 0, root.position);
  root.rotation.y = Math.atan2(tangent.x, tangent.z);
  for (const leg of legs) {
    leg.yaw = root.rotation.y;
    sample(distance, leg.side, leg.planted);
    leg.sole.copy(leg.planted);
  }
  function update(dt: number) {
    time += dt;
    alert = Math.max(0, alert - dt);
    const app = useApp.getState();
    const behaviour = app.focus === 'anzu' ? app.behaviour : 'auto';
    const walking = behaviour === 'walk' || (behaviour === 'auto' && time % 19 < 12);
    const attention = Math.sin(Math.PI * alert / 3);
    speed = MathUtils.damp(speed, walking ? cruise * (1 + 0.05 * Math.sin(time * 1.2)) : 0, 4, dt);
    const cadence = 0.58 + speed * 0.3;
    if (speed > 0.04 || legs.some((leg) => leg.swinging)) phase += dt * cadence;
    distance += dt * speed;
    sample(distance, 0, point);
    root.position.copy(point);
    root.rotation.y = agent.heading = Math.atan2(tangent.x, tangent.z);
    root.updateWorldMatrix(true, false);
    const stride = phase * 2 * Math.PI;
    body.position.set(0.033 * Math.sin(stride) * speed, 1.09 - 0.026 * Math.cos(2 * stride) * speed + 0.008 * Math.sin(time * 2.3), 0);
    body.rotation.x = 0.022 * Math.sin(2 * stride) * speed - attention * 0.09;
    neck.rotation.x = 0.13 + (1 - speed) * (0.24 + 0.28 * Math.sin(time * 2)) - attention * 0.36;
    head.rotation.x = -neck.rotation.x * 0.65 - body.rotation.x + 0.046 * Math.sin(2 * stride - 0.4);
    head.rotation.y = 0.18 * Math.sin(time * 1.4) + 0.7 * attention * Math.sin(alert * 3);
    tail.rotation.y = 0.068 * Math.sin(stride - 0.7) * speed + 0.034 * Math.sin(time);
    tail.rotation.x = 0.027 * Math.sin(stride * 2 - 1) - attention * 0.1;
    for (const leg of legs) {
      const { side, arm, foot, sole, planted } = leg;
      arm.rotation.z = side * (0.06 + attention * 0.57);
      arm.rotation.y = -side * (0.045 + attention * 0.45);
      arm.rotation.x = side * 0.08 * speed * Math.sin(stride) + 0.012 * Math.sin(time * 3);
      const cycle = (phase + (side > 0 ? 0.5 : 0)) % 1;
      const swing = (cycle - 0.61) / 0.39;
      if (!leg.swinging && speed > 0.04 && swing >= 0 && cycle - dt * cadence < 0.61) {
        leg.swinging = true;
        leg.from.copy(sole);
      }
      if (leg.swinging && swing < 0) {
        leg.swinging = false;
        planted.copy(sole);
        planted.y = terrainHeight(planted.x, planted.z);
      }
      if (leg.swinging) {
        sample(distance + speed * (0.305 + 1 - cycle) / cadence, side, point);
        const turn = Math.atan2(tangent.x, tangent.z) - leg.yaw;
        leg.yaw += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, dt * 12);
        sole.lerpVectors(leg.from, point, MathUtils.smoothstep(swing, 0, 1));
        sole.y += Math.sin(Math.PI * swing) * (0.13 + Math.max(0, WATER_LEVEL - point.y));
      } else sole.copy(planted);
      foot.position.copy(sole);
      root.worldToLocal(foot.position);
      foot.rotation.set(leg.swinging ? 0.27 * Math.sin(2 * Math.PI * swing) : 0, leg.yaw - agent.heading, 0, 'YXZ');
      foot.userData.planted = !leg.swinging;

      // The elevated heel trails the toes. Solve the two longer segments toward
      // a forward-facing knee while the toes stay fixed in world space.
      hip.copy(body.position);
      hip.x += side * 0.187;
      heel.copy(foot.position);
      heel.y += 0.335;
      heel.z -= 0.105 + 0.24 * foot.position.z;
      const span = axis.subVectors(heel, hip).length();
      axis.normalize();
      const along = (span * span + 0.46 ** 2 - 0.53 ** 2) / (2 * span);
      bend.set(0, 0, 1).addScaledVector(axis, -axis.z).normalize();
      knee.copy(hip).addScaledVector(axis, along).addScaledVector(bend, Math.sqrt(Math.max(0, 0.46 ** 2 - along ** 2)));
      link(leg.thigh, hip, knee);
      link(leg.shin, knee, heel);
      link(leg.ankle, heel, foot.position);
    }
  }
  return { rig, agent, update, display: () => { alert = 3; } };
}

export function Anzu({ id, path, start, speed }: Pick<FaunaPlacement, 'path' | 'start' | 'speed'> & { id: string }) {
  const model = useMemo(() => motion(path, start, speed), [path, start, speed]);
  useEffect(() => {
    agents.set(id, model.agent);
    leaders.set('anzu', model.rig.root);
    heads.set('anzu', model.rig.head);
    const unsubscribe = useApp.subscribe((state, prev) => {
      if (state.focus === 'anzu' && state.actionNonce > prev.actionNonce) model.display();
    });
    return () => {
      unsubscribe();
      agents.delete(id);
      leaders.delete('anzu');
      heads.delete('anzu');
      model.rig.root.traverse((part) => {
        if ('geometry' in part) (part as Mesh).geometry.dispose();
      });
      model.rig.body.material.dispose();
    };
  }, [id, model]);
  useFrame((_, delta) => model.update(Math.min(delta, 0.1)));
  return <primitive name={id} object={model.rig.root} />;
}
