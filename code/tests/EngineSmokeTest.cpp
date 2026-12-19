// Engine smoke test: GLB model loader, texture header reader, asset path resolver,
// input action map, window description. Runs headless; no assets required.
#include "Engine/Assets/AssetPaths.h"
#include "Engine/Assets/ModelLoader.h"
#include "Engine/Assets/TextureLoader.h"
#include "Engine/Core/Window.h"
#include "Engine/Input/InputManager.h"
#include "Engine/World/WorldStreaming.h"
#include <chrono>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <string>
#include <vector>

using namespace CyberSkate;

static int failures = 0;
#define CHECK(cond)                                                                                         \
    do                                                                                                      \
    {                                                                                                       \
        if (!(cond))                                                                                        \
        {                                                                                                   \
            std::printf("FAIL %s:%d  %s\n", __FILE__, __LINE__, #cond);                                     \
            failures++;                                                                                     \
        }                                                                                                   \
    } while (0)

static void put32(std::vector<std::uint8_t>& v, std::uint32_t x)
{
    for (int i = 0; i < 4; i++)
        v.push_back((x >> (8 * i)) & 255);
}

// One-triangle GLB: root node "rider_root" -> child "board_mesh" (mesh 0), Y-up, meters.
static std::string WriteTriangleGlb(const std::filesystem::path& file)
{
    float pos[9] = {0, 0, 0, 1, 0, 0, 0, 1, 0};
    std::uint16_t idx[4] = {0, 1, 2, 0}; // padded to 4-byte boundary
    std::vector<std::uint8_t> bin(sizeof(pos) + sizeof(idx));
    std::memcpy(bin.data(), pos, sizeof(pos));
    std::memcpy(bin.data() + sizeof(pos), idx, sizeof(idx));
    std::string json =
        R"({"asset":{"version":"2.0"},"scene":0,"scenes":[{"nodes":[0]}],)"
        R"("nodes":[{"name":"rider_root","children":[1]},{"name":"board_mesh","mesh":0,"translation":[0,0.1,0]}],)"
        R"("meshes":[{"primitives":[{"attributes":{"POSITION":0},"indices":1,"material":0}]}],)"
        R"("materials":[{"pbrMetallicRoughness":{"baseColorFactor":[0.9,0.1,0.8,1]}}],)"
        R"("buffers":[{"byteLength":44}],)"
        R"("bufferViews":[{"buffer":0,"byteOffset":0,"byteLength":36},{"buffer":0,"byteOffset":36,"byteLength":6}],)"
        R"("accessors":[{"bufferView":0,"componentType":5126,"count":3,"type":"VEC3","min":[0,0,0],"max":[1,1,0]},)"
        R"({"bufferView":1,"componentType":5123,"count":3,"type":"SCALAR"}]})";
    while (json.size() % 4)
        json.push_back(' ');
    std::vector<std::uint8_t> out;
    put32(out, 0x46546C67);
    put32(out, 2);
    put32(out, (std::uint32_t)(12 + 8 + json.size() + 8 + bin.size()));
    put32(out, (std::uint32_t)json.size());
    put32(out, 0x4E4F534A); // JSON
    out.insert(out.end(), json.begin(), json.end());
    put32(out, (std::uint32_t)bin.size());
    put32(out, 0x004E4942); // BIN\0
    out.insert(out.end(), bin.begin(), bin.end());
    std::ofstream(file, std::ios::binary).write((const char*)out.data(), (std::streamsize)out.size());
    return file.string();
}

int main()
{
    namespace fs = std::filesystem;
    fs::path dir = fs::temp_directory_path() / "cyberskate-smoke";
    fs::create_directories(dir / "models" / "characters");

    // ModelLoader + resolver ("Assets/characters/x.glb" -> <root>/models/characters/x.glb)
    WriteTriangleGlb(dir / "models" / "characters" / "smoke.glb");
    setenv("CYBERSKATE_ASSET_ROOT", dir.string().c_str(), 1);
    std::string resolved = ResolveAssetPath("Assets/characters/smoke.glb");
    CHECK(resolved == (dir / "models" / "characters" / "smoke.glb").string());
    ModelLoader models;
    CHECK(models.LoadModel("Assets/characters/smoke.glb"));
    const ModelMesh& m = models.GetModel();
    CHECK(m.valid);
    CHECK(m.triangleCount == 1);
    CHECK(m.vertexCount == 3);
    CHECK(m.nodes.size() == 2 && m.nodes[1].name == "board_mesh" && m.nodes[1].parent == 0);
    CHECK(!m.parts.empty() && m.parts[0].vertices[2].py > 1.05f); // node translation applied
    CHECK(!models.LoadModel("Assets/characters/missing.glb"));

    // TextureLoader: minimal PNG header 256x128
    const unsigned char png[33] = {0x89, 'P', 'N', 'G', 13, 10, 26, 10, 0, 0, 0, 13, 'I', 'H', 'D', 'R', 0, 0,
                                   1, 0, 0, 0, 0, 128, 8, 6, 0, 0, 0, 0, 0, 0, 0};
    fs::create_directories(dir / "assets" / "ui");
    std::ofstream(dir / "assets" / "ui" / "hud_test.png", std::ios::binary).write((const char*)png, 33);
    TextureLoader tex;
    CHECK(tex.LoadTexture("Assets/ui/hud_test.png"));
    CHECK(tex.Width() == 256 && tex.Height() == 128 && tex.Format() == "png");
    CHECK(!tex.LoadTexture("Assets/ui/nope.png"));

    // InputManager edge detection + axis clamp
    InputManager input;
    input.SetButton(InputButton::Jump, true);
    input.SetAxis(InputAxis::MoveX, 2.0f);
    input.Update();
    CHECK(input.Pressed(InputButton::Jump));
    CHECK(input.GetAxis(InputAxis::MoveX) == 1.0f);
    input.Update();
    CHECK(!input.Pressed(InputButton::Jump) && input.Held(InputButton::Jump));

    // Window description
    Window w;
    CHECK(w.Create(960, 540, "CyberSkate") && !w.ShouldClose() && w.Title() == "CyberSkate");
    CHECK(!Window().Create(0, 10, "bad"));

    // ---- Large world: streaming + culling + LOD + instancing (VISION_AND_SPECS 2D) ----
    {
        WorldStreamer w;
        CHECK(w.lod.Select(10) == 0 && w.lod.Select(50) == 1 && w.lod.Select(150) == 2 && w.lod.Select(250) == -1);
        const int lamp = w.AddPrototype({"prop_neon_streetlight", "street_lamp", {620, 160, 24}, 2, 3.5f, false});
        const int bollard = w.AddPrototype({"harbor_dock_bollard", "bollard", {180, 48, 12}, 1, 0.6f, false});
        const int container = w.AddPrototype({"harbor_container_40ft", "container", {1260, 300, 12}, 1, 6.5f, false});
        const int tower = w.AddPrototype({"downtown_tower_a", "", {844, 300, 60}, 3, 30.0f, true});
        // 2 km x 2 km city: props every 10 m along a street grid (100 m blocks) -> ~16k instances.
        for (int gx = -10; gx < 10; gx++)
            for (int gz = -10; gz < 10; gz++)
            {
                for (int k = 0; k < 10; k++)
                {
                    float x = gx * 100.0f, z = gz * 100.0f + k * 10.0f;
                    w.AddInstance({lamp, Vector3(x + 6, 0, z), 0, 1});
                    w.AddInstance({bollard, Vector3(x - 6, 0, z + 5), 0, 1});
                    w.AddInstance({container, Vector3(x + 50, 0, z), 0, 1});
                    w.AddInstance({lamp, Vector3(x + 25 + k * 7.0f, 0, z + 3), 0, 1});
                }
                w.AddInstance({tower, Vector3(gx * 100.0f + 70, 0, gz * 100.0f + 50), 0, 1});
            }
        int collidersLoaded = 0, collidersUnloaded = 0;
        w.OnChunkLoaded([&](const Chunk& c) { collidersLoaded += (int)c.instances.size(); });
        w.OnChunkUnloaded([&](const Chunk& c) { collidersUnloaded += (int)c.instances.size(); });
        w.Finalize();
        const size_t capacity = w.ScratchCapacity();
        int maxLoads = 0, maxLoaded = 0, maxDraw = 0, overBudget = 0, behindVisible = 0, distCulled = 0, frustCulled = 0;
        std::int64_t maxTris = 0;
        double worstMs = 0.0;
        const Vector3 velocity(0, 0, -30.0f); // 30 m/s (motorcycle) down -Z
        Vector3 pos(3, 0, 900);
        for (int frame = 0; frame < 3600; frame++) // 60 s at 60 FPS -> 1.8 km
        {
            pos += velocity * (1.0f / 60.0f);
            auto t0 = std::chrono::steady_clock::now();
            w.Update(pos, velocity);
            Vector3 eye = pos + Vector3(0, 3, 6);
            Frustum f = Frustum::FromCamera(eye, Vector3(0, -0.15f, -1), Vector3(0, 1, 0), 0.87f, 16.0f / 9.0f, 0.1f,
                                            w.lod.lod2);
            const WorldFrameStats& st = w.Cull(f, eye);
            double ms = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count();
            if (frame > 10)
                worstMs = std::max(worstMs, ms);
            maxLoads = std::max(maxLoads, st.loadsThisFrame);
            maxLoaded = std::max(maxLoaded, st.loadedChunks);
            maxDraw = std::max(maxDraw, st.drawCalls);
            maxTris = std::max(maxTris, st.triangles);
            if (!st.withinBudget)
                overBudget++;
            distCulled += st.culledDistance;
            frustCulled += st.culledFrustum;
            for (int idx : w.VisibleIndices())
                if (w.Instances()[idx].position.z > eye.z + 10.0f)
                    behindVisible++;
        }
        const WorldFrameStats& st = w.Stats();
        std::printf("world: %zu instances, loaded<=%d chunks, loads/frame<=%d, draws<=%d, tris<=%lld, "
                    "worst update+cull %.3f ms, last frame lod0/1/2=%d/%d/%d culled frustum/dist/occl=%d/%d/%d\n",
                    w.Instances().size(), maxLoaded, maxLoads, maxDraw, (long long)maxTris, worstMs, st.lodCounts[0],
                    st.lodCounts[1], st.lodCounts[2], st.culledFrustum, st.culledDistance, st.culledOcclusion);
        CHECK(maxLoads <= w.settings.maxLoadsPerFrame);  // no hitch bursts
        CHECK(maxLoaded <= 25);                          // only the active ring (+ hysteresis) resident
        CHECK(collidersUnloaded > 0 && collidersLoaded > collidersUnloaded); // colliders released behind
        CHECK(overBudget == 0 && maxDraw <= 250 && maxTris <= 1000000);
        CHECK(behindVisible == 0);                       // frustum culling
        CHECK(st.lodCounts[0] > 0 && st.lodCounts[1] > 0 && st.lodCounts[2] > 0);
        CHECK(frustCulled > 0 && distCulled > 0);
        CHECK(w.ScratchCapacity() == capacity);          // zero per-frame allocation after warm-up
        CHECK(worstMs < 4.0);
        // Occlusion: a prop straight behind a near tower is hidden.
        WorldStreamer o;
        int t = o.AddPrototype({"tower", "", {800, 200, 50}, 1, 20.0f, true});
        int l = o.AddPrototype({"lamp", "street_lamp", {600, 150, 20}, 1, 1.0f, false});
        o.AddInstance({t, Vector3(0, 0, -40), 0, 1});
        o.AddInstance({l, Vector3(0, 1, -80), 0, 1});
        o.AddInstance({l, Vector3(30, 1, -60), 0, 1});
        o.Update(Vector3(0, 0, 0), Vector3());
        Vector3 eye(0, 2, 0);
        const WorldFrameStats& os = o.Cull(
            Frustum::FromCamera(eye, Vector3(0, 0, -1), Vector3(0, 1, 0), 1.2f, 1.6f, 0.1f, 200.0f), eye);
        CHECK(os.culledOcclusion == 1 && os.visibleInstances == 2);
        CHECK(os.drawCalls == 2); // tower (non-instanced) + one lamp batch
    }

    std::printf(failures ? "engine_smoke: %d FAILURE(S)\n" : "engine_smoke: all checks passed\n", failures);
    return failures ? 1 : 0;
}
