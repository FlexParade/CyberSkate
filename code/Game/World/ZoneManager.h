#pragma once
#include "ZoneData.h"
#include "../../Engine/World/WorldStreaming.h"
#include <vector>

namespace CyberSkate
{
class ZoneManager
{
  public:
    ZoneManager();
    void AddZone(const ZoneData& zone);
    void LoadZone(const std::string& id);
    void UnloadZone(const std::string& id);
    ZoneData* GetCurrentZone();
    int IndexOf(const std::string& id) const;
    const ZoneData* GetZone(int index) const;
    void Update();
    // Large-world streaming (VISION_AND_SPECS §2D): ~100 m cells, 3x3 active ring,
    // budgeted loads, collider unload via WorldStreamer::OnChunkUnloaded.
    void UpdateStreaming(const Vector3& focus, const Vector3& velocity);
    WorldStreamer& Streaming() { return streamer; }
    const WorldStreamer& Streaming() const { return streamer; }

  private:
    std::vector<ZoneData> zones;
    ZoneData* currentZone;
    WorldStreamer streamer;
};
} // namespace CyberSkate
