#include "TrickDatabase.h"
#include "../Gameplay/TrickCatalog.h"

namespace CyberSkate
{
TrickDatabase::TrickDatabase() {}

static TrickType ToLegacy(Gameplay::TrickCategory c)
{
    switch (c)
    {
    case Gameplay::TrickCategory::Flip: return TrickType::Flip;
    case Gameplay::TrickCategory::Spin: return TrickType::Spin;
    case Gameplay::TrickCategory::Grab: return TrickType::Grab;
    case Gameplay::TrickCategory::Manual: return TrickType::Manual;
    case Gameplay::TrickCategory::Grind: return TrickType::Grind;
    case Gameplay::TrickCategory::WallRide: return TrickType::WallRide;
    default: return TrickType::Special;
    }
}

void TrickDatabase::LoadTricks()
{
    tricks.clear();
    // Original street-demo entries (Application check mode relies on these names).
    tricks.push_back({"Kickflip", TrickType::Flip, 100, 1.0f, true});
    tricks.push_back({"360 Spin", TrickType::Spin, 250, 2.0f, true});
    tricks.push_back({"Rail Grind", TrickType::Grind, 200, 1.5f, true});
    tricks.push_back({"Wall Ride", TrickType::WallRide, 400, 2.0f, true});
    // Full catalog, by HUD display name (shared with the WebDemo).
    for (const Gameplay::TrickDef& t : Gameplay::TrickTable())
        tricks.push_back({t.name, ToLegacy(t.category), t.baseScore, (float)t.difficulty, true});
}

TrickData TrickDatabase::GetTrick(std::string name)
{
    for (auto trick : tricks)
    {
        if (trick.name == name)
            return trick;
    }
    return TrickData();
}
} // namespace CyberSkate
