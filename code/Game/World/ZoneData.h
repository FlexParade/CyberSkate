#pragma once
#include "ZoneType.h"
#include "ZoneConnection.h"
#include "SpawnPoint.h"
#include <string>
#include <vector>

namespace CyberSkate
{
struct ZoneData
{
    std::string id;
    std::string displayName;
    ZoneType type;
    std::vector<ZoneConnection> connections;
    std::vector<SpawnPoint> spawnPoints;
    int recommendedLevel = 1;
    bool loaded = false;
};
} // namespace CyberSkate
