#pragma once
#include "PhysicsBody.h"
#include "GroundDetector.h"
#include "RailCollider.h"
#include "WallRideDetector.h"
#include "LandingSystem.h"
#include "../Player/MovementState.h"
#include "../Player/InputState.h"
#include <vector>

namespace CyberSkate
{
enum class RideGear
{
    Skateboard,
    Rollerblades
};
enum class RideStance
{
    Regular,
    Switch
};

struct GrindLine
{
    Vector3 start;
    Vector3 end;
};

struct RideRamp
{
    Vector3 base;
    float length = 0.0f;
    float height = 0.0f;
};

class RiderPhysics
{
  public:
    RiderPhysics();
    void Jump(PhysicsBody& body, MovementState& state);
    void Update(PhysicsBody& body, MovementState& state, const InputState& input, float dt);
    bool ConsumeLanded();
    bool ConsumeGrind();
    bool ConsumeWall();
    float LandingBalance() const;
    float LandingHeight() const;
    void SetRail(Vector3 point);
    void SetRailSegment(Vector3 start, Vector3 end);
    void SetGrindLines(const std::vector<GrindLine>& lines);
    void SetRamp(Vector3 base, float length, float height);
    void SetRamps(const std::vector<RideRamp>& shapes);
    void SetBounds(float halfWidth, float farZ);
    void ToggleGear();
    void ToggleStance();
    bool UsingBlades() const;
    bool SwitchStance() const;
    void SetWall(Vector3 point);

  private:
    GroundDetector ground;
    RailCollider rail;
    WallRideDetector wall;
    LandingSystem landing;
    bool landed;
    bool grindStarted;
    bool wallStarted;
    float balance;
    float height;
    float peak;
    bool hasRail;
    std::vector<GrindLine> lines;
    int activeLine;
    float exitLock;
    float lean;
    bool NearRail(Vector3 position) const;
    int LineUnder(Vector3 position) const;
    bool hasRamp;
    bool ridingRamp;
    std::vector<RideRamp> ramps;
    float halfWidth;
    float farZ;
    float backZ;
    RideGear gear;
    RideStance stance;
    float boostLeft = 0.0f;
    float coyote = 0.0f;
    int cans = 40;
};
} // namespace CyberSkate
