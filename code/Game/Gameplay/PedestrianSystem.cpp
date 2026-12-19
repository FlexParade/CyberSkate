#include "PedestrianSystem.h"
#include <cmath>

namespace CyberSkate
{
namespace Gameplay
{
const char* PedStateName(PedState s)
{
    switch (s)
    {
    case PedState::Walk: return "walk";
    case PedState::Watch: return "watch";
    case PedState::Panic: return "panic";
    case PedState::Knocked: return "knocked";
    }
    return "walk";
}

void PedestrianSystem::SetDistrict(const std::string& district)
{
    peds.clear();
    for (const PedRouteDef& r : PedRoutes())
    {
        if (r.district != district || r.points.empty())
            continue;
        Pedestrian p;
        p.route = &r;
        p.pos = r.points[0];
        p.target = 1 % (int)r.points.size();
        peds.push_back(p);
    }
}

void PedestrianSystem::OnTrick(const GVec& riderPos, EventLog& log)
{
    bool cheered = false;
    for (Pedestrian& p : peds)
    {
        if (p.state != PedState::Walk || Dist2D(p.pos, riderPos) > watchRadius)
            continue;
        p.state = PedState::Watch;
        p.timer = 2.0;
        if (!cheered)
        {
            cheered = true;
            log.Emit(Ev::PedCheer, p.route->id, 0.0);
        }
    }
}

bool PedestrianSystem::Update(double dt, const RiderSnapshot& rider, EventLog& log)
{
    bool hit = false;
    for (Pedestrian& p : peds)
    {
        double d = Dist2D(p.pos, rider.pos);
        if (p.state == PedState::Knocked)
        {
            p.timer -= dt;
            if (p.timer <= 0.0)
                p.state = PedState::Walk;
            continue;
        }
        bool riderLow = rider.pos.y < 1.0 && rider.mode != RiderMode::Bail &&
                        rider.mode != RiderMode::Grind && rider.mode != RiderMode::Wall;
        if (!hit && riderLow && rider.speed > hitRiderSpeed && d < hitRadius)
        {
            p.state = PedState::Knocked;
            p.timer = 3.0;
            hit = true;
            log.Emit(Ev::PedHit, p.route->id, rider.speed);
            continue;
        }
        if (p.state != PedState::Panic && rider.speed > panicRiderSpeed && d < panicRadius)
        {
            p.state = PedState::Panic;
            p.timer = 2.5;
            double dx = p.pos.x - rider.pos.x;
            double dz = p.pos.z - rider.pos.z;
            double len = std::hypot(dx, dz);
            if (len < 1e-6)
            {
                dx = 1.0;
                dz = 0.0;
                len = 1.0;
            }
            p.fleeX = dx / len;
            p.fleeZ = dz / len;
            log.Emit(Ev::PedPanic, p.route->id, d);
        }
        if (p.state == PedState::Panic || p.state == PedState::Watch)
        {
            if (p.state == PedState::Panic)
            {
                p.pos.x += p.fleeX * panicSpeed * dt;
                p.pos.z += p.fleeZ * panicSpeed * dt;
            }
            p.timer -= dt;
            if (p.timer <= 0.0)
                p.state = PedState::Walk;
            continue;
        }
        const GVec& t = p.route->points[p.target];
        double dx = t.x - p.pos.x;
        double dz = t.z - p.pos.z;
        double len = std::hypot(dx, dz);
        double step = walkSpeed * dt;
        if (len <= step)
        {
            p.pos.x = t.x;
            p.pos.z = t.z;
            p.target = (p.target + 1) % (int)p.route->points.size();
        }
        else
        {
            p.pos.x += dx / len * step;
            p.pos.z += dz / len * step;
        }
    }
    return hit;
}
} // namespace Gameplay
} // namespace CyberSkate
