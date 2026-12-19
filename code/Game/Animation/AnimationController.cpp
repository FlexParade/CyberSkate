#include "AnimationController.h"
#include "../../Engine/Assets/ModelMesh.h"
// Pod 4 data (paths relative to this file so CMake and the Makefile need no extra include dirs).
#include "../../../rigging-motion/rigs/CanonicalSkeleton.h"
#if __has_include("../../../rigging-motion/AnimationClipsData.h")
#include "../../../rigging-motion/AnimationClipsData.h"
#else
// Fallback when Motion Lead's generated header is absent: a single rest-pose clip so the
// controller still produces a valid skeleton / palette / sockets.
#include <cmath>
#include <cstring>
namespace CyberSkate
{
namespace MotionData
{
constexpr int kChannelCount = 40;
struct PoseKey
{
    float t;
    float v[kChannelCount];
};
struct ClipDef
{
    const char* id;
    const char* state;
    float duration;
    bool looping;
    int keyCount;
    const PoseKey* keys;
};
enum class CurveType : int { Smoothstep, Smootherstep, SCurve, CubicHermite, EaseOutExpo, CriticalSpring };
struct TransitionDef
{
    CurveType curve;
    bool allowed = false;
    float blendTime = 0.0f;
};
inline constexpr PoseKey kRestKeys[] = {{0.0f, {0.9f, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
                                                0,    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.09f, 0, 0, 0, 0, 0, 0}},
                                        {1.0f, {0.9f, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
                                                0,    0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.09f, 0, 0, 0, 0, 0, 0}}};
inline constexpr ClipDef kRestClip = {"rest", "idle", 1.0f, true, 2, kRestKeys};
inline const ClipDef* FindClip(const char*) { return &kRestClip; }
inline const TransitionDef* FindTransition(const char*, const char*) { return nullptr; }
inline float EvaluateCurve(CurveType, float x)
{
    const float t = x <= 0.0f ? 0.0f : (x >= 1.0f ? 1.0f : x);
    return t * t * t * (t * (t * 6.0f - 15.0f) + 10.0f);
}
} // namespace MotionData
} // namespace CyberSkate
#endif
#include <algorithm>
#include <cmath>
#include <cstring>

namespace CyberSkate
{
static_assert(Rig::kBoneCount == 24, "AnimationController::canonicalToBone sized for the 24-bone canonical rig");
static_assert(MotionData::kChannelCount == 40, "channel layout changed: update ApplyChannels()");

namespace
{
constexpr Matrix4 kIdentity = {1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1};
// rider.ts (WebDemo) hip height the motion clips are authored around (skeleton-spec.json demoMapping).
constexpr float kDemoHipBaseline = 0.9f;
// rider.ts board rest height (board at local (0, 0.09, 0.06)); socket_board already carries the 0.06.
constexpr float kDemoBoardRestY = 0.09f;

void Mul(const Matrix4& a, const Matrix4& b, Matrix4& out)
{
    Matrix4 r;
    for (int c = 0; c < 4; c++)
        for (int row = 0; row < 4; row++)
            r[c * 4 + row] = a[row] * b[c * 4] + a[4 + row] * b[c * 4 + 1] + a[8 + row] * b[c * 4 + 2] +
                             a[12 + row] * b[c * 4 + 3];
    out = r;
}

Matrix4 FromTrs(const BoneTransform& x)
{
    const float qx = x.q[0], qy = x.q[1], qz = x.q[2], qw = x.q[3];
    Matrix4 m;
    m[0] = (1 - 2 * (qy * qy + qz * qz)) * x.s[0];
    m[1] = (2 * (qx * qy + qw * qz)) * x.s[0];
    m[2] = (2 * (qx * qz - qw * qy)) * x.s[0];
    m[3] = 0;
    m[4] = (2 * (qx * qy - qw * qz)) * x.s[1];
    m[5] = (1 - 2 * (qx * qx + qz * qz)) * x.s[1];
    m[6] = (2 * (qy * qz + qw * qx)) * x.s[1];
    m[7] = 0;
    m[8] = (2 * (qx * qz + qw * qy)) * x.s[2];
    m[9] = (2 * (qy * qz - qw * qx)) * x.s[2];
    m[10] = (1 - 2 * (qx * qx + qy * qy)) * x.s[2];
    m[11] = 0;
    m[12] = x.t[0];
    m[13] = x.t[1];
    m[14] = x.t[2];
    m[15] = 1;
    return m;
}

// General affine inverse (upper 3x3 + translation).
Matrix4 InverseAffine(const Matrix4& m)
{
    const float a00 = m[0], a01 = m[4], a02 = m[8], a10 = m[1], a11 = m[5], a12 = m[9], a20 = m[2], a21 = m[6],
                a22 = m[10];
    const float c00 = a11 * a22 - a12 * a21, c01 = a02 * a21 - a01 * a22, c02 = a01 * a12 - a02 * a11;
    const float c10 = a12 * a20 - a10 * a22, c11 = a00 * a22 - a02 * a20, c12 = a02 * a10 - a00 * a12;
    const float c20 = a10 * a21 - a11 * a20, c21 = a01 * a20 - a00 * a21, c22 = a00 * a11 - a01 * a10;
    const float det = a00 * c00 + a01 * c10 + a02 * c20;
    if (std::fabs(det) < 1.0e-12f)
        return kIdentity;
    const float inv = 1.0f / det;
    Matrix4 r = kIdentity;
    r[0] = c00 * inv;
    r[4] = c01 * inv;
    r[8] = c02 * inv;
    r[1] = c10 * inv;
    r[5] = c11 * inv;
    r[9] = c12 * inv;
    r[2] = c20 * inv;
    r[6] = c21 * inv;
    r[10] = c22 * inv;
    r[12] = -(r[0] * m[12] + r[4] * m[13] + r[8] * m[14]);
    r[13] = -(r[1] * m[12] + r[5] * m[13] + r[9] * m[14]);
    r[14] = -(r[2] * m[12] + r[6] * m[13] + r[10] * m[14]);
    return r;
}

void QuatMul(const float a[4], const float b[4], float out[4])
{
    const float x = a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1];
    const float y = a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0];
    const float z = a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3];
    const float w = a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2];
    out[0] = x;
    out[1] = y;
    out[2] = z;
    out[3] = w;
}

