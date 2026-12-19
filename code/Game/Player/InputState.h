#pragma once

namespace CyberSkate
{
struct InputState
{
    bool jump = false;
    bool push = false;
    bool brake = false;
    bool grind = false;
    bool endGrind = false;
    bool wallRide = false;
    bool endWallRide = false;
    bool manual = false;
    bool trick = false;
    bool toggleAutoTrick = false;
    bool boost = false;
    bool crash = false;
    bool spray = false;
    bool toggleStance = false;
    bool toggleGear = false;
    float steer = 0.0f;
};
} // namespace CyberSkate
