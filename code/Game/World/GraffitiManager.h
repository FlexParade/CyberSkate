#pragma once
#include "GraffitiData.h"
#include "GraffitiLocation.h"
#include <vector>

namespace CyberSkate
{
class GraffitiManager
{
  public:
    GraffitiManager();
    void AddLocation(GraffitiLocation location);
    bool Spray(std::string locationID);
    int GetReputation();
    // Hold-to-spray: advances progress on a location; returns true when completed.
    bool SprayProgress(std::string locationID, float dt, float sprayTime = 1.2f);
    float GetProgress(const std::string& locationID) const;
    int GetClaimedCount(int territoryID) const;

  private:
    std::vector<GraffitiLocation> locations;
    std::vector<GraffitiData> styles;
    int reputation;
    std::vector<std::string> progressIds;
    std::vector<float> progress;
};
} // namespace CyberSkate
