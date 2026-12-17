import { MathUtils, Object3D, Quaternion, Vector3 } from 'three';
import { mudMask, terrainHeight, WATER_LEVEL } from '../world/terrain';

/**
 * Procedural walk with planted feet, for any number of legs.
 *
 * The source Triceratops walk clip barely plants its feet (each foot is in ground contact for
 * only ~10-15% of the cycle, and the front feet sweep back ~2x faster than the hind feet), so at
 * any playback rate some feet skate. This replaces the leg motion while walking: a lateral-sequence
 * walk (LH, LF, RH, RF a quarter cycle apart) with a 65% duty factor. A planted foot stays fixed in
 * the world; a swinging foot travels in an arc to its next landing point on the terrain. Each leg
 * is solved with two-bone IK (upper and lower limb), keeping the knee/elbow in the plane the clip
 * bends it in. Feet roll through swing and settle into soft ground under load.
 */

export interface LegSpec {
  /** Upper limb (hip-knee or shoulder-elbow), lower limb, and the hand/foot bone at the end of the chain. */
  upper: string;
  lower: string;
  end: string;
  /** Bone at the base of the toes, above the sole by the bind-pose offset. */
  contact: string;
  /** Touchdown time within the gait cycle (0..1). */
  phase: number;
  /** Swing height in metres. */
  lift: number;
}

export interface GaitSpec {
  legs: LegSpec[];
  /** Fraction of the cycle a foot is on the ground. */
  duty: number;
  /** Step frequency (cycles per second) at cruise speed; slower walks take shorter, slower steps. */
  frequency: number;
  cruise: number;
}

interface Leg {
  spec: LegSpec;
  upper: Object3D;
  lower: Object3D;
  end: Object3D;
  contact: Object3D;
  /** Contact point in the animal's frame at rest. */
  restContact: Vector3;
  /** Hand/foot orientation relative to the animal at rest. */
  restEnd: Quaternion;
  restToes: Quaternion;
  sole: Vector3;
  /** Upper plus lower limb length, and toe-to-ankle vector in the bind frame. */
  reach: number;
  ankleOffset: Vector3;
  stanceOffset: number;
  planted: Vector3;
  swingFrom: Vector3;
  swingTo: Vector3;
  swinging: boolean;
  flex: number;
  sink: number;
  softness: number;
  plantedRotation: Quaternion;
  foot: Vector3;
}

const _a = new Vector3();
const _b = new Vector3();
const _c = new Vector3();
const _t = new Vector3();
const _n = new Vector3();
const _v = new Vector3();
const _q = new Quaternion();
const _p = new Quaternion();
const _w = new Quaternion();
const _endWorld = new Quaternion();
const _rotation = new Quaternion();
const _axis = new Vector3();

/** Apply a world-space rotation to a bone (premultiplied in world space). */
function rotateWorld(bone: Object3D, rotation: Quaternion) {
  bone.parent!.getWorldQuaternion(_p).normalize();
  // local' = parent^-1 * R * parent * local
  _w.copy(_p).invert().multiply(rotation).multiply(_p);
  bone.quaternion.premultiply(_w).normalize();
}

/** Set a bone's world orientation. */
function setWorldQuaternion(bone: Object3D, world: Quaternion) {
  bone.parent!.getWorldQuaternion(_p).normalize();
  bone.quaternion.copy(_p.invert().multiply(world)).normalize();
}

export class LegGait {
  private legs: Leg[] = [];
  private cycle = 0;
  /** Pelvis adjustment: how far the body is lowered so every foot target stays within reach. */
  private drop = 0;
  private shift = 0;
  private compression = 0;
  private readonly spec: GaitSpec;