void Normalize(float q[4])
{
    const float len = std::sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2] + q[3] * q[3]);
    if (len < 1.0e-8f)
    {
        q[0] = q[1] = q[2] = 0.0f;
        q[3] = 1.0f;
        return;
    }
    for (int i = 0; i < 4; i++)
        q[i] /= len;
}

// Three.js Euler order XYZ -> quaternion (matches rider.ts / rig-fk.ts).
void QuatFromEulerXYZ(float x, float y, float z, float out[4])
{
    const float c1 = std::cos(x * 0.5f), c2 = std::cos(y * 0.5f), c3 = std::cos(z * 0.5f);
    const float s1 = std::sin(x * 0.5f), s2 = std::sin(y * 0.5f), s3 = std::sin(z * 0.5f);
    out[0] = s1 * c2 * c3 + c1 * s2 * s3;
    out[1] = c1 * s2 * c3 - s1 * c2 * s3;
    out[2] = c1 * c2 * s3 + s1 * s2 * c3;
    out[3] = c1 * c2 * c3 - s1 * s2 * s3;
}

// Shortest-path slerp (falls back to nlerp for nearly parallel quaternions).
void Slerp(const float a[4], const float b[4], float t, float out[4])
{
    float bb[4] = {b[0], b[1], b[2], b[3]};
    float cosom = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    if (cosom < 0.0f)
    {
        cosom = -cosom;
        for (float& v : bb)
            v = -v;
    }
    float k0 = 1.0f - t, k1 = t;
    if (cosom < 0.9995f)
    {
        const float omega = std::acos(std::min(cosom, 1.0f));
        const float sinom = std::sin(omega);
        k0 = std::sin((1.0f - t) * omega) / sinom;
        k1 = std::sin(t * omega) / sinom;
    }
    for (int i = 0; i < 4; i++)
        out[i] = k0 * a[i] + k1 * bb[i];
    Normalize(out);
}

void Lerp(const BoneTransform& a, const BoneTransform& b, float t, BoneTransform& out)
{
    for (int i = 0; i < 3; i++)
    {
        out.t[i] = a.t[i] + (b.t[i] - a.t[i]) * t;
        out.s[i] = a.s[i] + (b.s[i] - a.s[i]) * t;
    }
    float q[4];
    Slerp(a.q, b.q, t, q);
    std::memcpy(out.q, q, sizeof(q));
}

// Demo (+Z-facing rider.ts) Euler -> canonical (-Z-facing) Euler: (x, y, z) -> (-x, y, -z).
void DemoRotation(const BoneTransform& rest, float x, float y, float z, BoneTransform& out)
{
    float delta[4];
    QuatFromEulerXYZ(-x, y, -z, delta);
    QuatMul(rest.q, delta, out.q);
    Normalize(out.q);
}

