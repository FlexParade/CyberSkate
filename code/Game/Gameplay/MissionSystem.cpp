#include "MissionSystem.h"
#include "GraffitiSystem.h"
#include "TrickCatalog.h"
#include <cmath>
#include <cstdio>

namespace CyberSkate
{
namespace Gameplay
{
const char* MissionStatusName(MissionStatus s)
{
    switch (s)
    {
    case MissionStatus::Locked: return "locked";
    case MissionStatus::Available: return "available";
    case MissionStatus::Active: return "active";
    case MissionStatus::Completed: return "completed";
    case MissionStatus::Failed: return "failed";
    }
    return "locked";
}

MissionSystem::MissionSystem()
{
    Reset();
}

void MissionSystem::Reset()
{
    missions.clear();
    for (const MissionDef& def : Missions())
    {
        MissionRuntime m;
        m.def = &def;
        m.objectives.resize(def.objectives.size());
        missions.push_back(m);
    }
    activeIndex = -1;
    completedThisFrame.clear();
}

const MissionRuntime* MissionSystem::Find(const std::string& id) const
{
    for (const MissionRuntime& m : missions)
        if (m.def->id == id)
            return &m;
    return nullptr;
}

MissionRuntime* MissionSystem::Active()
{
    return activeIndex >= 0 ? &missions[activeIndex] : nullptr;
}

void MissionSystem::RefreshAvailability(long rep, EventLog& log)
{
    bool harborWasOpen = false;
    for (const MissionRuntime& m : missions)
        if (m.def->district == "Harbor" && m.status != MissionStatus::Locked)
            harborWasOpen = true;
    for (MissionRuntime& m : missions)
    {
        if (m.status != MissionStatus::Locked)
            continue;
        bool ok = rep >= m.def->minRep;
        for (const std::string& req : m.def->prerequisites)
        {
            const MissionRuntime* r = Find(req);
            if (!r || r->status != MissionStatus::Completed)
                ok = false;
        }
        if (!ok)
            continue;
        m.status = MissionStatus::Available;
        log.Emit(Ev::MissionUnlocked, m.def->id, 0.0);
        if (m.def->district == "Harbor" && !harborWasOpen)
        {
            harborWasOpen = true;
            log.Emit(Ev::DistrictUnlocked, "Harbor", 0.0);
        }
    }
}

bool MissionSystem::Start(const std::string& id, const GraffitiSystem& graffiti, EventLog& log)
{
    if (activeIndex >= 0)
        return false;
    for (int i = 0; i < (int)missions.size(); i++)
    {
        MissionRuntime& m = missions[i];
        if (m.def->id != id)
            continue;
        if (m.status != MissionStatus::Available && m.status != MissionStatus::Failed)
            return false;
        m.status = MissionStatus::Active;
        m.objectives.assign(m.def->objectives.size(), ObjectiveRuntime());
        m.timeLeft = m.def->timeLimit;
        m.warned = false;
        activeIndex = i;
        log.Emit(Ev::MissionStart, id, m.def->timeLimit);
        for (int o = 0; o < (int)m.def->objectives.size(); o++)
        {
            const ObjectiveDef& od = m.def->objectives[o];
            if (od.kind == ObjectiveKind::Tag && !od.target.empty())
            {
                const TagSpotState* s = graffiti.Find(od.target);
                if (s && s->owner == graffiti.playerCrew)
                    Progress(o, od.amount, log);
            }
        }
        CheckDone(log);
        return true;
    }
    return false;
}

void MissionSystem::Fail(const std::string& reason, EventLog& log)
{
    MissionRuntime* m = Active();
    if (!m)
        return;
    m->status = MissionStatus::Failed;
    log.Emit(Ev::MissionFailed, m->def->id, 0.0);
    (void)reason;
    activeIndex = -1;
}

void MissionSystem::Progress(int objective, double value, EventLog& log)
{
    MissionRuntime* m = Active();
    if (!m)
        return;
    ObjectiveRuntime& o = m->objectives[objective];
    const ObjectiveDef& def = m->def->objectives[objective];
    if (o.done)
        return;
    o.current = value;
    log.Emit(Ev::ObjectiveProgress, m->def->id + "#" + std::to_string(objective), value);
    if (o.current >= def.amount)
    {
        o.done = true;
        log.Emit(Ev::ObjectiveComplete, m->def->id + "#" + std::to_string(objective), def.amount);
    }
}

void MissionSystem::CheckDone(EventLog& log)
{
    MissionRuntime* m = Active();
    if (!m)
        return;
    for (const ObjectiveRuntime& o : m->objectives)
        if (!o.done)
            return;
    m->status = MissionStatus::Completed;
    log.Emit(Ev::MissionComplete, m->def->id, (double)m->def->reward.money);
    completedThisFrame.push_back(m->def);
    activeIndex = -1;
}

void MissionSystem::Update(double dt, const RiderSnapshot& rider, EventLog& log)
{
    MissionRuntime* m = Active();
    if (!m)
        return;
    for (int i = 0; i < (int)m->def->objectives.size(); i++)
    {
        const ObjectiveDef& od = m->def->objectives[i];
        ObjectiveRuntime& o = m->objectives[i];
        if (o.done)
            continue;
        if (od.kind == ObjectiveKind::ManualTime && rider.mode == RiderMode::Manual)
        {
            double before = o.current;
            o.current += dt;
            if (std::floor(o.current) > std::floor(before) || o.current >= od.amount)
                Progress(i, o.current, log);
        }
        else if (od.kind == ObjectiveKind::Checkpoints)
        {
            const RouteDef* route = FindRoute(od.target);
            int next = (int)o.current;
            if (route && next < (int)route->points.size() &&
                Dist2D(rider.pos, route->points[next]) <= route->radius)
            {
                log.Emit(Ev::Checkpoint, od.target, (double)(next + 1));
                Progress(i, (double)(next + 1), log);
            }
        }
    }
    CheckDone(log);
    m = Active();
    if (!m || m->def->timeLimit <= 0.0)
        return;
    m->timeLeft -= dt;
    if (!m->warned && m->timeLeft <= 10.0)
    {
        m->warned = true;
        log.Emit(Ev::TimerWarning, m->def->id, m->timeLeft);
    }
    if (m->timeLeft <= 0.0)
    {
        m->timeLeft = 0.0;
        Fail("timeout", log);
    }
}

static bool TrickMatches(const std::string& target, const std::string& name)
{
    if (target.empty() || target == name)
        return true;
    if (name.compare(0, target.size() + 1, target + " ") == 0)
        return true;
    const TrickDef* t = FindTrickByName(name);
    return t && target == TrickCategoryName(t->category);
}

void MissionSystem::OnEvent(const GameplayEvent& e, EventLog& log)
{
    MissionRuntime* m = Active();
    if (!m)
        return;
    if (e.type == Ev::Busted)
    {
        Fail("busted", log);
        return;
    }
    for (int i = 0; i < (int)m->def->objectives.size(); i++)
    {
        const ObjectiveDef& od = m->def->objectives[i];
        ObjectiveRuntime& o = m->objectives[i];
        if (o.done)
            continue;
        switch (od.kind)
        {
        case ObjectiveKind::Tricks:
            if (e.type == Ev::Trick && TrickMatches(od.target, e.id))
                Progress(i, o.current + 1.0, log);
            break;
        case ObjectiveKind::Grinds:
            if (e.type == Ev::GrindStart)
                Progress(i, o.current + 1.0, log);
            break;
        case ObjectiveKind::WallRides:
            if (e.type == Ev::WallRideStart)
                Progress(i, o.current + 1.0, log);
            break;
        case ObjectiveKind::Multiplier:
            if (e.type == Ev::ComboExtend && e.value > o.current)
                Progress(i, e.value, log);
            break;
        case ObjectiveKind::BankScore:
            if (e.type == Ev::ComboBanked && e.value > o.current)
                Progress(i, e.value, log);
            break;
        case ObjectiveKind::TotalScore:
            if (e.type == Ev::ComboBanked)
                Progress(i, o.current + e.value, log);
            break;
        case ObjectiveKind::Tag:
            if (e.type == Ev::SprayComplete)
            {
                const TagSpotDef* spot = nullptr;
                for (const TagSpotDef& s : TagSpots())
                    if (s.id == e.id)
                        spot = &s;
                if (od.target.empty() ? (spot && spot->district == m->def->district)
                                      : e.id == od.target)
                    Progress(i, o.current + 1.0, log);
            }
            break;
        case ObjectiveKind::Escape:
            if (e.type == Ev::ChaseEscaped)
                Progress(i, o.current + 1.0, log);
            break;
        case ObjectiveKind::Race:
            if (e.type == Ev::RivalDefeated && e.id == od.target)
                Progress(i, 1.0, log);
            else if (e.type == Ev::RivalWon && e.id == od.target)
            {
                Fail("race_lost", log);
                return;
            }
            break;
        default:
            break;
        }
    }
    CheckDone(log);
}

std::string MissionSystem::HudLine() const
{
    if (activeIndex < 0)
        return "Free skate";
    const MissionRuntime& m = missions[activeIndex];
    for (int i = 0; i < (int)m.def->objectives.size(); i++)
    {
        if (m.objectives[i].done)
            continue;
        const ObjectiveDef& od = m.def->objectives[i];
        char buf[160];
        std::snprintf(buf, sizeof(buf), "%s (%d/%d)", od.label.c_str(), (int)m.objectives[i].current,
                      (int)od.amount);
        return buf;
    }
    return m.def->title;
}
} // namespace Gameplay
} // namespace CyberSkate
