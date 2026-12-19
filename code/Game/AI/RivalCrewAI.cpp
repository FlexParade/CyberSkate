#include "RivalCrewAI.h"

namespace CyberSkate
{
RivalCrewAI::RivalCrewAI()
    : aggression(1), hostility(40), playerRep(0), mood("observe"), respectRep(1500)
{
}

RivalCrewAI::RivalCrewAI(const FactionData& f)
    : aggression(1), hostility(f.hostility), playerRep(0), mood("observe"), faction(f.name),
      leaderModel(f.leaderModel), memberModel(f.memberModel), instancingGroup(f.instancingGroup),
      respectRep(f.respectRep)
{
    Refresh();
}

void RivalCrewAI::ChallengePlayer()
{
    mood = "challenge";
    aggression = aggression < 2 ? 2 : aggression;
}

void RivalCrewAI::DefendTerritory()
{
    mood = "defend";
    aggression = aggression < 3 ? 3 : aggression;
}

void RivalCrewAI::ChasePlayer()
{
    mood = "chase";
    aggression = 4;
}

void RivalCrewAI::Refresh()
{
    // RivalTerritory.txt: friendly -> observe, hostile -> challenge -> rival mission;
    // §2E: hostility >= 90 -> the squad hunts the rider.
    if (playerRep >= respectRep)
    {
        mood = "respect";
        aggression = 0;
    }
    else if (hostility >= (int)HuntHostility)
        ChasePlayer();
    else if (hostility >= 60)
    {
        mood = "defend";
        aggression = 3;
    }
    else if (hostility >= (int)ObserveHostility)
    {
        mood = "challenge";
        aggression = 2;
    }
    else
    {
        mood = "observe";
        aggression = 1;
    }
}

void RivalCrewAI::SetPlayerReputation(int rep)
{
    playerRep = rep;
    if (faction.empty())
    {
        // legacy crew (no faction data): rep alone sets the attitude
        if (rep >= 1500)
        {
            mood = "respect";
            aggression = 0;
        }
        else if (rep >= 500)
            ChallengePlayer();
        else
        {
            mood = "observe";
            aggression = 1;
        }
        return;
    }
    Refresh();
}

void RivalCrewAI::SetHostility(int h)
{
    hostility = h < 0 ? 0 : (h > 100 ? 100 : h);
    Refresh();
}

int RivalCrewAI::GetAggression() const { return aggression; }
int RivalCrewAI::GetHostility() const { return hostility; }
std::string RivalCrewAI::GetMood() const { return mood; }
const std::string& RivalCrewAI::GetFaction() const { return faction; }
int RivalCrewAI::GetSquadSize() const { return SquadSize; }
int RivalCrewAI::GetInstancedMembers() const { return SquadMembers; }
const std::string& RivalCrewAI::GetLeaderModel() const { return leaderModel; }
const std::string& RivalCrewAI::GetMemberModel() const { return memberModel; }
const std::string& RivalCrewAI::GetInstancingGroup() const { return instancingGroup; }
} // namespace CyberSkate