  constructor(model: Object3D, spec: GaitSpec, find: (name: string) => Object3D | null) {
    this.spec = spec;
    model.updateMatrixWorld(true);
    const inverse = new Quaternion();
    model.getWorldQuaternion(inverse).invert();
    for (const legSpec of spec.legs) {
      const [upper, lower, end, contact] = [legSpec.upper, legSpec.lower, legSpec.end, legSpec.contact].map(find);
      if (!upper || !lower || !end || !contact) continue;
      const ankle = end.getWorldPosition(new Vector3());
      const stanceOffset = upper.getWorldPosition(new Vector3()).sub(ankle).applyQuaternion(inverse).z;
      this.legs.push({
        spec: legSpec,
        upper,
        lower,
        end,
        contact,
        restContact: model.worldToLocal(contact.getWorldPosition(new Vector3())),
        reach:
          upper.getWorldPosition(new Vector3()).distanceTo(lower.getWorldPosition(new Vector3())) +
          lower.getWorldPosition(new Vector3()).distanceTo(end.getWorldPosition(new Vector3())),
        ankleOffset: ankle.sub(contact.getWorldPosition(new Vector3())).applyQuaternion(inverse),
        stanceOffset,
        restEnd: inverse.clone().multiply(end.getWorldQuaternion(new Quaternion())),
        restToes: contact.quaternion.clone(),
        sole: new Vector3(),
        planted: new Vector3(),
        swingFrom: new Vector3(),
        swingTo: new Vector3(),
        swinging: false,
        flex: 0, sink: 0, softness: 0, plantedRotation: new Quaternion(),
        foot: new Vector3(),
      });
    }
  }

  get ready() {
    return this.legs.length === this.spec.legs.length;
  }

  get contacts() {
    return this.legs.map((leg) => leg.sole);
  }

  get landings() {
    return this.legs.map((leg) => leg.planted);
  }

  get phase() {
    return this.cycle * Math.PI * 2;
  }

  private plant(leg: Leg, body: Object3D) {
    const { x, z } = leg.planted;
    const wet = MathUtils.smoothstep(WATER_LEVEL + 0.26 - terrainHeight(x, z), 0, 0.28);
    leg.softness = Math.max(wet, mudMask(x, z));
    leg.sink = 0;
    body.getWorldQuaternion(leg.plantedRotation);
  }

  /** Where a foot would land: under its rest position, advanced by half a stance step. */
  private landing(leg: Leg, body: Object3D, step: number, target: Vector3) {
    target.copy(leg.restContact);
    if (this.legs.length === 2) target.x *= 0.61;
    // Centre the ankle's stance arc under the shoulder/hip, not under the toes.
    else target.z += leg.stanceOffset * 0.88;
    target.z += step * 0.5;
    body.localToWorld(target);
    target.y = terrainHeight(target.x, target.z) + leg.restContact.y;
    return target;
  }

  private stepLength(speed: number) {
    const { cruise, frequency, duty } = this.spec;
    const f = frequency * (0.6 + 0.4 * Math.min(speed / cruise, 1.3));
    return { f, step: (speed * duty) / f };
  }

  /** Place every foot as if the animal had been walking (call once the body is positioned). */
  reset(body: Object3D, speed: number, cycle: number) {
    this.cycle = cycle;
    if (this.legs.length === 4) this.drop = this.stanceReserve(Math.min(1, speed / this.spec.cruise));
    const { step, f } = this.stepLength(speed);
    for (const leg of this.legs) {
      const phase = (this.cycle + 1 - leg.spec.phase) % 1;
      const along = step * 0.5 - phase * speed / f;
      this.landing(leg, body, 2 * along, leg.planted);
      this.plant(leg, body);
      leg.foot.copy(leg.planted);
      leg.sole.copy(leg.foot);
      leg.sole.y -= leg.restContact.y;
      leg.swinging = speed > 0.06 && phase >= this.spec.duty;
      if (leg.swinging) {
        leg.swingFrom.copy(leg.planted);
        this.landing(leg, body, step, leg.swingTo);
      }
    }
  }

  private stanceReserve(moving: number) {
    return 0.065 + 0.065 * moving;
  }

