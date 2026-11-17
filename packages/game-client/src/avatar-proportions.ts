import type { AnimationClip, Object3D } from "three/webgpu";

const ARM_LENGTH_SCALE = 0.72;

function armScaleMultiplier(name: string): number {
  const boneName = name.replace(":", "");
  if (boneName === "mixamorigLeftArm" || boneName === "mixamorigRightArm") {
    return ARM_LENGTH_SCALE;
  }
  // Cancel the inherited arm scale at the wrist so fingers keep their size.
  if (boneName === "mixamorigLeftHand" || boneName === "mixamorigRightHand") {
    return 1 / ARM_LENGTH_SCALE;
  }
  return 1;
}

/** Shorten the imported rig, including scale keys that would otherwise restore its original proportions. */
export function prepareAvatarArmProportions(
  scene: Object3D,
  animations: readonly AnimationClip[],
): AnimationClip[] {
  if (!scene.userData.shorterArmsApplied) {
    scene.traverse((bone) => {
      bone.scale.multiplyScalar(armScaleMultiplier(bone.name));
    });
    scene.userData.shorterArmsApplied = true;
  }

  return animations.map((animation) => {
    const clip = animation.clone();
    for (const track of clip.tracks) {
      if (!track.name.endsWith(".scale")) continue;
      const factor = armScaleMultiplier(track.name.slice(0, -6));
      if (factor === 1) continue;
      for (let i = 0; i < track.values.length; i++) {
        track.values[i] = track.values[i]! * factor;
      }
    }
    return clip;
  });
}
