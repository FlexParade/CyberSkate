#pragma once
// Trick catalog + trick selection / landing rules (C++ <-> WebDemo parity).
#include "GameplayTypes.h"
#include <string>
#include <vector>

namespace CyberSkate
{
namespace Gameplay
{
enum class TrickCategory
{
    Special,
    Flip,
    Grab,
    Spin,
    Grind,
    Manual,
    WallRide
};

const char* TrickCategoryName(TrickCategory c);

struct TrickDef
{
    std::string id;     // stable id (save data, missions)
    std::string name;   // HUD display name
    TrickCategory category;
    int baseScore;
    double difficulty;
    std::string clip;   // Rigging & Motion clip name
    std::string gear;   // "any" | "board" | "blades"
};

const std::vector<TrickDef>& TrickTable();
const TrickDef* FindTrick(const std::string& id);
const TrickDef* FindTrickByName(const std::string& name);

// Input -> trick selection (steer: -1..1, threshold 0.35)
const TrickDef& SelectFlip(double steer, bool boost);
const TrickDef& SelectGrab(double steer, bool boost, bool blades);
const TrickDef& SelectGrind(double steer, bool blades);
const TrickDef& SelectManual(double steer);

struct SpinResult
{
    std::string spinId; // "" when no rotation trick
    bool sloppy = false;
};
SpinResult ResolveSpin(double spinDegrees);

struct LandingResult
{
    bool bail = false;
    std::string name; // combined display name ("KICKFLIP 360"), may be empty
    int base = 0;
};
// pendingName/pendingBase: air trick started this jump (may be empty)
LandingResult ComposeLanding(const std::string& pendingName, int pendingBase, double spinDegrees,
                             bool popped, double speed);
} // namespace Gameplay
} // namespace CyberSkate
