#include "WorldStreaming.h"
#include <algorithm>
#include <cmath>

namespace CyberSkate
{
namespace
{
Vector3 Cross(const Vector3& a, const Vector3& b)
{
    return Vector3(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
}

float Dot(const Vector3& a, const Vector3& b)
{
    return a.x * b.x + a.y * b.y + a.z * b.z;
}

Vector3 Normalize(const Vector3& v)
{
    float len = v.Length();
    return len > 1e-6f ? v / len : Vector3(0.0f, 0.0f, -1.0f);
}

Plane MakePlane(const Vector3& normal, const Vector3& point)
{
    Plane p;
    p.n = Normalize(normal);
    p.d = -Dot(p.n, point);
    return p;
}

// Segment eye->target hits box before reaching target (slab test).
bool SegmentHitsBox(const Vector3& eye, const Vector3& target, const Aabb& box)
{
    const float o[3] = {eye.x, eye.y, eye.z};
    const float e[3] = {target.x - eye.x, target.y - eye.y, target.z - eye.z};
    const float mn[3] = {box.min.x, box.min.y, box.min.z};
    const float mx[3] = {box.max.x, box.max.y, box.max.z};
    float t0 = 0.0f;
    float t1 = 1.0f;
    for (int i = 0; i < 3; i++)
    {
        if (std::fabs(e[i]) < 1e-6f)
        {
            if (o[i] < mn[i] || o[i] > mx[i])
                return false;
            continue;
        }
        float a = (mn[i] - o[i]) / e[i];
        float b = (mx[i] - o[i]) / e[i];
        if (a > b)
            std::swap(a, b);
        t0 = std::max(t0, a);
        t1 = std::min(t1, b);
        if (t0 > t1)
            return false;
    }
    return t1 < 0.98f; // box fully in front of the target
}
} // namespace

Frustum Frustum::FromCamera(const Vector3& eye, const Vector3& forward, const Vector3& up, float fovY,
                            float aspect, float nearZ, float farZ)
{
    const Vector3 f = Normalize(forward);
    const Vector3 r = Normalize(Cross(f, up));
    const Vector3 u = Cross(r, f);
    const float hh = std::tan(fovY * 0.5f);
    const float hw = hh * aspect;
    Frustum fr;
    fr.planes[0] = MakePlane(f, eye + f * nearZ);
    fr.planes[1] = MakePlane(f * -1.0f, eye + f * farZ);
    fr.planes[2] = MakePlane(Cross(f - r * hw, u), eye);  // left
    fr.planes[3] = MakePlane(Cross(u, f + r * hw), eye);  // right
    fr.planes[4] = MakePlane(Cross(f + u * hh, r), eye);  // top
    fr.planes[5] = MakePlane(Cross(r, f - u * hh), eye);  // bottom
    return fr;
}

bool Frustum::IntersectsSphere(const Vector3& c, float radius) const
{
    for (const Plane& p : planes)
        if (p.Distance(c) < -radius)
            return false;
    return true;
}

bool Frustum::IntersectsAabb(const Aabb& box) const
{
    for (const Plane& p : planes)
    {
        Vector3 v(p.n.x >= 0 ? box.max.x : box.min.x, p.n.y >= 0 ? box.max.y : box.min.y,
                  p.n.z >= 0 ? box.max.z : box.min.z);
        if (p.Distance(v) < 0.0f)
            return false;
    }
    return true;
}

WorldStreamer::WorldStreamer(StreamingSettings s) : settings(s)
{
}

int WorldStreamer::AddPrototype(const PropPrototype& prototype)
{
    prototypes.push_back(prototype);
    finalized = false;
    return (int)prototypes.size() - 1;
}

int WorldStreamer::FindPrototype(const std::string& id) const
{
    for (int i = 0; i < (int)prototypes.size(); i++)
        if (prototypes[i].id == id)
            return i;
    return -1;
}

ChunkKey WorldStreamer::KeyFor(const Vector3& p) const
{
    return ChunkKey{(int)std::floor(p.x / settings.cellSize), (int)std::floor(p.z / settings.cellSize)};
}

void WorldStreamer::AddInstance(const PropInstance& instance)
{
    if (instance.prototype < 0 || instance.prototype >= (int)prototypes.size())
        return;
    const int index = (int)instances.size();
    instances.push_back(instance);
    const float r = prototypes[instance.prototype].radius * instance.scale;
    const ChunkKey key = KeyFor(instance.position);
    auto [it, inserted] = chunks.try_emplace(key);
    Chunk& chunk = it->second;
    const Vector3 lo = instance.position - Vector3(r, r, r);
    const Vector3 hi = instance.position + Vector3(r, r, r);
    if (inserted)
    {
        chunk.key = key;
        chunk.bounds = Aabb{lo, hi};
    }
    else
    {
        chunk.bounds.min = Vector3(std::min(chunk.bounds.min.x, lo.x), std::min(chunk.bounds.min.y, lo.y),
                                   std::min(chunk.bounds.min.z, lo.z));
        chunk.bounds.max = Vector3(std::max(chunk.bounds.max.x, hi.x), std::max(chunk.bounds.max.y, hi.y),
                                   std::max(chunk.bounds.max.z, hi.z));
    }
    chunk.instances.push_back(index);
    finalized = false;
}

void WorldStreamer::Finalize()
{
    loaded.reserve(chunks.size());
    loadQueue.reserve(chunks.size());
    visible.reserve(instances.size());
    scratchIndex.reserve(instances.size());
    scratchLod.reserve(instances.size());
    bucketCounts.assign(prototypes.size() * 3, 0);
    bucketOffsets.assign(prototypes.size() * 3, 0);
    batches.reserve(prototypes.size() * 3);
    occluders.reserve(16);
    finalized = true;
}

size_t WorldStreamer::ScratchCapacity() const
{
    return loaded.capacity() + loadQueue.capacity() + visible.capacity() + scratchIndex.capacity() +
           scratchLod.capacity() + bucketCounts.capacity() + batches.capacity() + occluders.capacity();
}

bool WorldStreamer::IsLoaded(ChunkKey key) const
{
    auto it = chunks.find(key);
    return it != chunks.end() && it->second.state == ChunkState::Loaded;
}

void WorldStreamer::Load(Chunk& chunk)
{
    chunk.state = ChunkState::Loaded;
    loaded.push_back(&chunk);
    stats.loadsThisFrame++;
    if (onLoaded)
        onLoaded(chunk);
}

void WorldStreamer::Unload(Chunk& chunk)
{
    chunk.state = ChunkState::Unloaded;
    stats.unloadsThisFrame++;
    if (onUnloaded)
        onUnloaded(chunk); // physics colliders for this cell are released here
}

void WorldStreamer::Update(const Vector3& focus, const Vector3& velocity)
{
    if (!finalized)
        Finalize();
    stats.loadsThisFrame = 0;
    stats.unloadsThisFrame = 0;
    const ChunkKey center = KeyFor(focus);
    const ChunkKey ahead = KeyFor(focus + velocity * settings.lookAheadSeconds);

    auto request = [&](ChunkKey key)
    {
        auto it = chunks.find(key);
        if (it == chunks.end() || it->second.state != ChunkState::Unloaded)
            return;
        it->second.state = ChunkState::Queued;
        loadQueue.push_back(&it->second);
    };
    request(center); // nearest first
    request(ahead);
    for (int dz = -settings.loadRing; dz <= settings.loadRing; dz++)
        for (int dx = -settings.loadRing; dx <= settings.loadRing; dx++)
            request(ChunkKey{center.x + dx, center.z + dz});

    // Drop queued cells that fell out of range, then load within the per-frame budget.
    auto ringDistance = [&](ChunkKey k) { return std::max(std::abs(k.x - center.x), std::abs(k.z - center.z)); };
    size_t write = 0;
    for (Chunk* c : loadQueue)
    {
        if (ringDistance(c->key) > settings.unloadRing)
            c->state = ChunkState::Unloaded;
        else
            loadQueue[write++] = c;
    }
    loadQueue.resize(write);
    int loads = 0;
    size_t consumed = 0;
    while (consumed < loadQueue.size() && loads < settings.maxLoadsPerFrame)
    {
        Load(*loadQueue[consumed++]);
        loads++;
    }
    loadQueue.erase(loadQueue.begin(), loadQueue.begin() + (long)consumed);

    // Unload beyond the hysteresis ring (budgeted).
    int unloads = 0;
    write = 0;
    for (Chunk* c : loaded)
    {
        if (unloads < settings.maxUnloadsPerFrame && ringDistance(c->key) > settings.unloadRing)
        {
            Unload(*c);
            unloads++;
        }
        else
            loaded[write++] = c;
    }
    loaded.resize(write);
    stats.loadedChunks = (int)loaded.size();
}

const WorldFrameStats& WorldStreamer::Cull(const Frustum& frustum, const Vector3& eye)
{
    if (!finalized)
        Finalize();
    const int loadsKeep = stats.loadsThisFrame;
    const int unloadsKeep = stats.unloadsThisFrame;
    const int loadedKeep = stats.loadedChunks;
    stats = WorldFrameStats();
    stats.loadsThisFrame = loadsKeep;
    stats.unloadsThisFrame = unloadsKeep;
    stats.loadedChunks = loadedKeep;
    std::fill(bucketCounts.begin(), bucketCounts.end(), 0);
    scratchIndex.clear();
    scratchLod.clear();
    occluders.clear();
    batches.clear();

    // Coarse occluders: nearest visible large buildings (max 16).
    for (Chunk* c : loaded)
    {
        if (!frustum.IntersectsAabb(c->bounds))
            continue;
        for (int i : c->instances)
        {
            const PropInstance& inst = instances[i];
            const PropPrototype& proto = prototypes[inst.prototype];
            if (!proto.occluder || occluders.size() >= occluders.capacity())
                continue;
            const float r = proto.radius * inst.scale * 0.6f; // inner box
            if (Distance(eye, inst.position) < lod.lod1)
                occluders.push_back(Aabb{inst.position - Vector3(r, 0.0f, r), inst.position + Vector3(r, r * 2.0f, r)});
        }
    }

    for (Chunk* c : loaded)
    {
        if (!frustum.IntersectsAabb(c->bounds))
        {
            stats.culledFrustum += (int)c->instances.size();
            continue;
        }
        stats.visibleChunks++;
        for (int i : c->instances)
        {
            const PropInstance& inst = instances[i];
            const PropPrototype& proto = prototypes[inst.prototype];
            const float radius = proto.radius * inst.scale;
            const float d = Distance(eye, inst.position);
            const int tier = lod.Select(std::max(0.0f, d - radius));
            if (tier < 0)
            {
                stats.culledDistance++;
                continue;
            }
            if (!frustum.IntersectsSphere(inst.position, radius))
            {
                stats.culledFrustum++;
                continue;
            }
            bool hidden = false;
            if (!proto.occluder)
                for (const Aabb& box : occluders)
                    if (SegmentHitsBox(eye, inst.position, box))
                    {
                        hidden = true;
                        break;
                    }
            if (hidden)
            {
                stats.culledOcclusion++;
                continue;
            }
            scratchIndex.push_back(i);
            scratchLod.push_back(tier);
            bucketCounts[inst.prototype * 3 + tier]++;
        }
    }

    // Bucket visible instances by prototype x LOD -> one instanced batch each.
    int offset = 0;
    for (size_t b = 0; b < bucketCounts.size(); b++)
    {
        bucketOffsets[b] = offset;
        offset += bucketCounts[b];
    }
    visible.resize(scratchIndex.size());
    for (size_t k = 0; k < scratchIndex.size(); k++)
    {
        const int b = instances[scratchIndex[k]].prototype * 3 + scratchLod[k];
        visible[bucketOffsets[b]++] = scratchIndex[k];
    }
    for (size_t b = 0; b < bucketCounts.size(); b++)
    {
        const int count = bucketCounts[b];
        if (count == 0)
            continue;
        const int p = (int)b / 3;
        const int tier = (int)b % 3;
        const PropPrototype& proto = prototypes[p];
        int tris = proto.triangles[tier];
        for (int t = tier; t >= 0 && tris == 0; t--)
            tris = proto.triangles[t];
        batches.push_back(InstanceBatch{p, tier, bucketOffsets[b] - count, count});
        stats.drawCalls += proto.instancingGroup.empty() ? proto.parts * count : proto.parts;
        stats.triangles += (std::int64_t)tris * count;
        stats.lodCounts[tier] += count;
        stats.visibleInstances += count;
    }
    stats.withinBudget = stats.drawCalls <= budgets.maxDrawCalls && stats.triangles <= budgets.maxTriangles;
    return stats;
}
} // namespace CyberSkate
