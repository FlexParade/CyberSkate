#pragma once

namespace CyberSkate
{
enum class AnimationState
{
    Idle,
    Walk,
    Run,
    Skate,
    Jump,
    Fall,
    Land,
    Grind,
    Trick,
    Spray,
    Bail,
    // Pod 4 additions (appended so the original numeric values stay stable). They mirror the
    // Motion Lead's states: manual (tail/nose), wall-ride (banked, left/right), powerslide drift
    // and the BMX / e-bike / motorcycle ride + bunny-hop air states.
    Manual,
    WallRide,
    Powerslide,
    BikeRide,
    BikeAir
};
}
