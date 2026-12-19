#pragma once
// Rival crew skaters: checkpoint races and territory retagging.
#include "DistrictContent.h"
#include "GameplayEvents.h"
#include <string>
#include <vector>

namespace CyberSkate
{
namespace Gameplay
{
class GraffitiSystem;

enum class RivalState
{
    Roam,
    Racing,
    Done
};

struct Rival
{
    const RivalDef* def = nullptr;
    GVec pos;
    RivalState state = RivalState::Roam;
    int rivalIndex = 1;  // next path point for the rival
    int playerIndex = 1; // next path point for the player
    double retagTimer = 0.0;
};

class RivalSystem
{
  public:
    void SetDistrict(const std::string& district);
    bool StartRace(const std::string& rivalId, EventLog& log);
    void Update(double dt, const GVec& riderPos, GraffitiSystem& graffiti, EventLog& log);
    Rival* Find(const std::string& id);
    std::vector<Rival> rivals;
    double checkpointRadius = 4.0;
    double retagInterval = 40.0;
};
} // namespace Gameplay
} // namespace CyberSkate
