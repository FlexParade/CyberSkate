#pragma once
// Pedestrians: walk routes, watch/cheer tricks, panic at speed, get knocked down.
#include "DistrictContent.h"
#include "GameplayEvents.h"
#include <string>
#include <vector>

namespace CyberSkate
{
namespace Gameplay
{
enum class PedState
{
    Walk,
    Watch,
    Panic,
    Knocked
};

const char* PedStateName(PedState s);

struct Pedestrian
{
    const PedRouteDef* route = nullptr;
    GVec pos;
    int target = 1;
    PedState state = PedState::Walk;
    double timer = 0.0;
    double fleeX = 0.0;
    double fleeZ = 0.0;
};

class PedestrianSystem
{
  public:
    void SetDistrict(const std::string& district);
    // returns true if the rider hit a pedestrian this frame (host should bail)
    bool Update(double dt, const RiderSnapshot& rider, EventLog& log);
    void OnTrick(const GVec& riderPos, EventLog& log);
    std::vector<Pedestrian> peds;
    double walkSpeed = 1.4;
    double panicSpeed = 4.0;
    double panicRadius = 6.0;
    double panicRiderSpeed = 9.0;
    double hitRadius = 0.9;
    double hitRiderSpeed = 4.0;
    double watchRadius = 10.0;
};
} // namespace Gameplay
} // namespace CyberSkate
