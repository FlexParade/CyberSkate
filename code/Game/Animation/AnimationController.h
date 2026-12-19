#pragma once
#include "AnimationState.h"
#include "AnimationClip.h"
#include <array>
#include <string>
#include <vector>

namespace CyberSkate
{
struct ModelMesh;
namespace MotionData
{
struct ClipDef;
}

// Local bone transform (translation, unit quaternion xyzw, scale).
struct BoneTransform
{
    float t[3] = {0.0f, 0.0f, 0.0f};
    float q[4] = {0.0f, 0.0f, 0.0f, 1.0f};
    float s[3] = {1.0f, 1.0f, 1.0f};
};

using Matrix4 = std::array<float, 16>; // column-major (glTF layout)

// Rider animation state machine + skeletal pose evaluation.
// Blend windows follow docs/VISION_AND_SPECS.md (v1.4 JSRF/BRC snappy: 0.06 s rail snap / jump / bail,
// 0.08 s land, 0.12-0.18 s locomotion; BlendTime() reads MotionData::FindTransition when the edge is
// allowed); blend curve shapes come from
// rigging-motion/AnimationClipsData.h (Motion Lead). Skeleton defaults to the canonical rig in
// rigging-motion/rigs/CanonicalSkeleton.h; BindModel() switches to a loaded GLB skin.
class AnimationController
{
  public:
    AnimationController();
    void Update(float dt);
    void SetState(AnimationState state);
    // Same as SetState but plays a specific clip id (e.g. "trick_kickflip", "grind_5050").
    // Unknown ids fall back to ClipName(state). Switching clips inside the same state also blends.
    void SetState(AnimationState state, const char* clipId);
    AnimationState GetState();
    AnimationState GetPreviousState() const;
    float GetBlend() const;       // linear blend progress: 0 = previous pose, 1 = current pose
    float GetBlendWeight() const; // eased weight actually applied to the pose (transition curve)
    float GetStateTime() const;   // seconds in current state
    static float BlendTime(AnimationState from, AnimationState to);
    static const char* ClipName(AnimationState state);

    // ---- skeleton binding ----
    void BindCanonicalSkeleton();                         // Rig::kBones + Rig::kSockets (default)
    bool BindModel(const ModelMesh& mesh, int skin = 0);  // skin joints, inverse binds, socket nodes
    bool IsModelBound() const { return modelBound; }
    int BoneCount() const { return (int)bones.size(); }
    const std::string& BoneName(int bone) const { return bones[bone].name; }
    int BoneParent(int bone) const { return bones[bone].parent; }
    int BoneCanonical(int bone) const { return bones[bone].canonical; }
    int FindBone(const std::string& name) const;

    // ---- pose output (valid after Update / BindXXX) ----
    const AnimationClip& GetClip() const { return currentClip; }
    const char* ActiveClipId() const;
    const char* PreviousClipId() const;
    float ActiveClipTime() const { return activeTime; }
    const std::vector<BoneTransform>& LocalPose() const { return pose; }
    const std::vector<Matrix4>& BoneWorldMatrices() const { return world; }  // model space
    const std::vector<Matrix4>& SkinningMatrices() const { return palette; } // world * inverseBind
    int SocketCount() const { return (int)sockets.size(); }
    const std::string& SocketName(int socket) const { return sockets[socket].name; }
    bool GetSocketWorld(const std::string& name, float out[16]) const;
    const BoneTransform& BoardOffset() const { return board; } // board channels, canonical space

  private:
    struct RigBone
    {
        std::string name;
        int parent = -1;
        int canonical = -1;
        BoneTransform rest;
        Matrix4 base;        // fixed parent-space transform for root joints (non-joint ancestors)
        Matrix4 inverseBind;
    };
    struct RigSocket
    {
        std::string name;
        int bone = -1;
        Matrix4 local;
        bool board = false;
    };

    void Transition(AnimationState state, const MotionData::ClipDef* clip);
    void SampleInto(const MotionData::ClipDef* clip, float time, std::vector<BoneTransform>& out,
                    BoneTransform& boardOut);
    void FinishBind();
    void EvaluatePose();

    AnimationState currentState;
    AnimationState previousState = AnimationState::Idle;
    AnimationClip currentClip;
    float blend = 1.0f;
    float blendDuration = 0.0f;
    float blendWeight = 1.0f;
    int blendCurve = 1;
    float stateTime = 0.0f;

    const MotionData::ClipDef* activeClip = nullptr;
    const MotionData::ClipDef* previousClip = nullptr;
    float activeTime = 0.0f;
    float previousTime = 0.0f;
    bool previousFrozen = false; // previous source is a frozen snapshot (re-target mid-blend)

    bool modelBound = false;
    std::vector<RigBone> bones;
    std::vector<int> order;                 // parents before children
    std::array<int, 24> canonicalToBone{};  // Rig::kBones index -> bones[] index (-1 = absent)
    std::vector<RigSocket> sockets;
    std::vector<BoneTransform> pose, scratchA, scratchB, frozen;
    BoneTransform board, boardA, boardB, boardFrozen;
    std::vector<Matrix4> world, palette;
};
} // namespace CyberSkate