int ChannelBase(int canonical)
{
    // Channel layout from AnimationClipsData.h kChannelNames, demo L/R swapped to canonical sides.
    switch (canonical)
    {
    case 1: return 1;   // hips  <- hip.xyz
    case 2: return 4;   // chest <- chest.xyz
    case 3: return 7;   // head  <- head.xyz
    case 7: return 10;  // armR  <- demo armL
    case 4: return 13;  // armL  <- demo armR
    case 8: return 16;  // forearmR <- demo foreL
    case 5: return 19;  // forearmL <- demo foreR
    case 13: return 22; // thighR <- demo thighL
    case 10: return 25; // thighL <- demo thighR
    default: return -1;
    }
}
} // namespace

AnimationController::AnimationController()
{
    currentState = AnimationState::Idle;
    BindCanonicalSkeleton();
}

// Motion-matrix state (rigging-motion/AnimationClipsData.h kStates) that represents an AnimationState.
static const char* MotionStateName(AnimationState state)
{
    switch (state)
    {
    case AnimationState::Idle: return "idle";
    case AnimationState::Walk: return "walk";
    case AnimationState::Run: return "push";
    case AnimationState::Skate: return "coast";
    case AnimationState::Jump: return "jump";
    case AnimationState::Fall: return "fall";
    case AnimationState::Land: return "land";
    case AnimationState::Grind: return "grind";
    case AnimationState::Trick: return "trick";
    case AnimationState::Spray: return "spray";
    case AnimationState::Bail: return "crash";
    case AnimationState::Manual: return "manual";
    case AnimationState::WallRide: return "wall";
    case AnimationState::Powerslide: return "powerslide";
    case AnimationState::BikeRide: return "bike_ride";
    case AnimationState::BikeAir: return "bike_air";
    }
    return "idle";
}

float AnimationController::BlendTime(AnimationState from, AnimationState to)
{
    // Motion Lead's blend matrix is the source of truth when it allows the edge: 0.06 s rail snap /
    // jump / bunny-hop, 0.08 s land, 0.12-0.18 s cruise / turn / manual (locked values never auto-extend).
    if (from != to)
        if (const MotionData::TransitionDef* tr = MotionData::FindTransition(MotionStateName(from), MotionStateName(to)))
            if (tr->allowed && tr->blendTime > 0.0f)
                return tr->blendTime;
    if (to == AnimationState::Bail)
        return 0.06f; // snap into crash_tumble
    if (from == AnimationState::Bail)
        return 0.35f; // recover
    if (to == AnimationState::Land)
        return 0.08f; // locked landing compression (rigging-motion/blend-curves.ts)
    if (to == AnimationState::Grind)
        return 0.06f; // locked rail snap
    if (to == AnimationState::Jump)
        return 0.06f; // locked pop (matrix: coast/idle -> jump 0.06 s)
    if (to == AnimationState::Trick)
        return 0.10f;
    if (from == AnimationState::Grind || from == AnimationState::Trick)
        return 0.12f;
    if (to == AnimationState::Spray)
        return 0.20f;
    return 0.18f; // locomotion cross-fades
}

const char* AnimationController::ClipName(AnimationState state)
{
    switch (state)
    {
    case AnimationState::Idle: return "idle";
    case AnimationState::Walk: return "walk";
    case AnimationState::Run: return "push";
    case AnimationState::Skate: return "coast";
    case AnimationState::Jump: return "jump";
    case AnimationState::Fall: return "fall";
    case AnimationState::Land: return "land_soft";
    case AnimationState::Grind: return "grind_snap";
    case AnimationState::Trick: return "jump"; // + additive trick layer (TrickDef::clip)
    case AnimationState::Spray: return "spray";
    case AnimationState::Bail: return "crash_tumble";
    case AnimationState::Manual: return "manual_tail";
    case AnimationState::WallRide: return "wall_right";
    case AnimationState::Powerslide: return "powerslide";
    case AnimationState::BikeRide: return "bike_ride";
    case AnimationState::BikeAir: return "bike_air";
    }
    return "idle";
}

