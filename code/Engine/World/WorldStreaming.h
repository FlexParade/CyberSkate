#pragma once
// Large-world runtime: chunk streaming, frustum + distance culling, 3-tier LOD and
// instanced batch building (VISION_AND_SPECS.md §2D). Renderer-agnostic: the X11/GDI/
// headless backends and any future GPU backend consume the InstanceBatch list.
//
// Zero per-frame allocation after warm-up: every container is reserved up front and
// only clear()/resize-within-capacity is used inside Update()/Cull().
#include "../Math/Vector3.h"
#include <cstdint>
#include <functional>
#include <string>
#include <unordered_map>
#include <vector>

namespace CyberSkate
{
struct WorldBudgets
{
    int maxDrawCalls = 250;          // C++ budget (WebDemo: 150)
    std::int64_t maxTriangles = 1000000; // C++ budget (WebDemo: 350k)
};

struct LodDistances
{
    float lod0 = 35.0f;  // LOD0 hero      [0, 35)
    float lod1 = 90.0f;  // LOD1 mid      [35, 90)
    float lod2 = 200.0f; // LOD2 silhouette [90, 200]; culled beyond (fog #10151F hides it)
    int Select(float distance) const
    {
        return distance < lod0 ? 0 : distance < lod1 ? 1 : distance <= lod2 ? 2 : -1;
    }
};

struct Aabb
{
    Vector3 min;
    Vector3 max;
    Vector3 Center() const { return (min + max) * 0.5f; }
    float Radius() const { return (max - min).Length() * 0.5f; }
};

struct Plane
{
    Vector3 n;
    float d = 0.0f; // dot(n, p) + d >= 0 is inside
    float Distance(const Vector3& p) const { return n.x * p.x + n.y * p.y + n.z * p.z + d; }
};

struct Frustum
{
    Plane planes[6];
    // Right-handed, Y-up. forward must be normalised; fovY in radians.
    static Frustum FromCamera(const Vector3& eye, const Vector3& forward, const Vector3& up, float fovY,
                              float aspect, float nearZ, float farZ);
    bool IntersectsSphere(const Vector3& c, float r) const;
    bool IntersectsAabb(const Aabb& box) const;
};

// One reusable mesh (one row of model_manifest "lod_levels" per tier).
struct PropPrototype
{
    std::string id;              // manifest id, e.g. "prop_neon_streetlight"
    std::string instancingGroup; // manifest "instancing_group"; empty = not instanced
    int triangles[3] = {0, 0, 0};// per LOD tier (0 = tier missing -> nearest lower tier used)
    int parts = 1;               // draw calls per instance batch (material/primitive count)
    float radius = 1.0f;         // bounding-sphere radius (m), from manifest bbox
    bool occluder = false;       // large buildings: used for coarse occlusion of props behind them
};

struct PropInstance
{
    int prototype = -1;
    Vector3 position;
    float yaw = 0.0f;
    float scale = 1.0f;
};

// A visible instanced draw: prototype x LOD tier, with indices into WorldStreamer::Instances().
struct InstanceBatch
{
    int prototype = -1;
    int lod = 0;
    int first = 0; // offset into VisibleIndices()
    int count = 0;
};

struct ChunkKey
{
    int x = 0;
    int z = 0;
    bool operator==(const ChunkKey& o) const { return x == o.x && z == o.z; }
};

struct ChunkKeyHash
{
    size_t operator()(const ChunkKey& k) const
    {
        return (size_t)(std::uint32_t)k.x * 73856093u ^ (size_t)(std::uint32_t)k.z * 19349663u;
    }
};

enum class ChunkState : std::uint8_t
{
    Unloaded,
    Queued,
    Loaded
};

struct Chunk
{
    ChunkKey key;
    Aabb bounds;
    ChunkState state = ChunkState::Unloaded;
    std::vector<int> instances; // indices into WorldStreamer instances
};

struct StreamingSettings
{
    float cellSize = 100.0f;     // spec: 80-120 m cells
    int loadRing = 1;            // load 3x3 around the focus cell
    int unloadRing = 2;          // keep until 2 cells away (hysteresis, no thrash at borders)
    float lookAheadSeconds = 1.5f; // also load the cell the rider reaches in this time
    int maxLoadsPerFrame = 2;    // hitch budget
    int maxUnloadsPerFrame = 4;
};

struct WorldFrameStats
{
    int loadedChunks = 0;
    int visibleChunks = 0;
    int visibleInstances = 0;
    int culledFrustum = 0;
    int culledDistance = 0;
    int culledOcclusion = 0;
    int drawCalls = 0;
    std::int64_t triangles = 0;
    int lodCounts[3] = {0, 0, 0};
    int loadsThisFrame = 0;
    int unloadsThisFrame = 0;
    bool withinBudget = true;
};

class WorldStreamer
{
  public:
    using ChunkCallback = std::function<void(const Chunk&)>;

    explicit WorldStreamer(StreamingSettings settings = StreamingSettings());

    int AddPrototype(const PropPrototype& prototype);
    int FindPrototype(const std::string& id) const;
    // Placement is bucketed into cells automatically from its position.
    void AddInstance(const PropInstance& instance);
    // Reserve per-frame scratch for the current world size (called automatically on first Update).
    void Finalize();

    // Hooks: physics colliders and GPU buffers are created/destroyed here.
    void OnChunkLoaded(ChunkCallback callback) { onLoaded = std::move(callback); }
    void OnChunkUnloaded(ChunkCallback callback) { onUnloaded = std::move(callback); }

    // Streaming: focus = rider position, velocity in m/s.
    void Update(const Vector3& focus, const Vector3& velocity);
    // Culling + LOD + batch build for one camera. Results valid until the next Cull().
    const WorldFrameStats& Cull(const Frustum& frustum, const Vector3& eye);

    ChunkKey KeyFor(const Vector3& p) const;
    bool IsLoaded(ChunkKey key) const;
    const std::vector<InstanceBatch>& Batches() const { return batches; }
    const std::vector<int>& VisibleIndices() const { return visible; }
    const std::vector<PropInstance>& Instances() const { return instances; }
    const std::vector<PropPrototype>& Prototypes() const { return prototypes; }
    const WorldFrameStats& Stats() const { return stats; }
    size_t ScratchCapacity() const; // for zero-allocation checks
    StreamingSettings settings;
    LodDistances lod;
    WorldBudgets budgets;

  private:
    void Load(Chunk& chunk);
    void Unload(Chunk& chunk);

    std::vector<PropPrototype> prototypes;
    std::vector<PropInstance> instances;
    std::unordered_map<ChunkKey, Chunk, ChunkKeyHash> chunks;
    std::vector<Chunk*> loaded;
    std::vector<Chunk*> loadQueue;
    std::vector<int> visible;
    std::vector<int> bucketCounts;   // prototype * 3 + lod
    std::vector<int> bucketOffsets;
    std::vector<int> scratchLod;     // per visible instance (parallel to scratchIndex)
    std::vector<int> scratchIndex;
    std::vector<Aabb> occluders;
    std::vector<InstanceBatch> batches;
    WorldFrameStats stats;
    ChunkCallback onLoaded;
    ChunkCallback onUnloaded;
    bool finalized = false;
};
} // namespace CyberSkate
