#include "CrewAI.h"

namespace CyberSkate
{
CrewAI::CrewAI()
{
    crewSize = 3;
    state = AIState::Idle;
}

void CrewAI::Patrol()
{
    state = AIState::Patrol;
}

void CrewAI::ChallengePlayer()
{
    state = AIState::Attack;
}

void CrewAI::Retreat()
{
    state = AIState::Flee;
}

AIState CrewAI::GetState() const
{
    return state;
}
} // namespace CyberSkate