  /**
   * Advance the gait and pose the legs. `weight` blends the IK pose over the clip pose (0 = clip).
   * Must run after the animation mixer has posed the skeleton for this frame.
   */
  update(body: Object3D, speed: number, dt: number, weight: number, turning = false) {
    if (!this.ready) return;
    const { duty } = this.spec;
    // Turning on the spot steps at a slow-walk rhythm with short steps.
    const stepping = speed > 0.06 || turning;
    const { f, step } = this.stepLength(turning ? Math.max(speed, this.spec.cruise * 0.35) : speed);
    const anySwing = this.legs.some((l) => l.swinging);
    // Keep stepping while moving or turning, and let a lifted foot finish its step when stopping.
    const advance = stepping || anySwing ? f * dt : 0;
    this.cycle = (this.cycle + advance) % 1;

    let load = 0, support = 0, sink = 0;
    for (const leg of this.legs) {
      const phase = (this.cycle + 1 - leg.spec.phase) % 1;
      // When restarting, wait for liftoff rather than teleporting a foot into mid-swing.
      const inSwing = phase >= duty && (leg.swinging || (stepping && phase - advance < duty));
      if (inSwing) {
        if (!leg.swinging) {
          leg.swinging = true;
          leg.swingFrom.copy(leg.foot);
        }
        const s = MathUtils.clamp((phase - duty) / (1 - duty), 0, 1);
        // Predict the body at touchdown. Chasing the moving pivot until the final
        // frame made the toes lurch forward just before taking the load.
        const remaining = (1 - phase) / f;
        this.landing(leg, body, turning && speed < 0.3 ? 0 : step + 2 * speed * remaining, leg.swingTo);
        const e = s * s * (3 - 2 * s);
        leg.foot.lerpVectors(leg.swingFrom, leg.swingTo, e);
        // Ease into contact, with the highest clearance just before mid-swing.
        const arc = 4 * s * (1 - s);
        const depth = Math.max(0, WATER_LEVEL - terrainHeight(leg.foot.x, leg.foot.z));
        const clearance = leg.spec.lift * (0.55 + 0.45 * Math.min(1, speed / this.spec.cruise));
        leg.foot.y += arc * (1.18 - 0.36 * s) * (clearance + Math.min(0.19, depth * 0.85));
        leg.flex = Math.sin(2 * Math.PI * s) * arc * (this.legs.length === 2 ? 0.38 : 0.23);
      } else {
        if (leg.swinging) {
          leg.swinging = false;
          leg.planted.copy(leg.swingTo);
          this.plant(leg, body);
        }
        leg.flex = 0;
        leg.sink = MathUtils.damp(leg.sink, leg.softness * (this.legs.length === 2 ? 0.095 : 0.07), 14, dt);
        leg.foot.copy(leg.planted);
        leg.foot.y -= leg.sink;
        const pressure = stepping ? Math.max(0, Math.sin(Math.PI * phase / duty)) : 1;
        support += pressure * Math.sign(leg.restContact.x);
        load += pressure;
        sink += pressure * leg.sink;
      }
      leg.sole.copy(leg.foot);
      leg.sole.y -= leg.restContact.y;
    }
    // Shift the mass over the loaded feet, without feeding that sway back into stride targets.
    const moving = Math.min(1, speed / this.spec.cruise);
    const biped = this.legs.length === 2;
    this.shift = MathUtils.damp(this.shift, moving * support / Math.max(0.6, load) * (biped ? 0.087 : 0.063), 8, dt);
    const bob = (biped ? 0.036 : 0.012) * Math.cos(2 * this.phase - 0.45) * moving;
    this.compression = MathUtils.damp(this.compression, sink / Math.max(0.6, load) + bob, biped ? 12 : 6, dt);
    body.position.x += Math.cos(body.rotation.y) * this.shift;
    body.position.z -= Math.sin(body.rotation.y) * this.shift;
    body.position.y -= this.compression;
    body.rotation.z -= 0.15 * this.shift;
    if (!biped) body.rotation.x += 0.004 * moving * Math.sin(2 * this.phase - 0.6);
    body.updateMatrixWorld(true);
    // Pelvis adjustment (as in game IK rigs): the clip's body bob can lift the hips beyond the legs'
    // reach, which drags a planted foot. Lower the body just enough that every target is reachable.
    // Reserve reach for the ends of stance. Otherwise every liftoff releases
    // the longest limb's constraint and catapults the trunk back upwards.
    let needed = biped ? 0 : this.stanceReserve(moving);
    for (const leg of this.legs) {
      leg.upper.getWorldPosition(_a);
      if (biped) _t.copy(leg.foot).setY(leg.foot.y + leg.ankleOffset.y);
      else _t.copy(leg.ankleOffset).applyQuaternion(leg.plantedRotation).add(leg.foot);
      needed = Math.max(needed, _a.distanceTo(_t) - leg.reach * 0.97);
    }
    const rate = biped ? (needed > this.drop ? 20 : 4) : (needed > this.drop ? 12 : 1.35);
    this.drop = MathUtils.damp(this.drop, Math.min(needed, 0.4), rate, dt);
    if (this.drop > 0.001) {
      body.position.y -= this.drop;
      body.updateMatrixWorld(true);
    }
    if (weight > 0.001) for (const leg of this.legs) this.solve(leg, body, weight);
  }