// ------------------------------------------------------------------ binding ---
void AnimationController::BindCanonicalSkeleton()
{
    modelBound = false;
    bones.clear();
    sockets.clear();
    for (int i = 0; i < Rig::kBoneCount; i++)
    {
        RigBone bone;
        bone.name = Rig::kBones[i].name;
        bone.parent = Rig::kBones[i].parent;
        bone.canonical = i;
        std::memcpy(bone.rest.t, Rig::kBones[i].t, sizeof(bone.rest.t));
        std::memcpy(bone.rest.q, Rig::kBones[i].q, sizeof(bone.rest.q));
        bone.base = kIdentity;
        bones.push_back(bone);
    }
    // Inverse bind = inverse(rest world).
    std::vector<Matrix4> rest(bones.size());
    for (int i = 0; i < (int)bones.size(); i++)
    {
        const Matrix4 local = FromTrs(bones[i].rest);
        if (bones[i].parent < 0)
            rest[i] = local;
        else
            Mul(rest[bones[i].parent], local, rest[i]);
        bones[i].inverseBind = InverseAffine(rest[i]);
    }
    for (const Rig::SocketDef& def : Rig::kSockets)
    {
        RigSocket socket;
        socket.name = def.name;
        socket.bone = def.bone;
        BoneTransform x;
        std::memcpy(x.t, def.t, sizeof(x.t));
        std::memcpy(x.q, def.q, sizeof(x.q));
        socket.local = FromTrs(x);
        socket.board = socket.name == "socket_board";
        sockets.push_back(socket);
    }
    FinishBind();
}

bool AnimationController::BindModel(const ModelMesh& mesh, int skin)
{
    if (skin < 0 || skin >= (int)mesh.skins.size())
        return false;
    const ModelSkin& source = mesh.skins[skin];
    const int count = (int)source.joints.size();
    if (count == 0 || (int)source.inverseBind.size() != count || (int)source.jointParents.size() != count)
        return false;
    std::vector<RigBone> next(count);
    std::vector<int> nodeToBone(mesh.nodes.size(), -1);
    for (int j = 0; j < count; j++)
    {
        const ModelNode& node = mesh.nodes[source.joints[j]];
        RigBone& bone = next[j];
        bone.name = node.name;
        bone.parent = source.jointParents[j];
        bone.canonical = j < (int)source.canonicalBones.size() ? source.canonicalBones[j] : -1;
        std::memcpy(bone.rest.t, node.translation, sizeof(bone.rest.t));
        std::memcpy(bone.rest.q, node.rotation, sizeof(bone.rest.q));
        std::memcpy(bone.rest.s, node.scale, sizeof(bone.rest.s));
        bone.base = kIdentity;
        if (bone.parent < 0 && node.parent >= 0)
            std::memcpy(bone.base.data(), mesh.nodes[node.parent].world, sizeof(float) * 16);
        std::memcpy(bone.inverseBind.data(), source.inverseBind[j].data(), sizeof(float) * 16);
        nodeToBone[source.joints[j]] = j;
    }
    // A canonical bone may only be claimed once (first joint wins).
    for (int j = 0; j < count; j++)
        for (int k = 0; k < j; k++)
            if (next[j].canonical >= 0 && next[k].canonical == next[j].canonical)
                next[j].canonical = -1;
    bones = std::move(next);
    sockets.clear();
    for (const ModelSocket& s : mesh.sockets)
    {
        if (s.parentNode < 0 || s.parentNode >= (int)nodeToBone.size() || nodeToBone[s.parentNode] < 0)
            continue;
        RigSocket socket;
        socket.name = s.name;
        socket.bone = nodeToBone[s.parentNode];
        BoneTransform x;
        std::memcpy(x.t, s.translation, sizeof(x.t));
        std::memcpy(x.q, s.rotation, sizeof(x.q));
        socket.local = FromTrs(x);
        socket.board = socket.name == "socket_board";
        sockets.push_back(socket);
    }
    modelBound = true;
    FinishBind();
    return true;
}

void AnimationController::FinishBind()
{
    const int count = (int)bones.size();
    canonicalToBone.fill(-1);
    for (int i = 0; i < count; i++)
        if (bones[i].canonical >= 0 && bones[i].canonical < (int)canonicalToBone.size())
            canonicalToBone[bones[i].canonical] = i;
    // Evaluation order: parents before children (glTF joint lists need not be sorted).
    order.clear();
    std::vector<char> placed(count, 0);
    for (int pass = 0; pass < count && (int)order.size() < count; pass++)
        for (int i = 0; i < count; i++)
            if (!placed[i] && (bones[i].parent < 0 || placed[bones[i].parent]))
            {
                placed[i] = 1;
                order.push_back(i);
            }
    for (int i = 0; i < count; i++) // cycles (invalid input): evaluate as roots
        if (!placed[i])
        {
            bones[i].parent = -1;
            order.push_back(i);
        }
    pose.assign(count, BoneTransform());
    scratchA.assign(count, BoneTransform());
    scratchB.assign(count, BoneTransform());
    frozen.assign(count, BoneTransform());
    world.assign(count, kIdentity);
    palette.assign(count, kIdentity);
    if (activeClip == nullptr)
    {
        activeClip = MotionData::FindClip(ClipName(currentState));
        activeTime = stateTime;
    }
    currentClip = AnimationClip{ActiveClipId(), activeClip ? activeClip->duration : 0.0f,
                                activeClip ? activeClip->looping : true};
    previousFrozen = false;
    SampleInto(activeClip, activeTime, pose, board);
    EvaluatePose();
}

