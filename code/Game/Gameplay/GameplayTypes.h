#pragma once
// CyberSkate gameplay core - shared types.
// Mirrored 1:1 by WebDemo/game/gameplay/*.ts (see docs/gameplay-specs.md).
#include <cmath>
#include <cstdint>
#include <string>
#include <vector>

namespace CyberSkate
{
namespace Gameplay
{
struct GVec
{
    double x = 0.0;
    double y = 0.0;
    double z = 0.0;
    GVec() = default;
    GVec(double x_, double y_, double z_) : x(x_), y(y_), z(z_) {}
};

inline double Dist2D(const GVec& a, const GVec& b)
{
    return std::hypot(a.x - b.x, a.z - b.z);
}

inline double Clamp(double v, double lo, double hi)
{
    return v < lo ? lo : (v > hi ? hi : v);
}

enum class RiderMode
{
    Ground,
    Air,
    Grind,
    Wall,
    Manual,
    Bail
};

const char* RiderModeName(RiderMode mode);
RiderMode RiderModeFromName(const std::string& name);

struct RiderSnapshot
{
    GVec pos;
    double speed = 0.0;
    RiderMode mode = RiderMode::Ground;
};

struct GameplayInput
{
    double steer = 0.0; // -1 left .. +1 right, used for balance correction
    bool spray = false; // spray button held
};

// Deterministic LCG, identical in C++ and TypeScript.
class GameplayRandom
{
  public:
    explicit GameplayRandom(uint32_t seed = 1337u) : state(seed) {}
    uint32_t Next()
    {
        state = state * 1664525u + 1013904223u;
        return state;
    }
    double Uniform()
    {
        return (double)(Next() >> 8) / 16777216.0;
    }
    uint32_t state;
};
} // namespace Gameplay
} // namespace CyberSkate
