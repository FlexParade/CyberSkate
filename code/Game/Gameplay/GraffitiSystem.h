#pragma once
// Tag spots, spray progress, paint tank, crew territory & reputation.
#include "DistrictContent.h"
#include "GameplayEvents.h"
#include <string>
#include <vector>

namespace CyberSkate
{
namespace Gameplay
{
struct TagSpotState
{
    const TagSpotDef* def = nullptr;
    std::string owner;
    double progress = 0.0;
};

class GraffitiSystem
{
  public:
    GraffitiSystem();
    void Reset();
    void Update(double dt, const GVec& riderPos, bool sprayHeld, const std::string& district,
                EventLog& log);
    // rival crew paints over a spot (returns false if spot unknown / not player owned)
    bool RivalRetag(const std::string& spotId, const std::string& crew, EventLog& log);
    void AddRep(long amount, EventLog& log);
    double DistrictControl(const std::string& district) const;
    const TagSpotState* Find(const std::string& id) const;
    std::vector<TagSpotState> spots;
    double paint = 100.0;
    long rep = 0;
    long money = 0;
    long style = 0;
    int tier = 0;
    std::string activeSpot;
    bool emptyWarned = false;
    double paintRegen = 1.5; // % per second when not spraying
    std::string playerCrew = "player";

  private:
    TagSpotState* NearestOpen(const GVec& pos, const std::string& district);
    void Complete(TagSpotState& spot, EventLog& log);
};
} // namespace Gameplay
} // namespace CyberSkate
