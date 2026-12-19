#pragma once
// Gameplay <-> large-world streaming glue (TECH_INTERFACE_SPECS §1.4 item 4, VISION §2D).
// * Feeds real district placements (tag spots, paint shops, rails, rival squads: 1 leader +
//   3 instanced members per faction) into WorldStreamer as instances.
// * Creates physics colliders when a ~100 m cell streams in and releases them when it unloads
//   (WorldStreamer::OnChunkLoaded / OnChunkUnloaded).
// Gameplay coordinates are district-local; DistrictOrigin() places each district in the city.
#include "../../Engine/World/WorldStreaming.h"
#include "../Physics/Collider.h"
#include <string>
#include <unordered_map>
#include <vector>

namespace CyberSkate
{
Vector3 DistrictOrigin(const std::string& district);

class GameplayStreaming
{
  public:
    // Adds gameplay prototypes + placements and installs the chunk hooks. Call before the
    // streamer's first Update (Finalize is called here). Safe to call once per streamer.
    void Attach(WorldStreamer& streamer);
    int ActiveColliders() const;
    int LoadedCells() const { return (int)cells.size(); }
    int CollidersCreated() const { return created; }
    int CollidersReleased() const { return released; }
    int PlacementCount() const { return placements; }
    int RivalLeaderPlacements() const { return leaders; }
    int RivalMemberPlacements() const { return members; }
    const std::vector<Collider>* CollidersIn(ChunkKey key) const;

  private:
    struct ProtoInfo
    {
        Vector3 size;
        ColliderType type;
    };
    std::unordered_map<ChunkKey, std::vector<Collider>, ChunkKeyHash> cells;
    std::vector<ProtoInfo> protoInfo; // indexed by prototype id (gameplay ones only)
    int firstProto = 0;
    int created = 0;
    int released = 0;
    int placements = 0;
    int leaders = 0;
    int members = 0;
    const WorldStreamer* world = nullptr;
};
} // namespace CyberSkate
