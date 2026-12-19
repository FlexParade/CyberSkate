#include "FactionSystem.h"
#include "GraffitiSystem.h"
#include "RivalSystem.h"
#include <cmath>

namespace CyberSkate
{
namespace Gameplay
{
const char* SquadStateName(SquadState s)
{
    switch (s)
    {
    case SquadState::Patrol: return "patrol";
    case SquadState::Challenge: return "challenge";
    case SquadState::Cooldown: return "cooldown";
    case SquadState::Hunt: return "hunt";
    }
    return "patrol";
}

const std::vector<GVec>& SquadFormation()
{
    // x = leader-right, z = behind the leader (wedge: two flanks + tail)
    static const std::vector<GVec> f = {GVec(-1.4, 0, 1.4), GVec(1.4, 0, 1.4), GVec(0, 0, 2.8)};
    return f;
}

std::vector<GVec> SquadPatrol(const std::string& factionId, const std::string& district)
{
    const FactionData* f = FindFaction(factionId);
    if (!f) return {};
    for (const FactionPatrol& p : f->patrols)
    {
        if (p.district == district)
        {
            std::vector<GVec> pts;
            pts.reserve(p.points.size());
            for (const FactionPatrolPoint& pt : p.points)
                pts.push_back(GVec(pt.x, 0.0, pt.z));
            return pts;
        }
    }
    return {};
}

int FactionSystem::FactionIndex(const FactionData* f) const
{
    const std::vector<FactionData>& all = RivalFactions();
    for (size_t i = 0; i < all.size(); i++)
        if (&all[i] == f)
            return (int)i;
    return 0;
}

void FactionSystem::SetDistrict(const std::string& district, EventLog& log)
{
    const std::vector<FactionData>& all = RivalFactions();
    if (hostility.empty())
        for (const FactionData& f : all)
        {
            hostility.push_back((double)f.hostility);
            reputation.push_back(0);
        }
    for (const RivalSquad& s : squads)
        log.Emit(Ev::SquadDespawn, s.faction->name, 0.0);
    squads.clear();
    for (const FactionData& f : all)
    {
        if (f.homeDistrict != district && f.contestedDistrict != district)
            continue;
        RivalSquad s;
        s.faction = &f;
        s.district = district;
        s.patrol = SquadPatrol(f.name, district);
        if (s.patrol.empty())
            continue;
        int fi = FactionIndex(&f);
        s.hostility = hostility[fi];
        s.factionRep = reputation[fi];
        for (int m = 0; m < SquadSize; m++)
        {
            s.members[m].leader = m == 0;
            s.members[m].instanceIndex = m == 0 ? -1 : m - 1;
            s.members[m].model = m == 0 ? f.leaderModel : f.memberModel;
        }
        s.members[0].pos = s.patrol[0];
        double dx = s.patrol[1].x - s.patrol[0].x;
        double dz = s.patrol[1].z - s.patrol[0].z;
        double len = std::sqrt(dx * dx + dz * dz);
        s.members[0].dirX = dx / len;
        s.members[0].dirZ = dz / len;
        PlaceFormation(s);
        squads.push_back(s);
        log.Emit(Ev::SquadSpawn, f.name, (double)SquadSize);
    }
}

RivalSquad* FactionSystem::Find(const std::string& factionId)
{
    for (RivalSquad& s : squads)
        if (s.faction->name == factionId)
            return &s;
    return nullptr;
}

const RivalSquad* FactionSystem::Active() const
{
    for (const RivalSquad& s : squads)
        if (s.state == SquadState::Challenge)
            return &s;
    return nullptr;
}

int FactionSystem::InstancedMemberCount() const
{
    return (int)squads.size() * SquadMembers;
}

void FactionSystem::PlaceFormation(RivalSquad& s)
{
    const SquadMember& l = s.members[0];
    // leader-right = (-dirZ, dirX) rotated so that +x is to the leader's right; back = -dir
    double rx = -l.dirZ;
    double rz = l.dirX;
    const std::vector<GVec>& slots = SquadFormation();
    for (int m = 1; m < SquadSize; m++)
    {
        const GVec& o = slots[m - 1];
        s.members[m].pos.x = l.pos.x + rx * o.x - l.dirX * o.z;
        s.members[m].pos.y = l.pos.y;
        s.members[m].pos.z = l.pos.z + rz * o.x - l.dirZ * o.z;
        s.members[m].dirX = l.dirX;
        s.members[m].dirZ = l.dirZ;
    }
}

void FactionSystem::SetHostility(RivalSquad& s, double h, EventLog& log)
{
    h = Clamp(h, 0.0, 100.0);
    if (h == s.hostility)
        return;
    s.hostility = h;
    hostility[FactionIndex(s.faction)] = h;
    log.Emit(Ev::FactionHostility, s.faction->name, h);
}

void FactionSystem::Resolve(RivalSquad& s, bool won, GraffitiSystem& graffiti, EventLog& log)
{
    const FactionData& f = *s.faction;
    s.state = SquadState::Cooldown;
    s.cooldown = encounterCooldown;
    if (won)
    {
        s.wins++;
        s.factionRep += f.rewardRep;
        reputation[FactionIndex(s.faction)] = s.factionRep;
        pendingMoney += f.rewardMoney;
        pendingRep += f.rewardRep;
        log.Emit(Ev::FactionWon, f.name, (double)f.rewardMoney);
        SetHostility(s, s.hostility - 30.0, log);
        return;
    }
    s.losses++;
    SetHostility(s, s.hostility + 15.0, log);
    log.Emit(Ev::FactionLost, f.name, s.hostility);
    // territory consequence: the faction caps one of the player's walls in this district
    for (const TagSpotState& t : graffiti.spots)
        if (t.def->district == s.district && t.owner == graffiti.playerCrew && !t.def->restricted)
        {
            graffiti.RivalRetag(t.def->id, f.name, log);
            break;
        }
}

void FactionSystem::OnEvent(const GameplayEvent& e, GraffitiSystem& graffiti, RivalSystem& rivals,
                            EventLog& log)
{
    (void)rivals;
    for (RivalSquad& s : squads)
    {
        const FactionData& f = *s.faction;
        if (s.state == SquadState::Challenge)
        {
            double add = 0.0;
            if (f.challenge == CyberSkate::FactionChallenge::TrickBattle && e.type == Ev::Trick)
                add = e.value;
            else if (f.challenge == CyberSkate::FactionChallenge::TagWar && e.type == Ev::SprayComplete)
                add = 1.0;
            else if (f.challenge == CyberSkate::FactionChallenge::AirBattle && e.type == Ev::Land)
                add = 1.0;
            if (add > 0.0)
            {
                s.progress += add;
                log.Emit(Ev::FactionProgress, f.name, s.progress);
                if (s.progress >= f.challengeTarget)
                    Resolve(s, true, graffiti, log);
            }
            if (f.challenge == CyberSkate::FactionChallenge::Race && e.id == f.name)
            {
                if (e.type == Ev::RivalDefeated)
                {
                    s.progress = 1.0;
                    Resolve(s, true, graffiti, log);
                }
                else if (e.type == Ev::RivalWon)
                    Resolve(s, false, graffiti, log);
            }
            continue;
        }
        // territory pressure outside challenges
        if (e.type == Ev::SprayComplete)
        {
            for (const TagSpotState& t : graffiti.spots)
                if (t.def->id == e.id && t.def->district == s.district)
                    SetHostility(s, s.hostility + 5.0, log);
        }
        else if (e.type == Ev::TerritoryCaptured && e.id == s.district)
            SetHostility(s, s.hostility + 10.0, log);
    }
}

bool FactionSystem::Update(double dt, const RiderSnapshot& rider, bool missionActive, long playerRep,
                           GraffitiSystem& graffiti, RivalSystem& rivals, EventLog& log)
{
    bool knockdown = false;
    for (RivalSquad& s : squads)
    {
        const FactionData& f = *s.faction;
        SquadMember& l = s.members[0];
        if (s.cooldown > 0.0)
        {
            s.cooldown -= dt;
            if (s.cooldown <= 0.0)
            {
                s.cooldown = 0.0;
                s.state = SquadState::Patrol;
            }
        }
        if (s.state == SquadState::Challenge)
        {
            s.challengeTime -= dt;
            if (missionActive && f.challenge != CyberSkate::FactionChallenge::Race)
                Resolve(s, false, graffiti, log); // story missions pre-empt street challenges
            else if (s.challengeTime <= 0.0)
                Resolve(s, false, graffiti, log);
            else if (f.challenge == CyberSkate::FactionChallenge::Race)
            {
                if (const Rival* r = rivals.Find(f.name))
                {
                    l.pos = r->pos;
                    PlaceFormation(s);
                }
            }
            continue;
        }
        // movement: hunt the rider, or walk the patrol loop
        bool hunting = s.hostility >= HuntHostility && !missionActive && playerRep < f.respectRep;
        if (hunting && s.state != SquadState::Hunt && s.state != SquadState::Cooldown)
        {
            s.state = SquadState::Hunt;
            log.Emit(Ev::FactionHunt, f.name, s.hostility);
        }
        if (s.state == SquadState::Hunt && !hunting)
            s.state = SquadState::Patrol;
        GVec target = s.state == SquadState::Hunt ? rider.pos : s.patrol[s.patrolIndex];
        double speed = s.state == SquadState::Hunt ? f.huntSpeed : f.squadSpeed;
        double dx = target.x - l.pos.x;
        double dz = target.z - l.pos.z;
        double len = std::sqrt(dx * dx + dz * dz);
        double step = speed * dt;
        if (len > 1e-9)
        {
            l.dirX = dx / len;
            l.dirZ = dz / len;
        }
        if (len <= step)
        {
            l.pos.x = target.x;
            l.pos.z = target.z;
            if (s.state != SquadState::Hunt)
                s.patrolIndex = (s.patrolIndex + 1) % (int)s.patrol.size();
        }
        else
        {
            l.pos.x += l.dirX * step;
            l.pos.z += l.dirZ * step;
        }
        PlaceFormation(s);
        double d = Dist2D(rider.pos, l.pos);
        if (s.state == SquadState::Hunt)
        {
            bool grounded = rider.mode == RiderMode::Ground || rider.mode == RiderMode::Manual;
            if (d <= knockdownRadius && grounded)
            {
                log.Emit(Ev::FactionKnockdown, f.name, s.hostility);
                SetHostility(s, s.hostility - 20.0, log);
                s.state = SquadState::Cooldown;
                s.cooldown = encounterCooldown;
                knockdown = true;
            }
            continue;
        }
        if (s.state != SquadState::Patrol || missionActive || d > encounterRadius)
            continue;
        log.Emit(Ev::FactionEncounter, f.name, s.hostility);
        s.state = SquadState::Cooldown;
        s.cooldown = encounterCooldown;
        if (playerRep >= f.respectRep)
        {
            log.Emit(Ev::FactionRespect, f.name, (double)playerRep);
            continue;
        }
        if (s.hostility < ObserveHostility || Active() != nullptr)
        {
            log.Emit(Ev::FactionObserve, f.name, s.hostility);
            continue;
        }
        if (f.challenge == CyberSkate::FactionChallenge::Race && !rivals.StartRace(f.name, log))
        {
            log.Emit(Ev::FactionObserve, f.name, s.hostility);
            continue;
        }
        s.state = SquadState::Challenge;
        s.cooldown = 0.0;
        s.challengeTime = f.challengeTime;
        s.progress = 0.0;
        log.Emit(Ev::FactionChallenge, f.name, f.challengeTarget);
    }
    return knockdown;
}
} // namespace Gameplay
} // namespace CyberSkate
