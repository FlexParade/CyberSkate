#include "MissionTracker.h"

namespace CyberSkate
{
MissionTracker::MissionTracker()
{
    completed = false;
}

void MissionTracker::SetObjective(const std::string& objective)
{
    currentObjective = objective;
    completed = false;
}

void MissionTracker::CompleteObjective()
{
    completed = true;
}

const std::string& MissionTracker::GetObjective() const
{
    return currentObjective;
}

bool MissionTracker::IsComplete() const
{
    return completed;
}
} // namespace CyberSkate
