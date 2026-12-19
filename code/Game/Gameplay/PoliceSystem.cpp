#include "PoliceSystem.h"
#include <cmath>

namespace CyberSkate
{
namespace Gameplay
{
static void MoveToward(GVec& p, const GVec& target, double maxStep)
{
    double dx = target.x - p.x;
    double dz = target.z - p.z;
    double d = std::hypot(dx, dz);
    if (d <= maxStep || d < 1e-9)
    {
        p.x = target.x;
        p.z = target.z;
        return;
    }
    p.x += dx / d * maxStep;
    p.z += dz / d * maxStep;
}

int PoliceSystem::Level() const
{
    int l = (int)std::floor(heat);
    return l < 0 ? 0 : (l > 5 ? 5 : l);
}

void PoliceSystem::Clear()
{
    heat = 0.0;
    chasing = false;
    lostTimer = 0.0;
    officers.clear();
    spawnCursor = 0;
    const DistrictDef* d = FindDistrict(district);
    if (d && d->policeArea && !d->patrolRoute.empty())
    {
        Officer patrol;
        patrol.pos = d->patrolRoute[0];
        patrol.patrolIndex = 1 % (int)d->patrolRoute.size();
        officers.push_back(patrol);
    }
}

void PoliceSystem::SetDistrict(const std::string& id, EventLog&)
{
    district = id;
    Clear();
}

void PoliceSystem::AddHeat(double amount, const std::string& reason, const GVec& where,
                           EventLog& log)
{
    int before = Level();
    double total = amount;
    for (const Officer& o : officers)
    {
        if (Dist2D(o.pos, where) <= tuning.witnessSight)
        {
            total += tuning.witnessBonus;
            break;
        }
    }
    heat += total;
    if (heat > 5.0)
        heat = 5.0;
    int after = Level();
    if (after > before)
        log.Emit(Ev::HeatUp, reason, (double)after);
    if (after >= 1)
        SpawnUnits(log);
}

void PoliceSystem::SpawnUnits(EventLog& log)
{
    const DistrictDef* d = FindDistrict(district);
    int want = Level();
    if (want > tuning.maxUnits)
        want = tuning.maxUnits;
    for (Officer& o : officers)
        o.state = OfficerState::Chase;
    while ((int)officers.size() < want && d && !d->policeSpawns.empty())
    {
        Officer o;
        o.pos = d->policeSpawns[spawnCursor % d->policeSpawns.size()];
        o.state = OfficerState::Chase;
        spawnCursor++;
        officers.push_back(o);
    }
    if (!chasing)
    {
        chasing = true;
        lostTimer = 0.0;
        log.Emit(Ev::ChaseStart, district, (double)Level());
    }
}

void PoliceSystem::Update(double dt, const GVec& riderPos, double riderSpeed, RiderMode mode,
                          EventLog& log)
{
    const DistrictDef* d = FindDistrict(district);
    bool seen = false;
    int level = Level();
    double chaseSpeed = tuning.chaseBase + tuning.chasePerLevel * level;
    if (chaseSpeed > tuning.chaseMax)
        chaseSpeed = tuning.chaseMax;
    for (Officer& o : officers)
    {
        if (o.state == OfficerState::Patrol)
        {
            if (d && !d->patrolRoute.empty())
            {
                const GVec& target = d->patrolRoute[o.patrolIndex];
                MoveToward(o.pos, target, tuning.patrolSpeed * dt);
                if (Dist2D(o.pos, target) < 0.05)
                    o.patrolIndex = (o.patrolIndex + 1) % (int)d->patrolRoute.size();
            }
            continue;
        }
        MoveToward(o.pos, riderPos, chaseSpeed * dt);
        double dist = Dist2D(o.pos, riderPos);
        if (dist <= tuning.sight)
            seen = true;
        bool catchable = riderSpeed < tuning.bustSpeed || mode == RiderMode::Bail;
        if (dist <= tuning.bustRadius && catchable)
            o.bustTimer += dt;
        else
            o.bustTimer = o.bustTimer > dt ? o.bustTimer - dt : 0.0;
        if (o.bustTimer >= tuning.bustTime)
        {
            log.Emit(Ev::Busted, district, (double)(100 * (level > 0 ? level : 1)));
            Clear();
            return;
        }
    }
    if (!chasing)
        return;
    if (seen)
    {
        lostTimer = 0.0;
        return;
    }
    lostTimer += dt;
    int before = Level();
    heat -= tuning.heatDecay * dt;
    if (heat < 0.0)
        heat = 0.0;
    if (Level() < before)
        log.Emit(Ev::HeatDown, district, (double)Level());
    if (lostTimer >= tuning.escapeTime)
    {
        log.Emit(Ev::ChaseEscaped, district, (double)(before > 0 ? before : 1));
        Clear();
    }
}
} // namespace Gameplay
} // namespace CyberSkate