int AnimationController::FindBone(const std::string& name) const
{
    for (int i = 0; i < (int)bones.size(); i++)
        if (bones[i].name == name)
            return i;
    return -1;
}

const char* AnimationController::ActiveClipId() const
{
    return activeClip ? activeClip->id : ClipName(currentState);
}

const char* AnimationController::PreviousClipId() const
{
    return previousClip ? previousClip->id : ClipName(previousState);
}

// ----------------------------------------------------------------- sampling ---
// Key-pair interpolation: linear translation/scale + shortest-path slerp rotation between the two
// keyframes that bracket `time` (loops wrap, one-shots clamp to the last key).
void AnimationController::SampleInto(const MotionData::ClipDef* clip, float time, std::vector<BoneTransform>& out,
                                     BoneTransform& boardOut)
{
    const int count = (int)bones.size();
    for (int i = 0; i < count; i++)
        out[i] = bones[i].rest;
    boardOut = BoneTransform();
    if (clip == nullptr || clip->keyCount <= 0 || clip->keys == nullptr)
        return;
    float t = time;
    const float duration = clip->duration > 1.0e-5f ? clip->duration : 1.0e-5f;
    if (clip->looping)
        t = std::fmod(std::fmod(t, duration) + duration, duration);
    else
        t = std::clamp(t, 0.0f, duration);
    int k0 = 0;
    while (k0 + 1 < clip->keyCount && clip->keys[k0 + 1].t <= t)
        k0++;
    const int k1 = std::min(k0 + 1, clip->keyCount - 1);
    const float span = clip->keys[k1].t - clip->keys[k0].t;
    const float u = (k1 == k0 || span <= 1.0e-6f) ? 0.0f : std::clamp((t - clip->keys[k0].t) / span, 0.0f, 1.0f);

    // Convert both keys to bone transforms, then interpolate per bone.
    auto apply = [&](const float* v, std::vector<BoneTransform>& dst, BoneTransform& boardDst) {
        for (int c = 0; c < Rig::kBoneCount; c++)
        {
            const int b = canonicalToBone[c];
            if (b < 0)
                continue;
            const BoneTransform& rest = bones[b].rest;
            BoneTransform& x = dst[b];
            x = rest;
            const int base = ChannelBase(c);
            if (base >= 0)
                DemoRotation(rest, v[base], v[base + 1], v[base + 2], x);
            if (c == 1)
                x.t[1] = rest.t[1] + (v[0] - kDemoHipBaseline); // hipY body bob (in place, no root motion)
            if (c == 0)
                DemoRotation(rest, v[34], v[35], v[36], x); // rootRot
            if (c == 14) // shinR <- demo shinL (knee hinge on X)
                DemoRotation(rest, v[28], 0.0f, 0.0f, x);
            if (c == 11) // shinL <- demo shinR
                DemoRotation(rest, v[29], 0.0f, 0.0f, x);
            if (c == 15) // shoeR <- demo shoeL counter-rotation (rig-fk.ts footFK)
                DemoRotation(rest, -(v[22] + v[28]), 0.0f, -v[24] * 0.6f, x);
            if (c == 12) // shoeL <- demo shoeR
                DemoRotation(rest, -(v[25] + v[29]), 0.0f, -v[27] * 0.6f, x);
        }
        // Board channels (board euler, boardY, boardOff) -> offset relative to socket_board.
        boardDst = BoneTransform();
        boardDst.t[0] = -v[37];
        boardDst.t[1] = (v[33] - kDemoBoardRestY) + v[38];
        boardDst.t[2] = -v[39];
        QuatFromEulerXYZ(-v[30], v[31], -v[32], boardDst.q);
    };
    apply(clip->keys[k0].v, out, boardOut);
    if (k1 == k0 || u <= 0.0f)
        return;
    BoneTransform boardNext;
    apply(clip->keys[k1].v, scratchB, boardNext);
    for (int c = 0; c < Rig::kBoneCount; c++)
    {
        const int b = canonicalToBone[c];
        if (b >= 0)
            Lerp(out[b], scratchB[b], u, out[b]);
    }
    Lerp(boardOut, boardNext, u, boardOut);
}

