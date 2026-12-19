#include "StreetDemo.h"

namespace CyberSkate
{
void StreetDemo::Load()
{
    x = 0.0f;
    y = 0.0f;
    z = 6.0f;
    vx = 0.0f;
    vy = 0.0f;
    speed = 0.0f;
    lean = 0.0f;
    mode = Mode::Ground;
    blades = false;
    switchStance = false;
    autoTricks = true;
    BuildStreet();
    loaded = true;
}

void StreetDemo::BuildStreet()
{
    segs.clear();
    ramps.clear();
    walls.clear();
    DemoRamp ramp;
    ramp.x = 0.0f;
    ramp.z = -18.0f;
    ramp.length = 8.0f;
    ramp.height = 1.8f;
    ramps.push_back(ramp);
    DemoSeg rail;
    rail.x0 = 0.0f;
    rail.y0 = 0.5f;
    rail.z0 = -55.0f;
    rail.x1 = 0.0f;
    rail.y1 = 0.5f;
    rail.z1 = -78.0f;
    segs.push_back(rail);
    DemoWall wall;
    wall.x = 0.0f;
    wall.y = 1.0f;
    wall.z = -102.0f;
    walls.push_back(wall);
    DemoSeg wire;
    wire.x0 = 8.0f;
    wire.y0 = 1.35f;
    wire.z0 = -145.0f;
    wire.x1 = 8.0f;
    wire.y1 = 1.35f;
    wire.z1 = -168.0f;
    wire.pole = true;
    segs.push_back(wire);
    DemoSeg side;
    side.x0 = -7.0f;
    side.y0 = 0.5f;
    side.z0 = -198.0f;
    side.x1 = -7.0f;
    side.y1 = 0.5f;
    side.z1 = -224.0f;
    segs.push_back(side);
    DemoRamp far;
    far.x = 5.0f;
    far.z = -250.0f;
    far.length = 9.0f;
    far.height = 2.4f;
    ramps.push_back(far);
    DemoWall end;
    end.x = -6.0f;
    end.y = 1.0f;
    end.z = -290.0f;
    walls.push_back(end);
}

int StreetDemo::RailUnder() const
{
    for (int i = 0; i < (int)segs.size(); i++)
    {
        const DemoSeg& seg = segs[i];
        float dx = x - seg.x0;
        if (dx < 0.0f)
            dx = -dx;
        float dy = y - seg.y0;
        if (dy < 0.0f)
            dy = -dy;
        float top = seg.z0;
        float bottom = seg.z1;
        if (bottom > top)
        {
            float swap = top;
            top = bottom;
            bottom = swap;
        }
        if (dx <= 1.15f && dy <= 0.7f && z <= top && z >= bottom)
        {
            return i;
        }
    }
    return -1;
}

void StreetDemo::Update(const InputState& input, float dt)
{
    if (dt < 0.0f)
        dt = 0.0f;
    if (dt > 0.05f)
        dt = 0.05f;
    jumped = false;
    landed = false;
    grinded = false;
    tricked = false;
    if (input.toggleGear)
        blades = !blades;
    if (input.toggleStance && !blades)
        switchStance = !switchStance;
    if (input.toggleAutoTrick)
        autoTricks = !autoTricks;
    float cap = 15.0f;
    float pushK = 0.7f;
    float coastK = 0.2f;
    float brakeK = 2.1f;
    float jumpV = 6.3f;
    float steerScale = 0.5f;
    if (blades)
    {
        cap = 18.0f;
        pushK = 1.05f;
        coastK = 0.07f;
        brakeK = 1.15f;
        jumpV = 4.1f;
        steerScale = 0.95f;
    }
    else if (switchStance)
    {
        cap = 13.0f;
        pushK = 0.42f;
        coastK = 0.42f;
        brakeK = 2.3f;
        jumpV = 5.6f;
        steerScale = 0.5f;
    }
    float wish = speed;
    float follow = 0.0f;
    if (mode != Mode::Air)
    {
        if (input.push)
        {
            wish = cap;
            follow = pushK;
        }
        else if (input.brake)
        {
            wish = 0.0f;
            follow = brakeK;
        }
        else
        {
            wish = 0.0f;
            follow = coastK;
        }
    }
    speed += (wish - speed) * follow * dt;
    if (speed < 0.04f)
        speed = 0.0f;
    if (speed > cap)
        speed = cap;
    float aim = input.steer;
    if (!blades && switchStance)
        aim = -aim;
    float leanStep = dt * (blades ? 9.0f : 4.5f);
    if (leanStep > 1.0f)
        leanStep = 1.0f;
    lean += (aim - lean) * leanStep;
    float pace = speed;
    if (pace > 0.45f && pace < 3.0f)
        pace = 3.0f;
    float wishX = lean * pace * steerScale;
    float slide = dt * 7.0f;
    if (slide > 1.0f)
        slide = 1.0f;
    vx += (wishX - vx) * slide;
    if (input.jump && mode != Mode::Air)
    {
        vy = jumpV;
        peak = y;
        mode = Mode::Air;
        rail = -1;
        onRamp = false;
        exitLock = 0.2f;
        jumped = true;
    }
    if (mode == Mode::Air)
    {
        vy -= 13.0f * dt;
        if (y > peak)
            peak = y;
    }
    x += vx * dt;
    y += vy * dt;
    z += -speed * dt;
    if (x < -halfWidth)
    {
        x = -halfWidth;
        if (vx < 0.0f)
            vx = 0.0f;
    }
    if (x > halfWidth)
    {
        x = halfWidth;
        if (vx > 0.0f)
            vx = 0.0f;
    }
    if (mode == Mode::Grind && rail >= 0 && rail < (int)segs.size())
    {
        const DemoSeg& seg = segs[rail];
        float ease = dt * 12.0f;
        if (ease > 1.0f)
            ease = 1.0f;
        x += (seg.x0 - x) * ease;
        y += (seg.y0 - y) * ease;
        vy = 0.0f;
        float top = seg.z0;
        float bottom = seg.z1;
        if (bottom > top)
        {
            float swap = top;
            top = bottom;
            bottom = swap;
        }
        bool leave = !input.grind || z < bottom || z > top + 0.25f;
        if (leave)
        {
            mode = Mode::Air;
            vy = 0.5f;
            peak = y;
            exitLock = 0.3f;
            rail = -1;
        }
    }
    else
    {
        if (exitLock > 0.0f)
            exitLock -= dt;
        int under = exitLock > 0.0f ? -1 : RailUnder();
        if (input.grind && under >= 0)
        {
            mode = Mode::Grind;
            rail = under;
            grinded = true;
            vy = 0.0f;
            onRamp = false;
        }
    }
    bool over = false;
    if (mode != Mode::Grind)
    {
        for (const DemoRamp& ramp : ramps)
        {
            float along = ramp.z - z;
            float dx = x - ramp.x;
            if (dx < 0.0f)
                dx = -dx;
            if (along < 0.0f || along > ramp.length || dx > 3.4f)
            {
                continue;
            }
            float floorY = (along / ramp.length) * ramp.height;
            if (y <= floorY + 0.12f)
            {
                float ease = dt * 14.0f;
                if (ease > 1.0f)
                    ease = 1.0f;
                y += (floorY - y) * ease;
                vy = 0.0f;
                if (mode == Mode::Air)
                    mode = Mode::Ground;
                over = true;
                break;
            }
        }
    }
    if (onRamp && !over && mode == Mode::Ground)
    {
        mode = Mode::Air;
        vy = blades ? 1.9f : 2.6f;
        peak = y;
    }
    onRamp = over;
    if (mode != Mode::Grind && !over && y <= 0.0f)
    {
        if (mode == Mode::Air && vy < 0.0f)
        {
            landed = true;
            landHeight = peak;
            peak = 0.0f;
            vy = 0.0f;
            mode = Mode::Ground;
        }
        float settle = dt * 16.0f;
        if (settle > 1.0f)
            settle = 1.0f;
        y += (0.0f - y) * settle;
        if (y > -0.03f && y < 0.03f)
            y = 0.0f;
        if (vy < 0.0f)
            vy = 0.0f;
        if (mode == Mode::Air)
            mode = Mode::Ground;
    }
    if (z > backZ)
    {
        z = backZ;
        if (speed < 0.0f)
            speed = 0.0f;
    }
    if (z < farEnd)
    {
        z = farEnd;
        speed *= 0.4f;
    }
    if (mode == Mode::Air && (input.trick || (autoTricks && speed >= 8.0f)))
    {
        tricked = true;
    }
}

DemoFrame StreetDemo::Frame() const
{
    DemoFrame frame;
    frame.x = x;
    frame.y = y;
    frame.z = z;
    frame.halfWidth = halfWidth;
    frame.farEnd = farEnd;
    frame.blades = blades;
    frame.switchStance = switchStance && !blades;
    frame.grinding = mode == Mode::Grind;
    frame.segs = segs;
    frame.ramps = ramps;
    frame.walls = walls;
    return frame;
}

bool StreetDemo::Loaded() const
{
    return loaded && !segs.empty() && !ramps.empty() && !walls.empty();
}

Vector3 StreetDemo::Position() const
{
    return Vector3(x, y, z);
}

float StreetDemo::Speed() const
{
    return speed;
}

bool StreetDemo::Jumped() const
{
    return jumped;
}

bool StreetDemo::Landed() const
{
    return landed;
}

bool StreetDemo::Grinded() const
{
    return grinded;
}

bool StreetDemo::Tricked() const
{
    return tricked;
}

bool StreetDemo::AutoTricks() const
{
    return autoTricks;
}

bool StreetDemo::Blades() const
{
    return blades;
}

bool StreetDemo::SwitchStance() const
{
    return switchStance && !blades;
}

float StreetDemo::LandingHeight() const
{
    return landHeight;
}

Vector3 StreetDemo::FirstRailStart() const
{
    if (segs.empty())
        return Vector3(0, 0, 0);
    return Vector3(segs[0].x0, segs[0].y0, segs[0].z0);
}

Vector3 StreetDemo::FirstRailEnd() const
{
    if (segs.empty())
        return Vector3(0, 0, 0);
    return Vector3(segs[0].x1, segs[0].y1, segs[0].z1);
}

Vector3 StreetDemo::FirstWall() const
{
    if (walls.empty())
        return Vector3(0, 0, 0);
    return Vector3(walls[0].x, walls[0].y, walls[0].z);
}

Vector3 StreetDemo::FirstRampBase() const
{
    if (ramps.empty())
        return Vector3(0, 0, 0);
    return Vector3(ramps[0].x, 0.0f, ramps[0].z);
}

float StreetDemo::FirstRampLength() const
{
    if (ramps.empty())
        return 0.0f;
    return ramps[0].length;
}
} // namespace CyberSkate
