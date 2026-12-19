#include "GraffitiManager.h"

namespace CyberSkate
{
GraffitiManager::GraffitiManager()
{
    reputation = 0;
}

void GraffitiManager::AddLocation(GraffitiLocation location)
{
    locations.push_back(location);
}

bool GraffitiManager::Spray(std::string locationID)
{
    for (auto& location : locations)
    {
        if (location.id == locationID)
        {
            if (location.claimed)
                return false;
            location.claimed = true;
            reputation += 100;
            return true;
        }
    }
    return false;
}

int GraffitiManager::GetReputation()
{
    return reputation;
}
bool GraffitiManager::SprayProgress(std::string locationID, float dt, float sprayTime)
{
    int slot = -1;
    for (int i = 0; i < (int)progressIds.size(); i++)
        if (progressIds[i] == locationID)
            slot = i;
    if (slot < 0)
    {
        progressIds.push_back(locationID);
        progress.push_back(0.0f);
        slot = (int)progress.size() - 1;
    }
    progress[slot] += dt / (sprayTime > 0.0f ? sprayTime : 1.0f);
    if (progress[slot] < 1.0f)
        return false;
    progress[slot] = 1.0f;
    return Spray(locationID);
}

float GraffitiManager::GetProgress(const std::string& locationID) const
{
    for (int i = 0; i < (int)progressIds.size(); i++)
        if (progressIds[i] == locationID)
            return progress[i];
    return 0.0f;
}

int GraffitiManager::GetClaimedCount(int territoryID) const
{
    int n = 0;
    for (const auto& location : locations)
        if (location.claimed && location.territoryID == territoryID)
            n++;
    return n;
}
} // namespace CyberSkate
