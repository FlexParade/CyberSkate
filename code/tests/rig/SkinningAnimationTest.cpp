// Skeletal skinning + animation test (Pod 4 Rigging & Skeleton Lead, cross-help for Pod 1).
// 1) ModelLoader parses JOINTS_0 / WEIGHTS_0 / skins / inverse bind matrices / sockets from the real
//    generated rigs in rigging-motion/rigs/ and a synthetic UNSIGNED_SHORT/UNSIGNED_BYTE skinned GLB.
// 2) AnimationController::Update advances clips, blends across JSRF/BRC snappy windows, and produces
//    finite bone / skinning matrices and socket world transforms.
#include "Engine/Assets/AssetPaths.h"
#include "Engine/Assets/ModelLoader.h"
#include "Game/Animation/AnimationController.h"
#include "../../../rigging-motion/rigs/CanonicalSkeleton.h"
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <string>
#include <vector>

using namespace CyberSkate;

static int failures = 0;
static int checks = 0;
#define CHECK(cond)                                                                                         \
    do                                                                                                      \
    {                                                                                                       \
        checks++;                                                                                           \
        if (!(cond))                                                                                        \
        {                                                                                                   \
            std::printf("FAIL %s:%d  %s\n", __FILE__, __LINE__, #cond);                                     \
            failures++;                                                                                     \
        }                                                                                                   \
    } while (0)

static void Mul(const float* a, const float* b, float* out)
{
    float r[16];
    for (int c = 0; c < 4; c++)
        for (int row = 0; row < 4; row++)
            r[c * 4 + row] = a[row] * b[c * 4] + a[4 + row] * b[c * 4 + 1] + a[8 + row] * b[c * 4 + 2] +
                             a[12 + row] * b[c * 4 + 3];
    std::memcpy(out, r, sizeof(r));
}

static bool Finite(const float* m, int n = 16)
{
    for (int i = 0; i < n; i++)
        if (!std::isfinite(m[i]))
            return false;
    return true;
}

static bool NearIdentity(const float* m, float eps)
{
    for (int i = 0; i < 16; i++)
        if (std::fabs(m[i] - ((i % 5 == 0) ? 1.0f : 0.0f)) > eps)
            return false;
    return true;
}

static float Dist(const float* a, const float* b)
{
    return std::sqrt((a[12] - b[12]) * (a[12] - b[12]) + (a[13] - b[13]) * (a[13] - b[13]) +
                     (a[14] - b[14]) * (a[14] - b[14]));
}

static void put32(std::vector<std::uint8_t>& v, std::uint32_t x)
{
    for (int i = 0; i < 4; i++)
        v.push_back((x >> (8 * i)) & 255);
}

// Two-joint skinned triangle: JOINTS_0 UNSIGNED_SHORT, WEIGHTS_0 UNSIGNED_BYTE normalized, no socket nodes
// (the loader must synthesize canonical sockets from CanonicalSkeleton.h), mesh node translated (must be
// ignored for skinned meshes per glTF).
static std::string WriteSkinnedGlb(const std::filesystem::path& file)
{
    std::vector<std::uint8_t> bin;
    auto append = [&](const void* data, size_t size) {
        const std::uint8_t* p = static_cast<const std::uint8_t*>(data);
        bin.insert(bin.end(), p, p + size);
        while (bin.size() % 4)
            bin.push_back(0);
    };
    const float pos[9] = {0, 0.8f, 0, 0.1f, 0.8f, 0, 0, 1.0f, 0};
    const std::uint16_t joints[12] = {0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0};
    const std::uint8_t weights[12] = {128, 127, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0};
    const std::uint16_t idx[3] = {0, 1, 2};
    float ibm[32] = {1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -0.82f, 0, 1};
    append(pos, sizeof(pos));        // 0..36
    append(joints, sizeof(joints));  // 36..60
    append(weights, sizeof(weights)); // 60..72
    append(idx, sizeof(idx));        // 72..78 (+2 pad)
    append(ibm, sizeof(ibm));        // 80..208
    std::string json =
        R"({"asset":{"version":"2.0"},"scene":0,"scenes":[{"nodes":[0,2]}],)"
        R"("nodes":[{"name":"root","children":[1]},{"name":"mixamorig:Hips","translation":[0,0.82,0]},)"
        R"({"name":"body","mesh":0,"skin":0,"translation":[5,5,5]}],)"
        R"("skins":[{"joints":[0,1],"inverseBindMatrices":4,"skeleton":0}],)"
        R"("meshes":[{"primitives":[{"attributes":{"POSITION":0,"JOINTS_0":1,"WEIGHTS_0":2},"indices":3}]}],)"
        R"("buffers":[{"byteLength":208}],)"
        R"("bufferViews":[{"buffer":0,"byteOffset":0,"byteLength":36},{"buffer":0,"byteOffset":36,"byteLength":24},)"
        R"({"buffer":0,"byteOffset":60,"byteLength":12},{"buffer":0,"byteOffset":72,"byteLength":6},)"
        R"({"buffer":0,"byteOffset":80,"byteLength":128}],)"
        R"("accessors":[{"bufferView":0,"componentType":5126,"count":3,"type":"VEC3","min":[0,0.8,0],"max":[0.1,1,0]},)"
        R"({"bufferView":1,"componentType":5123,"count":3,"type":"VEC4"},)"
        R"({"bufferView":2,"componentType":5121,"normalized":true,"count":3,"type":"VEC4"},)"
        R"({"bufferView":3,"componentType":5123,"count":3,"type":"SCALAR"},)"
        R"({"bufferView":4,"componentType":5126,"count":2,"type":"MAT4"}]})";
    while (json.size() % 4)
        json.push_back(' ');
    std::vector<std::uint8_t> out;
    put32(out, 0x46546C67);
    put32(out, 2);
    put32(out, (std::uint32_t)(12 + 8 + json.size() + 8 + bin.size()));
    put32(out, (std::uint32_t)json.size());
    put32(out, 0x4E4F534A);
    out.insert(out.end(), json.begin(), json.end());
    put32(out, (std::uint32_t)bin.size());
    put32(out, 0x004E4942);
    out.insert(out.end(), bin.begin(), bin.end());
    std::ofstream(file, std::ios::binary).write((const char*)out.data(), (std::streamsize)out.size());
    return file.string();
}

static void CheckRealRig(const char* path, int expectJoints, float expectBoardZ)
{
    ModelLoader loader;
    CHECK(loader.LoadModel(path));
    const ModelMesh& m = loader.GetModel();
    CHECK(m.valid && m.IsSkinned() && m.skins.size() == 1);
    if (!m.valid || m.skins.empty())
        return;
    const ModelSkin& skin = m.skins[0];
    CHECK((int)skin.joints.size() == expectJoints);
    CHECK(skin.inverseBind.size() == skin.joints.size());
    CHECK(skin.jointParents.size() == skin.joints.size() && skin.jointParents[0] == -1);
    // Canonical mapping: every one of the 24 canonical bones found exactly once, at its canonical name.
    int mapped = 0;
    for (size_t j = 0; j < skin.joints.size(); j++)
    {
        const int c = skin.canonicalBones[j];
        if (c >= 0)
        {
            mapped++;
            CHECK(m.nodes[skin.joints[j]].name == Rig::kBones[c].name);
            const int parent = Rig::kBones[c].parent;
            if (parent >= 0)
                CHECK(skin.jointParents[j] >= 0 && skin.canonicalBones[skin.jointParents[j]] == parent);
        }
    }
    CHECK(mapped == Rig::kBoneCount);
    // Inverse bind matrices invert the rest world matrices.
    for (size_t j = 0; j < skin.joints.size(); j++)
    {
        float product[16];
        Mul(m.nodes[skin.joints[j]].world, skin.inverseBind[j].data(), product);
        CHECK(Finite(skin.inverseBind[j].data()) && NearIdentity(product, 2.0e-4f));
    }
    // JOINTS_0 / WEIGHTS_0 parallel to vertices, normalized, in range.
    int skinnedParts = 0;
    for (const ModelPart& part : m.parts)
    {
        if (part.skin < 0)
            continue;
        skinnedParts++;
        CHECK(part.skinning.size() == part.vertices.size());
        bool ok = true;
        for (const ModelSkinVertex& v : part.skinning)
        {
            float sum = 0.0f;
            for (int k = 0; k < 4; k++)
            {
                sum += v.weights[k];
                if (v.weights[k] > 0.0f && v.joints[k] >= skin.joints.size())
                    ok = false;
            }
            if (std::fabs(sum - 1.0f) > 1.0e-4f)
                ok = false;
        }
        CHECK(ok);
    }
    CHECK(skinnedParts >= 1);
    // Sockets: all 34 shipped as nodes, 14 mandatory present, parents match CanonicalSkeleton.h.
    CHECK(m.sockets.size() == Rig::kSockets.size());
    int mandatory = 0;
    for (const char* name : Rig::kMandatorySockets)
    {
        const ModelSocket* s = m.FindSocket(name);
        CHECK(s != nullptr);
        if (s == nullptr)
            continue;
        mandatory += s->mandatory ? 1 : 0;
        CHECK(!s->synthesized && s->node >= 0 && s->canonicalSocket >= 0);
        CHECK(s->parentNode >= 0 && m.nodes[s->parentNode].canonicalBone == Rig::kSockets[s->canonicalSocket].bone);
        CHECK(Finite(s->world));
    }
    CHECK(mandatory == Rig::kMandatorySocketCount);
    const ModelSocket* board = m.FindSocket("socket_board");
    CHECK(board != nullptr && std::fabs(board->world[14] - expectBoardZ) < 1.0e-4f && std::fabs(board->world[13]) < 1e-5f);
}

static void TestLoader(const std::filesystem::path& tmp)
{
    CheckRealRig("Assets/rigs/rider-rig-base.glb", 24, -0.06f);
    CheckRealRig((std::string(CYBERSKATE_ASSET_ROOT) + "/rigging-motion/rigs/jinx_rig.glb").c_str(), 38, -0.054857f);
    CheckRealRig("Assets/rigs/zeno_rig.glb", 46, -0.062743f); // Character #12, split locs

    // Gear rig: rigid, no skin -> backward-compatible path.
    ModelLoader gear;
    CHECK(gear.LoadModel("Assets/rigs/gear_skateboard_rig.glb"));
    CHECK(gear.GetModel().valid && !gear.GetModel().IsSkinned() && gear.GetModel().parts[0].skinning.empty());

    // Synthetic skinned GLB (UNSIGNED_SHORT joints, UNSIGNED_BYTE normalized weights, synthesized sockets).
    ModelLoader synth;
    CHECK(synth.LoadModel(WriteSkinnedGlb(tmp / "skinned.glb")));
    const ModelMesh& m = synth.GetModel();
    CHECK(m.valid && m.IsSkinned() && m.parts.size() == 1);
    if (m.valid && !m.parts.empty())
    {
        const ModelPart& p = m.parts[0];
        CHECK(p.skin == 0 && p.skinning.size() == 3);
        CHECK(std::fabs(p.vertices[2].py - 1.0f) < 1e-6f && std::fabs(p.vertices[0].px) < 1e-6f); // node TRS ignored
        CHECK(p.skinning[0].joints[0] == 0 && p.skinning[0].joints[1] == 1);
        CHECK(std::fabs(p.skinning[0].weights[0] - 128.0f / 255.0f) < 1e-4f && std::fabs(p.skinning[1].weights[0] - 1.0f) < 1e-6f);
        CHECK(m.skins[0].canonicalBones[0] == 0 && m.skins[0].canonicalBones[1] == 1); // mixamorig:Hips alias
        CHECK(std::fabs(m.skins[0].inverseBind[1][13] + 0.82f) < 1e-6f);
        const ModelSocket* vehicle = m.FindSocket("socket_vehicle");
        const ModelSocket* jacket = m.FindSocket("socket_jacket"); // parent chest missing -> not synthesized
        CHECK(vehicle != nullptr && vehicle->synthesized && vehicle->mandatory && m.nodes[vehicle->parentNode].name == "root");
        CHECK(jacket == nullptr);
        const ModelSocket* seat = m.FindSocket("socket_seat");
        CHECK(seat != nullptr && std::fabs(seat->world[13] - (0.82f - 0.06f)) < 1e-5f);
    }
}

static float MaxBoneJump(const std::vector<Matrix4>& a, const std::vector<Matrix4>& b)
{
    float worst = 0.0f;
    for (size_t i = 0; i < a.size() && i < b.size(); i++)
        worst = std::max(worst, Dist(a[i].data(), b[i].data()));
    return worst;
}

static bool AllFinite(const AnimationController& anim)
{
    for (const Matrix4& m : anim.BoneWorldMatrices())
        if (!Finite(m.data()))
            return false;
    for (const Matrix4& m : anim.SkinningMatrices())
        if (!Finite(m.data()))
            return false;
    return true;
}

static void TestController()
{
    const float dt = 1.0f / 60.0f;
    // Legacy contract preserved.
    CHECK(AnimationController::BlendTime(AnimationState::Skate, AnimationState::Grind) == 0.06f);
    CHECK(AnimationController::BlendTime(AnimationState::Skate, AnimationState::Land) == 0.08f);
    {
        // Cruise / turn / manual cross-fades sit in the 0.12-0.18 s band (blend-matrix.json).
        const float cruise = AnimationController::BlendTime(AnimationState::Idle, AnimationState::Skate);
        CHECK(cruise >= 0.12f && cruise <= 0.18f);
        CHECK(AnimationController::BlendTime(AnimationState::Skate, AnimationState::Jump) == 0.06f);
        CHECK(AnimationController::BlendTime(AnimationState::Fall, AnimationState::Land) == 0.08f);
        CHECK(AnimationController::BlendTime(AnimationState::Fall, AnimationState::Grind) == 0.06f);
        const float manual = AnimationController::BlendTime(AnimationState::Skate, AnimationState::Manual);
        CHECK(manual >= 0.12f && manual <= 0.18f);
    }
    {
        // Pod 4 AnimationState additions: Manual, WallRide, Powerslide, BikeRide, BikeAir (appended after Bail).
        CHECK((int)AnimationState::Bail == 10 && (int)AnimationState::Manual == 11 && (int)AnimationState::BikeAir == 15);
        const AnimationState added[] = {AnimationState::Manual, AnimationState::WallRide, AnimationState::Powerslide,
                                        AnimationState::BikeRide, AnimationState::BikeAir};
        const char* expectClip[] = {"manual_tail", "wall_right", "powerslide", "bike_ride", "bike_air"};
        const AnimationState all[] = {AnimationState::Idle,      AnimationState::Walk,     AnimationState::Run,
                                      AnimationState::Skate,     AnimationState::Jump,     AnimationState::Fall,
                                      AnimationState::Land,      AnimationState::Grind,    AnimationState::Trick,
                                      AnimationState::Spray,     AnimationState::Bail,     AnimationState::Manual,
                                      AnimationState::WallRide,  AnimationState::Powerslide, AnimationState::BikeRide,
                                      AnimationState::BikeAir};
        bool namesOk = true, blendsOk = true;
        for (int i = 0; i < 5; i++)
        {
            namesOk = namesOk && std::string(AnimationController::ClipName(added[i])) == expectClip[i] &&
                      MotionData::FindClip(expectClip[i]) != nullptr;
        }
        for (AnimationState a : all)
            for (AnimationState b : all)
            {
                const float bt = AnimationController::BlendTime(a, b);
                blendsOk = blendsOk && std::isfinite(bt) && bt >= 0.06f && bt <= 0.35f;
            }
        CHECK(namesOk);
        CHECK(blendsOk);
        AnimationController ac;
        bool playsOk = true;
        for (int i = 0; i < 5; i++)
        {
            ac.SetState(added[i]);
            playsOk = playsOk && ac.GetState() == added[i] && std::string(ac.ActiveClipId()) == expectClip[i];
            for (int f = 0; f < 30; f++)
                ac.Update(1.0f / 60.0f);
            playsOk = playsOk && AllFinite(ac);
        }
        CHECK(playsOk);
        // PlayerState wall-ride / manual now drive their own animation states.
        CHECK(ToAnimation(PlayerState::WallRide, 10.0f, false, false) == AnimationState::WallRide);
        CHECK(ToAnimation(PlayerState::Manual, 10.0f, false, false) == AnimationState::Manual);
    }
    {
        AnimationController canonical;
        CHECK(canonical.BoneCount() == Rig::kBoneCount && !canonical.IsModelBound());
        CHECK(canonical.SocketCount() == (int)Rig::kSockets.size());
        CHECK(std::string(canonical.ActiveClipId()) == "idle");
        canonical.Update(dt);
        CHECK(AllFinite(canonical));
        for (const char* name : Rig::kMandatorySockets)
        {
            float w[16];
            CHECK(canonical.GetSocketWorld(name, w) && Finite(w));
        }
        float w[16];
        CHECK(!canonical.GetSocketWorld("socket_does_not_exist", w));
    }

    ModelLoader loader;
    CHECK(loader.LoadModel("Assets/rigs/jinx_rig.glb"));
    AnimationController anim;
    CHECK(anim.BindModel(loader.GetModel()));
    CHECK(!anim.BindModel(loader.GetModel(), 3)); // bad skin index rejected, binding kept
    CHECK(anim.IsModelBound() && anim.BoneCount() == 38 && anim.SocketCount() == 34);
    CHECK(anim.BoneCanonical(anim.FindBone("shoeL")) == (int)Rig::BoneId::ShoeL);
    CHECK(anim.BoneCanonical(anim.FindBone("hairTwinL01")) == -1);

    CHECK(anim.FindBone("hairTwinL02") >= 0 && AllFinite(anim));

    // Clip advance (idle loops over 3 s).
    float t0 = anim.ActiveClipTime();
    for (int i = 0; i < 30; i++)
        anim.Update(dt);
    CHECK(std::fabs(anim.ActiveClipTime() - t0 - 30 * dt) < 1e-4f);
    CHECK(anim.GetClip().name == "idle" && anim.GetClip().looping);

    // Idle -> Skate (0.18 s smooth window): blend weight monotone, reaches 1, no pops.
    anim.SetState(AnimationState::Skate);
    CHECK(anim.GetBlend() == 0.0f && std::string(anim.ActiveClipId()) == "coast");
    CHECK(std::string(anim.PreviousClipId()) == "idle");
    std::vector<Matrix4> last = anim.BoneWorldMatrices();
    float prevW = 0.0f;
    bool monotone = true;
    float worstJump = 0.0f;
    int frames = 0;
    while (anim.GetBlend() < 1.0f && frames < 120)
    {
        anim.Update(dt);
        frames++;
        if (anim.GetBlendWeight() + 1e-6f < prevW)
            monotone = false;
        prevW = anim.GetBlendWeight();
        worstJump = std::max(worstJump, MaxBoneJump(last, anim.BoneWorldMatrices()));
        last = anim.BoneWorldMatrices();
        CHECK(AllFinite(anim));
    }
    CHECK(monotone && anim.GetBlendWeight() == 1.0f);
    CHECK(frames >= 10 && frames <= 12); // 0.18 s @ 60 Hz
    CHECK(worstJump < 0.08f);            // < 8 cm per frame for every bone: smooth
    std::printf("idle->coast: %d frames, worst bone step %.4f m\n", frames, worstJump);

    // Skate -> Grind: locked 0.06 s rail snap (critical spring), still continuous.
    for (int i = 0; i < 20; i++)
        anim.Update(dt);
    last = anim.BoneWorldMatrices();
    const std::vector<Matrix4> snapStart = last;
    anim.SetState(AnimationState::Grind);
    CHECK(std::string(anim.ActiveClipId()) == "grind_snap");
    frames = 0;
    worstJump = 0.0f;
    while (anim.GetBlend() < 1.0f && frames < 60)
    {
        anim.Update(dt);
        frames++;
        worstJump = std::max(worstJump, MaxBoneJump(last, anim.BoneWorldMatrices()));
        last = anim.BoneWorldMatrices();
    }
    CHECK(frames >= 3 && frames <= 5); // 0.06 s snappy window
    // Balance arms swing ~1.3 rad in 0.06 s by design; the spring must spread it over the window
    // (no single-frame pop carrying most of the travel).
    const float travel = MaxBoneJump(snapStart, anim.BoneWorldMatrices());
    CHECK(travel > 0.1f && worstJump <= 0.6f * travel + 0.01f);
    std::printf("coast->grind_snap: %d frames, worst bone step %.4f m of %.4f m travel\n", frames, worstJump, travel);

    // Mid-blend re-target (grind -> bail -> land) freezes the on-screen pose: no pop at the switch frame.
    anim.SetState(AnimationState::Bail);
    anim.Update(dt);
    last = anim.BoneWorldMatrices();
    anim.SetState(AnimationState::Land);
    anim.Update(dt * 0.25f);
    CHECK(MaxBoneJump(last, anim.BoneWorldMatrices()) < 0.05f);

    // Trick clip with board flip: socket_board rotates while the feet sockets stay attached to the shoes.
    anim.SetState(AnimationState::Trick, "trick_kickflip");
    CHECK(std::string(anim.ActiveClipId()) == "trick_kickflip");
    float boardStart[16];
    for (int i = 0; i < 12; i++)
        anim.Update(dt);
    CHECK(anim.GetSocketWorld("socket_board", boardStart));
    float boardLater[16];
    for (int i = 0; i < 6; i++)
        anim.Update(dt);
    CHECK(anim.GetSocketWorld("socket_board", boardLater) && Finite(boardLater));
    float rotDelta = 0.0f;
    for (int i = 0; i < 11; i++)
        rotDelta += std::fabs(boardStart[i] - boardLater[i]);
    CHECK(rotDelta > 0.05f);
    // One-shot clamps at its last key: past the end the pose holds still.
    for (int i = 0; i < 120; i++)
        anim.Update(dt);
    CHECK(!anim.GetClip().looping && anim.ActiveClipTime() > anim.GetClip().duration);
    last = anim.BoneWorldMatrices();
    anim.Update(dt);
    CHECK(MaxBoneJump(last, anim.BoneWorldMatrices()) < 1e-6f);

    // Skinning palette = world * inverseBind; sockets follow their bones.
    const ModelMesh& mesh = loader.GetModel();
    const ModelSkin& skin = mesh.skins[0];
    bool paletteOk = true;
    for (int j = 0; j < anim.BoneCount(); j++)
    {
        float expect[16];
        Mul(anim.BoneWorldMatrices()[j].data(), skin.inverseBind[j].data(), expect);
        for (int k = 0; k < 16; k++)
            if (std::fabs(expect[k] - anim.SkinningMatrices()[j][k]) > 1e-5f)
                paletteOk = false;
    }
    CHECK(paletteOk && AllFinite(anim));
    float hat[16], blade[16];
    CHECK(anim.GetSocketWorld("socket_hat", hat) && anim.GetSocketWorld("socket_blade_L", blade));
    const float* head = anim.BoneWorldMatrices()[anim.FindBone("head")].data();
    const float* shoe = anim.BoneWorldMatrices()[anim.FindBone("shoeL")].data();
    const ModelSocket* hatDef = mesh.FindSocket("socket_hat");
    const ModelSocket* bladeDef = mesh.FindSocket("socket_blade_L");
    auto len = [](const float* t) { return std::sqrt(t[0] * t[0] + t[1] * t[1] + t[2] * t[2]); };
    CHECK(hatDef && std::fabs(Dist(hat, head) - len(hatDef->translation)) < 1e-4f);
    CHECK(bladeDef && std::fabs(Dist(blade, shoe) - len(bladeDef->translation)) < 1e-4f);
    for (const char* name : Rig::kMandatorySockets)
    {
        float w[16];
        CHECK(anim.GetSocketWorld(name, w) && Finite(w));
    }

    // Every clip in AnimationClipsData.h evaluates to finite matrices on the 38-bone rig.
    const char* clips[] = {"idle", "walk", "push", "stride", "coast", "powerslide", "jump", "fall", "trick_360flip",
                           "grind_5050", "wall_left", "manual_tail", "land_heavy", "crash_tumble", "spray", "bike_ride"};
    bool clipsOk = true;
    for (const char* id : clips)
    {
        anim.SetState(AnimationState::Idle, id);
        if (std::string(anim.ActiveClipId()) != id)
            clipsOk = false;
        for (int i = 0; i < 40; i++)
            anim.Update(dt * 2.0f);
        if (!AllFinite(anim))
            clipsOk = false;
    }
    CHECK(clipsOk);
    anim.Update(-1.0f); // negative / NaN dt ignored
    anim.Update(std::nanf(""));
    CHECK(AllFinite(anim));

    // Back to the canonical table.
    anim.BindCanonicalSkeleton();
    anim.Update(dt);
    CHECK(!anim.IsModelBound() && anim.BoneCount() == Rig::kBoneCount && AllFinite(anim));
}

int main()
{
    namespace fs = std::filesystem;
    fs::path tmp = fs::temp_directory_path() / "cyberskate-rig-test";
    fs::create_directories(tmp);
    unsetenv("CYBERSKATE_ASSET_ROOT"); // use the CMake CYBERSKATE_ASSET_ROOT (studio root)
    TestLoader(tmp);
    TestController();
    std::printf("skinning_animation: %d checks, %d failures\n", checks, failures);
    return failures == 0 ? 0 : 1;
}
