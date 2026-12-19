#include "TestStreet.h"

namespace CyberSkate
{
void TestStreet::Load()
{
    rails.clear();
    ramps.clear();
    walls.clear();
    spawn = Vector3(0.0f, 0.0f, 8.0f);
    CreateRails();
    CreateRamps();
    CreateGraffitiWalls();
    loaded = true;
}

void TestStreet::CreateRails()
{
    StreetRail rail;
    rail.start = Vector3(0.0f, 0.45f, -48.0f);
    rail.end = Vector3(0.0f, 0.45f, -68.0f);
    rails.push_back(rail);
    StreetRail wire;
    wire.start = Vector3(7.0f, 1.25f, -118.0f);
    wire.end = Vector3(7.0f, 1.25f, -136.0f);
    wire.pole = true;
    rails.push_back(wire);
    StreetRail side;
    side.start = Vector3(-6.0f, 0.45f, -168.0f);
    side.end = Vector3(-6.0f, 0.45f, -190.0f);
    rails.push_back(side);
    StreetRail wireFar;
    wireFar.start = Vector3(-8.0f, 1.35f, -214.0f);
    wireFar.end = Vector3(-8.0f, 1.35f, -232.0f);
    wireFar.pole = true;
    rails.push_back(wireFar);
}

void TestStreet::CreateRamps()
{
    StreetRamp ramp;
    ramp.base = Vector3(0.0f, 0.0f, -14.0f);
    ramp.length = 7.0f;
    ramp.height = 1.6f;
    ramps.push_back(ramp);
    StreetRamp far;
    far.base = Vector3(4.0f, 0.0f, -200.0f);
    far.length = 8.0f;
    far.height = 2.2f;
    ramps.push_back(far);
}

void TestStreet::CreateGraffitiWalls()
{
    StreetWall wall;
    wall.id = "NEON_WALL";
    wall.position = Vector3(0.0f, 1.0f, -92.0f);
    walls.push_back(wall);
    StreetWall block;
    block.id = "SIDE_WALL";
    block.position = Vector3(6.0f, 1.0f, -156.0f);
    walls.push_back(block);
    StreetWall far;
    far.id = "FAR_WALL";
    far.position = Vector3(-4.0f, 1.0f, -248.0f);
    walls.push_back(far);
}

bool TestStreet::IsLoaded() const
{
    return loaded;
}

Vector3 TestStreet::Spawn() const
{
    return spawn;
}

const std::vector<StreetRail>& TestStreet::Rails() const
{
    return rails;
}

const std::vector<StreetRamp>& TestStreet::Ramps() const
{
    return ramps;
}

const std::vector<StreetWall>& TestStreet::Walls() const
{
    return walls;
}

float TestStreet::HalfWidth() const
{
    return 16.0f;
}

float TestStreet::FarEnd() const
{
    return -280.0f;
}
} // namespace CyberSkate
