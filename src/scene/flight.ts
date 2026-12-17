import { AnimationMixer, Quaternion, Vector3, type AnimationClip, type Object3D } from 'three';

/** Sample one spread-wing pose, then articulate around axes in the animal's frame.
 * Neither source clip loops cleanly: the beak jumps on Flap and the tips jitter on Glide. */
export function flightRig(model: Object3D, glide: AnimationClip) {
  const mixer = new AnimationMixer(model);
  const pose = mixer.clipAction(glide).play();
  pose.paused = true;
  pose.time = glide.duration * 0.8;
  mixer.update(0);
  model.updateMatrixWorld(true);
  const rotation = new Quaternion();
  function joint(name: string) {
    const bone = model.getObjectByName(name)!;
    const rest = bone.quaternion.clone();
    const inverse = bone.parent!.getWorldQuaternion(new Quaternion()).normalize().invert();
    const x = new Vector3(1, 0, 0).applyQuaternion(inverse);
    const y = new Vector3(0, 1, 0).applyQuaternion(inverse);
    const z = new Vector3(0, 0, 1).applyQuaternion(inverse);
    return (pitch: number, yaw: number, roll: number) => {
      bone.quaternion.copy(rest)
        .premultiply(rotation.setFromAxisAngle(x, pitch))
        .premultiply(rotation.setFromAxisAngle(y, yaw))
        .premultiply(rotation.setFromAxisAngle(z, roll));
    };
  }
  const neck = joint('Bone002_015');
  const head = joint('Bone004_017');
  const jaw = joint('Bone006_019');
  const legs = [joint('Bone_L001_021'), joint('Bone_R001_026')];
  const wings = [
    ['Bone001_L_03', 'Bone001_L001_04', 'Bone001_L002_05', 'Bone001_L003_06', 'Bone001_L004_07', 'Bone001_L005_08'],
    ['Bone001_R_09', 'Bone001_R001_010', 'Bone001_R002_011', 'Bone001_R003_012', 'Bone001_R004_013', 'Bone001_R005_014'],
  ].map((names) => names.map(joint));
  const gain = [0.41, 0.083, 0.075, 0.076, 0.065, 0.035];
  return (t: number, phase: number, effort: number, bank: number, pitch: number) => {
    const gust = 0.025 * Math.sin(1.43 * t) + 0.014 * Math.sin(2.7 * t);
    wings.forEach((wing, side) => {
      const sign = side ? -1 : 1;
      wing.forEach((bend, i) => {
        // The wrist follows the shoulder; the distal wing sweeps back on recovery.
        const a = phase - 0.23 * i;
        const stroke = Math.cos(a + 0.13 * Math.sin(2 * a));
        const recovery = 0.5 - 0.5 * Math.sin(a);
        const flex = gain[i] * effort * stroke + (i === 0 ? 0.09 + gust : 0.008 * Math.sin(t * 2 - i));
        // Fold at the wrist on the upstroke and feather the membrane out to the tip.
        const sweep = i === 2 ? 0.31 : i === 1 ? -0.18 : 0.018;
        const twist = (i < 2 ? 0.012 : 0.048) * effort * Math.sin(a);
        bend(-twist, sign * sweep * effort * recovery,
          sign * flex - (i === 0 ? 0.095 * bank : 0));
      });
    });
    neck(-pitch * 0.68 - 0.035 * effort * Math.cos(phase - 0.5), -0.24 * bank, -0.4 * bank);
    head(0.055 * Math.sin(0.65 * t) + 0.055, 0.075 * Math.sin(0.48 * t), -0.34 * bank);
    jaw(-0.397 + 0.012 * Math.sin(t * 1.9), 0.08, 0);
    legs.forEach((leg, side) => {
      leg(-0.16 + 0.035 * effort * Math.sin(phase - 1.3), 0.12 * bank + (side ? 0.09 : -0.09), 0);
    });
  };
}