// ------------------------------------------------------------- FK + palette ---
void AnimationController::EvaluatePose()
{
    for (int i : order)
    {
        const Matrix4 local = FromTrs(pose[i]);
        const int parent = bones[i].parent;
        if (parent < 0)
            Mul(bones[i].base, local, world[i]);
        else
            Mul(world[parent], local, world[i]);
        Mul(world[i], bones[i].inverseBind, palette[i]);
    }
}

bool AnimationController::GetSocketWorld(const std::string& name, float out[16]) const
{
    for (const RigSocket& socket : sockets)
    {
        if (socket.name != name || socket.bone < 0 || socket.bone >= (int)world.size())
            continue;
        Matrix4 m;
        Mul(world[socket.bone], socket.local, m);
        if (socket.board)
            Mul(m, FromTrs(board), m); // board follows kickflips / ollie pop / grind offsets
        std::memcpy(out, m.data(), sizeof(float) * 16);
        return true;
    }
    return false;
}

// ------------------------------------------------------------ state machine ---
void AnimationController::Update(float dt)
{
    if (!(dt > 0.0f))
        dt = 0.0f;
    stateTime += dt;
    activeTime += dt;
    previousTime += dt;
    if (blend < 1.0f)
    {
        blend = blendDuration > 0.0f ? blend + dt / blendDuration : 1.0f;
        if (blend > 1.0f)
            blend = 1.0f;
    }
    blendWeight = MotionData::EvaluateCurve(static_cast<MotionData::CurveType>(blendCurve), blend);

    SampleInto(activeClip, activeTime, pose, board);
    if (blendWeight < 1.0f)
    {
        if (previousFrozen)
        {
            scratchA = frozen;
            boardA = boardFrozen;
        }
        else
        {
            SampleInto(previousClip, previousTime, scratchA, boardA);
        }
        for (int i = 0; i < (int)pose.size(); i++)
            Lerp(scratchA[i], pose[i], blendWeight, pose[i]);
        Lerp(boardA, board, blendWeight, board);
    }
    EvaluatePose();
}

void AnimationController::Transition(AnimationState state, const MotionData::ClipDef* clip)
{
    if (clip == nullptr)
        clip = MotionData::FindClip(ClipName(state));
    if (state == currentState && clip == activeClip)
        return;
    // Mid-blend re-target: freeze the pose on screen so the new blend starts from it (no pop).
    previousFrozen = blendWeight < 1.0f;
    if (previousFrozen)
    {
        frozen = pose;
        boardFrozen = board;
    }
    previousClip = activeClip;
    previousTime = activeTime;
    previousState = currentState;
    blendDuration = BlendTime(currentState, state);
    // Curve shape from Motion Lead's transition matrix (critical spring for snaps, S-curve for loco).
    blendCurve = static_cast<int>(MotionData::CurveType::Smootherstep);
    if (previousClip != nullptr && clip != nullptr)
        if (const MotionData::TransitionDef* tr = MotionData::FindTransition(previousClip->state, clip->state))
            blendCurve = static_cast<int>(tr->curve);
    blend = 0.0f;
    blendWeight = 0.0f;
    if (state != currentState)
        stateTime = 0.0f;
    currentState = state;
    activeClip = clip;
    activeTime = 0.0f;
    currentClip = AnimationClip{ActiveClipId(), clip ? clip->duration : 0.0f, clip ? clip->looping : true};
}

void AnimationController::SetState(AnimationState state)
{
    if (state == currentState)
        return;
    Transition(state, nullptr);
}

void AnimationController::SetState(AnimationState state, const char* clipId)
{
    Transition(state, clipId != nullptr ? MotionData::FindClip(clipId) : nullptr);
}

AnimationState AnimationController::GetState()
{
    return currentState;
}

AnimationState AnimationController::GetPreviousState() const
{
    return previousState;
}

float AnimationController::GetBlend() const
{
    return blend;
}

float AnimationController::GetBlendWeight() const
{
    return blendWeight;
}

float AnimationController::GetStateTime() const
{
    return stateTime;
}
} // namespace CyberSkate
