#pragma once
#include "../../Engine/Math/Vector3.h"
#include "../Player/InputState.h"
#include <vector>

namespace CyberSkate
{
struct DemoSeg
{
    float x0 = 0.0f;
    float y0 = 0.0f;
    float z0 = 0.0f;
    float x1 = 0.0f;
    float y1 = 0.0f;
    float z1 = 0.0f;
    bool pole = false;
};

struct DemoRamp
{
    float x = 0.0f;
    float z = 0.0f;
    float length = 0.0f;
    float height = 0.0f;
};

struct DemoWall
{
    float x = 0.0f;
    float y = 0.0f;
    float z = 0.0f;
};

struct DemoFrame
{
    float x = 0.0f;
    float y = 0.0f;
    float z = 0.0f;
    float halfWidth = 18.0f;
    float farEnd = -320.0f;
    bool blades = false;
    bool switchStance = false;
    bool grinding = false;
    std::vector<DemoSeg> segs;
    std::vector<DemoRamp> ramps;
    std::vector<DemoWall> walls;
};

class StreetDemo
{
  public:
    void Load();
    void Update(const InputState& input, float dt);
    DemoFrame Frame() const;
    bool Loaded() const;
    Vector3 Position() const;
    float Speed() const;
    bool Jumped() const;
    bool Landed() const;
    bool Grinded() const;
    bool Tricked() const;
    bool AutoTricks() const;
    bool Blades() const;
    bool SwitchStance() const;
    float LandingHeight() const;
    Vector3 FirstRailStart() const;
    Vector3 FirstRailEnd() const;
    Vector3 FirstWall() const;
    Vector3 FirstRampBase() const;
    float FirstRampLength() const;

  private:
    enum class Mode
    {
        Ground,
        Air,
        Grind
    };
    void BuildStreet();
    int RailUnder() const;
    bool loaded = false;
    float x = 0.0f;
    float y = 0.0f;
    float z = 6.0f;
    float vx = 0.0f;
    float vy = 0.0f;
    float speed = 0.0f;
    float lean = 0.0f;
    float peak = 0.0f;
    float landHeight = 0.0f;
    float exitLock = 0.0f;
    float halfWidth = 18.0f;
    float farEnd = -320.0f;
    float backZ = 16.0f;
    Mode mode = Mode::Ground;
    int rail = -1;
    bool onRamp = false;
    bool blades = false;
    bool switchStance = false;
    bool autoTricks = true;
    bool jumped = false;
    bool landed = false;
    bool grinded = false;
    bool tricked = false;
    std::vector<DemoSeg> segs;
    std::vector<DemoRamp> ramps;
    std::vector<DemoWall> walls;
};
} // namespace CyberSkate
