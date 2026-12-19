#include "ZoneManager.h"

namespace CyberSkate
{
ZoneManager::ZoneManager()
{
    currentZone = nullptr;
}

void ZoneManager::AddZone(const ZoneData& zone)
{
    zones.push_back(zone);
}

void ZoneManager::LoadZone(const std::string& id)
{
    ZoneData* found = nullptr;
    for (auto& zone : zones)
    {
        if (zone.id == id)
            found = &zone;
    }
    if (!found)
        return;
    if (currentZone && currentZone != found)
        currentZone->loaded = false;
    found->loaded = true;
    currentZone = found;
}

void ZoneManager::UnloadZone(const std::string& id)
{
    for (auto& zone : zones)
    {
        if (zone.id == id)
        {
            zone.loaded = false;
            if (currentZone == &zone)
                currentZone = nullptr;
        }
    }
}

ZoneData* ZoneManager::GetCurrentZone()
{
    return currentZone;
}

int ZoneManager::IndexOf(const std::string& id) const
{
    for (int i = 0; i < (int)zones.size(); i++)
    {
        if (zones[i].id == id)
            return i;
    }
    return -1;
}

const ZoneData* ZoneManager::GetZone(int index) const
{
    if (index < 0 || index >= (int)zones.size())
        return nullptr;
    return &zones[index];
}

void ZoneManager::Update() {}

void ZoneManager::UpdateStreaming(const Vector3& focus, const Vector3& velocity)
{
    streamer.Update(focus, velocity);
}
} // namespace CyberSkate
