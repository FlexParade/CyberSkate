#pragma once
// District missions: availability, objectives, timers, checkpoints, rewards.
#include "DistrictContent.h"
#include "GameplayEvents.h"
#include <string>
#include <vector>

namespace CyberSkate
{
namespace Gameplay
{
class GraffitiSystem;

enum class MissionStatus
{
    Locked,
    Available,
    Active,
    Completed,
    Failed
};

const char* MissionStatusName(MissionStatus s);

struct ObjectiveRuntime
{
    double current = 0.0;
    bool done = false;
};

struct MissionRuntime
{
    const MissionDef* def = nullptr;
    MissionStatus status = MissionStatus::Locked;
    std::vector<ObjectiveRuntime> objectives;
    double timeLeft = 0.0;
    bool warned = false;
};

class MissionSystem
{
  public:
    MissionSystem();
    void Reset();
    void RefreshAvailability(long rep, EventLog& log);
    bool Start(const std::string& id, const GraffitiSystem& graffiti, EventLog& log);
    void Fail(const std::string& reason, EventLog& log);
    void Update(double dt, const RiderSnapshot& rider, EventLog& log);
    void OnEvent(const GameplayEvent& e, EventLog& log);
    MissionRuntime* Active();
    const MissionRuntime* Find(const std::string& id) const;
    std::string HudLine() const;
    std::vector<MissionRuntime> missions;
    std::vector<const MissionDef*> completedThisFrame;
    int activeIndex = -1;

  private:
    void Progress(int objective, double value, EventLog& log);
    void CheckDone(EventLog& log);
};
} // namespace Gameplay
} // namespace CyberSkate
