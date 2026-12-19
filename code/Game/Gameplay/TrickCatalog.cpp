#include "TrickCatalog.h"
#include <cmath>

namespace CyberSkate
{
namespace Gameplay
{
const char* TrickCategoryName(TrickCategory c)
{
    switch (c)
    {
    case TrickCategory::Special: return "special";
    case TrickCategory::Flip: return "flip";
    case TrickCategory::Grab: return "grab";
    case TrickCategory::Spin: return "spin";
    case TrickCategory::Grind: return "grind";
    case TrickCategory::Manual: return "manual";
    case TrickCategory::WallRide: return "wallride";
    }
    return "special";
}

const std::vector<TrickDef>& TrickTable()
{
    static const std::vector<TrickDef> table = {
        {"ollie", "OLLIE", TrickCategory::Special, 100, 1.0, "trick_ollie", "any"},
        {"nollie", "NOLLIE", TrickCategory::Special, 120, 1.0, "trick_nollie", "board"},
        {"transfer", "TRANSFER", TrickCategory::Special, 150, 1.2, "trick_transfer", "any"},
        {"kickflip", "KICKFLIP", TrickCategory::Flip, 200, 1.0, "flip_kickflip", "board"},
        {"heelflip", "HEELFLIP", TrickCategory::Flip, 260, 1.0, "flip_heelflip", "board"},
        {"shuvit", "SHUVIT", TrickCategory::Flip, 180, 1.0, "flip_shuvit", "board"},
        {"360_flip", "360 FLIP", TrickCategory::Flip, 480, 1.0, "flip_360flip", "board"},
        {"laser_flip", "LASER FLIP", TrickCategory::Flip, 480, 1.0, "flip_laserflip", "board"},
        {"impossible", "IMPOSSIBLE", TrickCategory::Flip, 420, 1.0, "flip_impossible", "board"},
        {"indy", "INDY", TrickCategory::Grab, 220, 1.0, "grab_indy", "any"},
        {"melon", "MELON", TrickCategory::Grab, 240, 1.0, "grab_melon", "any"},
        {"stalefish", "STALEFISH", TrickCategory::Grab, 300, 1.0, "grab_stalefish", "board"},
        {"method", "METHOD", TrickCategory::Grab, 320, 1.0, "grab_method", "board"},
        {"japan", "JAPAN", TrickCategory::Grab, 350, 1.0, "grab_japan", "any"},
        {"mute_grab", "MUTE GRAB", TrickCategory::Grab, 260, 1.0, "grab_mute", "blades"},
        {"spin_180", "180", TrickCategory::Spin, 300, 1.0, "spin_180", "any"},
        {"spin_360", "360", TrickCategory::Spin, 750, 1.0, "spin_360", "any"},
        {"spin_540", "540", TrickCategory::Spin, 1100, 1.0, "spin_540", "any"},
        {"spin_720", "720", TrickCategory::Spin, 1500, 1.0, "spin_720", "any"},
        {"grind_5050", "GRIND", TrickCategory::Grind, 250, 1.5, "grind_5050", "board"},
        {"boardslide", "BOARDSLIDE", TrickCategory::Grind, 280, 1.5, "grind_boardslide", "board"},
        {"crooked", "CROOKED", TrickCategory::Grind, 320, 1.6, "grind_crooked", "board"},
        {"smith", "SMITH", TrickCategory::Grind, 340, 1.7, "grind_smith", "board"},
        {"soul", "SOUL", TrickCategory::Grind, 260, 1.5, "grind_soul", "blades"},
        {"royale", "ROYALE", TrickCategory::Grind, 300, 1.6, "grind_royale", "blades"},
        {"makio", "MAKIO", TrickCategory::Grind, 340, 1.7, "grind_makio", "blades"},
        {"manual", "MANUAL", TrickCategory::Manual, 120, 1.0, "manual_balance", "any"},
        {"nose_manual", "NOSE MANUAL", TrickCategory::Manual, 160, 1.1, "manual_nose", "board"},
        {"wallride", "WALL", TrickCategory::WallRide, 400, 2.0, "wallride_loop", "any"},
        {"wallie", "WALLIE", TrickCategory::WallRide, 300, 1.5, "wallride_wallie", "any"},
    };
    return table;
}

const TrickDef* FindTrick(const std::string& id)
{
    for (const TrickDef& t : TrickTable())
        if (t.id == id)
            return &t;
    return nullptr;
}

const TrickDef* FindTrickByName(const std::string& name)
{
    for (const TrickDef& t : TrickTable())
        if (t.name == name)
            return &t;
    return nullptr;
}

static const double kSteerThreshold = 0.35;

const TrickDef& SelectFlip(double steer, bool boost)
{
    if (boost)
        return *FindTrick(steer > kSteerThreshold ? "laser_flip" : "360_flip");
    if (steer > kSteerThreshold)
        return *FindTrick("heelflip");
    if (steer < -kSteerThreshold)
        return *FindTrick("shuvit");
    return *FindTrick("kickflip");
}

const TrickDef& SelectGrab(double steer, bool boost, bool blades)
{
    if (boost)
        return *FindTrick(steer > kSteerThreshold || blades ? "japan" : "method");
    if (steer > kSteerThreshold)
        return *FindTrick("melon");
    if (steer < -kSteerThreshold)
        return *FindTrick(blades ? "mute_grab" : "stalefish");
    return *FindTrick(blades ? "mute_grab" : "indy");
}

const TrickDef& SelectGrind(double steer, bool blades)
{
    if (blades)
    {
        if (steer > kSteerThreshold)
            return *FindTrick("royale");
        if (steer < -kSteerThreshold)
            return *FindTrick("makio");
        return *FindTrick("soul");
    }
    if (steer > kSteerThreshold)
        return *FindTrick("boardslide");
    if (steer < -kSteerThreshold)
        return *FindTrick("crooked");
    return *FindTrick("grind_5050");
}

const TrickDef& SelectManual(double steer)
{
    return *FindTrick(steer < -kSteerThreshold ? "nose_manual" : "manual");
}

SpinResult ResolveSpin(double spinDegrees)
{
    SpinResult r;
    double deg = std::fabs(spinDegrees);
    double wrapped = std::fmod(std::fmod(deg, 360.0) + 360.0, 360.0);
    double toStraight = wrapped < 360.0 - wrapped ? wrapped : 360.0 - wrapped;
    double toFakie = std::fabs(wrapped - 180.0);
    r.sloppy = deg > 80.0 && toStraight > 40.0 && toFakie > 40.0;
    if (r.sloppy)
        return r;
    if (deg >= 660.0 && toStraight <= 40.0)
        r.spinId = "spin_720";
    else if (deg >= 300.0 && toStraight <= 40.0)
        r.spinId = "spin_360";
    else if (deg >= 480.0 && toFakie <= 40.0)
        r.spinId = "spin_540";
    else if (deg >= 120.0 && toFakie <= 40.0)
        r.spinId = "spin_180";
    return r;
}

LandingResult ComposeLanding(const std::string& pendingName, int pendingBase, double spinDegrees,
                             bool popped, double speed)
{
    LandingResult out;
    SpinResult spin = ResolveSpin(spinDegrees);
    if (spin.sloppy)
    {
        out.bail = true;
        return out;
    }
    out.name = pendingName;
    out.base = pendingBase;
    if (!spin.spinId.empty())
    {
        const TrickDef* s = FindTrick(spin.spinId);
        out.name = out.name.empty() ? s->name : out.name + " " + s->name;
        out.base += s->baseScore;
    }
    else if (out.name.empty() && popped && speed > 6.0)
    {
        const TrickDef* o = FindTrick("ollie");
        out.name = o->name;
        out.base = o->baseScore;
    }
    return out;
}
} // namespace Gameplay
} // namespace CyberSkate
