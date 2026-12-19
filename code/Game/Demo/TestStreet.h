#pragma once
#include "../../Engine/Math/Vector3.h"
#include <string>
#include <vector>

namespace CyberSkate
{
struct StreetRail
{
    Vector3 start;
    Vector3 end;
    bool pole = false;
};

struct StreetRamp
{
    Vector3 base;
    float length = 0.0f;
    float height = 0.0f;
};

struct StreetWall
{
    std::string id;
    Vector3 position;
};

class TestStreet
{
  public:
    void Load();
    void CreateRails();
    void CreateRamps();
    void CreateGraffitiWalls();
    bool IsLoaded() const;
    Vector3 Spawn() const;
    const std::vector<StreetRail>& Rails() const;
    const std::vector<StreetRamp>& Ramps() const;
    const std::vector<StreetWall>& Walls() const;
    float HalfWidth() const;
    float FarEnd() const;

  private:
    bool loaded = false;
    Vector3 spawn;
    std::vector<StreetRail> rails;
    std::vector<StreetRamp> ramps;
    std::vector<StreetWall> walls;
};
} // namespace CyberSkate
