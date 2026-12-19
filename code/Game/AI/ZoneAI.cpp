#include "ZoneAI.h"

namespace CyberSkate
{
ZoneAI::ZoneAI() : difficulty(1) {}

void ZoneAI::SetZoneDifficulty(int level)
{
    difficulty = level < 1 ? 1 : (level > 5 ? 5 : level);
}

int ZoneAI::GetDifficulty()
{
    return difficulty;
}

int ZoneAI::PedestrianBudget() const
{
    return 3 + difficulty;
}

int ZoneAI::PoliceBudget() const
{
    return difficulty < 4 ? difficulty : 4;
}
} // namespace CyberSkate
