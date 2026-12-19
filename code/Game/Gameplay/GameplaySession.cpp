#include "GameplaySession.h"
#include <cmath>

namespace CyberSkate
{
namespace Gameplay
{
const char* RiderModeName(RiderMode mode)
{
    switch (mode)
    {
    case RiderMode::Ground: return "ground";
    case RiderMode::Air: return "air";
    case RiderMode::Grind: return "grind";
    case RiderMode::Wall: return "wall";
    case RiderMode::Manual: return "manual";
    case RiderMode::Bail: return "bail";
    }
    return "ground";
}

RiderMode RiderModeFromName(const std::string& name)
{
    if (name == "air") return RiderMode::Air;
    if (name == "grind") return RiderMode::Grind;
    if (name == "wall") return RiderMode::Wall;
    if (name == "manual") return RiderMode::Manual;
    if (name == "bail") return RiderMode::Bail;
    return RiderMode::Ground;
}

GameplaySession::GameplaySession(uint32_t seed) : rng(seed)
{
    combo.SetLog(&log);
    missions.RefreshAvailability(graffiti.rep, log);
    EnterDistrict("Downtown");
}

void GameplaySession::EnterDistrict(const std::string& id)
{
    district = id;
    police.SetDistrict(id, log);
    peds.SetDistrict(id);
    rivals.SetDistrict(id);
    factions.SetDistrict(id, log);
    log.Emit(Ev::DistrictEnter, id, graffiti.DistrictControl(id));
}

bool GameplaySession::StartMission(const std::string& id)
{
    const MissionDef* def = FindMissionDef(id);
    if (!def)
        return false;
    if (def->district != district)
        EnterDistrict(def->district);
    if (!missions.Start(id, graffiti, log))
        return false;
    for (const ObjectiveDef& o : def->objectives)
        if (o.kind == ObjectiveKind::Race)
            rivals.StartRace(o.target, log);
    return true;
}

long GameplaySession::AddTrick(const std::string& name, int base, double difficulty)
{
    long pts = combo.Add(name, base, difficulty);
    peds.OnTrick(lastPos, log);
    return pts;
}

long GameplaySession::AddTrickById(const std::string& id)
{
    const TrickDef* t = FindTrick(id);
    if (!t)
        return 0;
    return AddTrick(t->name, t->baseScore, t->difficulty);
}

LandingResult GameplaySession::Land(const std::string& pendingName, int pendingBase,
                                    double spinDegrees, bool popped, double speed)
{
    LandingResult r = ComposeLanding(pendingName, pendingBase, spinDegrees, popped, speed);
    if (r.bail)
        Bail("sloppy_landing");
    else if (!r.name.empty())
        AddTrick(r.name, r.base, 1.0);
    return r;
}

void GameplaySession::Bail(const std::string& reason)
{
    (void)reason;
    modeBailed = true;
    combo.Bail();
    manualBalance.Stop();
    grindBalance.Stop();
}

bool GameplaySession::ConsumeBailRequest()
{
    bool b = bailRequested;
    bailRequested = false;
    return b;
}

bool GameplaySession::ConsumeRespawnRequest()
{
    bool b = respawnRequested;
    respawnRequested = false;
    return b;
}

std::vector<GameplayEvent> GameplaySession::DrainEvents()
{
    Settle(lastRider);
    processed = 0;
    return log.Drain();
}

long GameplaySession::Money() const
{
    long m = graffiti.money + missionMoney + factionMoney - fines;
    return m < 0 ? 0 : m;
}

void GameplaySession::HandleTransitions(const RiderSnapshot& rider, const GameplayInput& input)
{
    RiderMode cur = rider.mode;
    RiderMode prev = prevMode;
    if (cur == prev)
    {
        return;
    }
    if (prev == RiderMode::Manual)
    {
        log.Emit(Ev::ManualEnd, "", modeTime);
        manualBalance.Stop();
        if (cur != RiderMode::Bail && !modeBailed && modeTime >= 0.5)
        {
            const TrickDef& m = SelectManual(input.steer);
            AddTrick(m.name, (int)std::lround(m.baseScore + 80.0 * modeTime), m.difficulty);
        }
    }
    if (prev == RiderMode::Grind)
    {
        log.Emit(Ev::GrindEnd, "", modeTime);
        grindBalance.Stop();
    }
    if (prev == RiderMode::Wall)
        log.Emit(Ev::WallRideEnd, "", modeTime);
    if (prev == RiderMode::Air && (cur == RiderMode::Ground || cur == RiderMode::Manual))
        log.Emit(Ev::Land, "", rider.speed);
    double nudge = (rng.Uniform() < 0.5 ? -1.0 : 1.0) * 0.05;
    if (cur == RiderMode::Manual)
    {
        log.Emit(Ev::ManualStart, "", rider.speed);
        manualBalance.Start(ManualBalanceTuning(), nudge, "manual");
    }
    else if (cur == RiderMode::Grind)
    {
        log.Emit(Ev::GrindStart, "", rider.speed);
        grindBalance.Start(GrindBalanceTuning(), nudge, "grind");
    }
    else if (cur == RiderMode::Wall)
        log.Emit(Ev::WallRideStart, "", rider.speed);
    else if (cur == RiderMode::Air)
        log.Emit(Ev::AirStart, "", rider.speed);
    modeTime = 0.0;
    modeBailed = false;
    prevMode = cur;
}

void GameplaySession::ProcessEvents(const RiderSnapshot& rider)
{
    while (processed < log.events.size())
    {
        GameplayEvent e = log.events[processed];
        processed++;
        if (e.type == Ev::Crime)
            police.AddHeat(e.value, e.id, rider.pos, log);
        else if (e.type == Ev::Busted)
        {
            fines += (long)e.value;
            combo.Bail();
            manualBalance.Stop();
            grindBalance.Stop();
            respawnRequested = true;
        }
        missions.OnEvent(e, log);
        factions.OnEvent(e, graffiti, rivals, log);
    }
}

void GameplaySession::Update(double dt, const RiderSnapshot& rider, const GameplayInput& input)
{
    log.time += dt;
    lastPos = rider.pos;
    lastRider = rider;
    HandleTransitions(rider, input);
    modeTime += dt;
    if (rider.mode == RiderMode::Manual && manualBalance.active &&
        manualBalance.Update(dt, input.steer, &log))
    {
        Bail("manual_balance");
        bailRequested = true;
    }
    if (rider.mode == RiderMode::Grind && grindBalance.active &&
        grindBalance.Update(dt, input.steer, &log))
    {
        Bail("grind_balance");
        bailRequested = true;
    }
    combo.Tick(dt, rider.mode == RiderMode::Ground);
    bool canSpray = rider.mode == RiderMode::Ground || rider.mode == RiderMode::Manual;
    graffiti.Update(dt, rider.pos, input.spray && canSpray, district, log);
    if (peds.Update(dt, rider, log))
    {
        Bail("ped_hit");
        bailRequested = true;
        log.Emit(Ev::Crime, "ped_hit", 0.6);
    }
    ProcessEvents(rider);
    police.Update(dt, rider.pos, rider.speed, rider.mode, log);
    rivals.Update(dt, rider.pos, graffiti, log);
    if (factions.Update(dt, rider, missions.activeIndex >= 0, graffiti.rep, graffiti, rivals, log))
    {
        Bail("faction_knockdown");
        bailRequested = true;
    }
    missions.Update(dt, rider, log);
    Settle(rider);
}

void GameplaySession::Settle(const RiderSnapshot& rider)
{
    ProcessEvents(rider);
    for (const MissionDef* def : missions.completedThisFrame)
    {
        missionMoney += def->reward.money;
        missionStyle += def->reward.style;
        graffiti.AddRep(def->reward.rep, log);
        if (!def->reward.unlock.empty())
            unlocks.push_back(def->reward.unlock);
    }
    missions.completedThisFrame.clear();
    if (factions.pendingMoney != 0 || factions.pendingRep != 0)
    {
        factionMoney += factions.pendingMoney;
        graffiti.AddRep(factions.pendingRep, log);
        factions.pendingMoney = 0;
        factions.pendingRep = 0;
    }
    missions.RefreshAvailability(graffiti.rep, log);
    ProcessEvents(rider);
}

HudState GameplaySession::Hud() const
{
    HudState h;
    h.score = combo.score;
    h.comboPot = combo.pot;
    h.multiplier = combo.multiplier;
    h.comboTimer = combo.timer;
    h.comboLine = combo.line;
    if (manualBalance.active)
    {
        h.balancing = true;
        h.balance = manualBalance.value;
    }
    else if (grindBalance.active)
    {
        h.balancing = true;
        h.balance = grindBalance.value;
    }
    h.paint = graffiti.paint;
    h.sprayTarget = graffiti.activeSpot;
    if (const TagSpotState* s = graffiti.Find(graffiti.activeSpot))
        h.sprayProgress = s->progress;
    h.heat = police.Level();
    h.rep = graffiti.rep;
    h.repTier = RepTiers()[graffiti.tier].name;
    h.money = Money();
    h.mission = missions.HudLine();
    if (missions.activeIndex >= 0)
        h.missionTime = missions.missions[missions.activeIndex].timeLeft;
    h.district = district;
    h.territory = graffiti.DistrictControl(district);
    if (const RivalSquad* sq = factions.Active())
    {
        h.rivalFaction = sq->faction->name;
        h.rivalChallenge = FactionChallengeName(sq->faction->challenge);
        h.rivalProgress = sq->progress;
        h.rivalTarget = sq->faction->challengeTarget;
        h.rivalTime = sq->challengeTime;
    }
    return h;
}
} // namespace Gameplay
} // namespace CyberSkate