  private solve(leg: Leg, body: Object3D, weight: number) {
    const { upper, lower, end, contact } = leg;
    // The walk clip curls the toes independently of the ankle, even during our stance.
    contact.quaternion.copy(leg.restToes);
    const before = weight < 0.999 ? [upper.quaternion.clone(), lower.quaternion.clone(), end.quaternion.clone()] : null;

    // Target for the end bone: the foot target minus the end->contact offset at the rest orientation.
    body.getWorldQuaternion(_q);
    const endWorld = _endWorld.copy(leg.plantedRotation);
    if (leg.swinging) {
      const progress = ((this.cycle + 1 - leg.spec.phase) % 1 - this.spec.duty) / (1 - this.spec.duty);
      endWorld.slerp(_q, progress).multiply(_rotation.setFromAxisAngle(_axis.set(1, 0, 0), leg.flex));
    }
    endWorld.multiply(leg.restEnd);
    setWorldQuaternion(end, endWorld);
    end.getWorldPosition(_c);
    contact.getWorldPosition(_v);
    _t.copy(leg.foot).sub(_v.sub(_c));

    upper.getWorldPosition(_a);
    lower.getWorldPosition(_b);
    end.getWorldPosition(_c);
    const ab = _a.distanceTo(_b);
    const bc = _b.distanceTo(_c);
    const reach = MathUtils.clamp(_a.distanceTo(_t), Math.abs(ab - bc) + 1e-3, ab + bc - 1e-3);

    // Bend the middle joint to the angle that makes the chain the required length.
    const ba = _v.copy(_a).sub(_b).normalize();
    const bcDir = _n.copy(_c).sub(_b).normalize();
    const current = Math.acos(MathUtils.clamp(ba.dot(bcDir), -1, 1));
    const wanted = Math.acos(MathUtils.clamp((ab * ab + bc * bc - reach * reach) / (2 * ab * bc), -1, 1));
    const axis = _axis.crossVectors(ba, bcDir);
    if (axis.lengthSq() < 1e-8) axis.set(1, 0, 0).applyQuaternion(_q);
    axis.normalize();
    rotateWorld(lower, _rotation.setFromAxisAngle(axis, wanted - current));

    // Swing the upper limb so the chain points at the target.
    end.getWorldPosition(_c);
    const from = _v.copy(_c).sub(_a).normalize();
    const to = _n.copy(_t).sub(_a).normalize();
    rotateWorld(upper, _rotation.setFromUnitVectors(from, to));

    // Undo the rotation introduced by the two-bone solve.
    setWorldQuaternion(end, endWorld);

    if (before) {
      upper.quaternion.copy(before[0].slerp(upper.quaternion, weight));
      lower.quaternion.copy(before[1].slerp(lower.quaternion, weight));
      end.quaternion.copy(before[2].slerp(end.quaternion, weight));
    }
  }
}
