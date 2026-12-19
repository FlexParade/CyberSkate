#pragma once
// Heat (0..5 stars), patrol officer, chase units, busted / escape logic.
#include "DistrictContent.h"
#include "GameplayEvents.h"
#include <string>
#include <vector>

namespace CyberSkate
{
namespace Gameplay
{
enum class OfficerState
{
    Patrol,
    Chase
};

struct Officer
{
    GVec pos;
    OfficerState state = OfficerState::Patrol;
    int patrolIndex = 0;
    double bustTimer = 0.0;
};

struct PoliceTuning
{
    double sight = 28.0;
    double witnessSight = 20.0;
    double witnessBonus = 0.5;
    double patrolSpeed = 2.0;
    double chaseBase = 7.0;
    double chasePerLevel = 1.2;
    double chaseMax = 13.0;
    double bustRadius = 1.6;
    double bustSpeed = 6.0;  // rider slower than this can be cuffed
    double bustTime = 1.0;
    double escapeTime = 8.0; // seconds unseen to escape
    double heatDecay = 0.1;  // per second while unseen
    int maxUnits = 4;
};

class PoliceSystem
{
  public:
    void SetDistrict(const std::string& district, EventLog& log);
    void AddHeat(double amount, const std::string& reason, const GVec& where, EventLog& log);
    void Update(double dt, const GVec& riderPos, double riderSpeed, RiderMode mode, EventLog& log);
    int Level() const;
    bool Chasing() const { return chasing; }
    void Clear();
    double heat = 0.0;
    bool chasing = false;
    double lostTimer = 0.0;
    std::vector<Officer> officers;
    std::string district;
    PoliceTuning tuning;
    int spawnCursor = 0;

  private:
    void SpawnUnits(EventLog& log);
};
} // namespace Gameplay
} // namespace CyberSkate
