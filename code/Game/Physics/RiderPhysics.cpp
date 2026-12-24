#include "RiderPhysics.h"

namespace CyberSkate
{
RiderPhysics::RiderPhysics()
{
    landed = false;
    grindStarted = false;
    wallStarted = false;
    balance = 1.0f;
    height = 0.0f;
    peak = 0.0f;
    hasRamp = false;
    hasRail = false;
    activeLine = -1;
    exitLock = 0.0f;
    lean = 0.0f;
    halfWidth = 16.0f;
    farZ = -280.0f;
    backZ = 12.0f;
    gear = RideGear::Skateboard;
    stance = RideStance::Regular;
    ridingRamp = false;
    wall.SetWall(Vector3(4.0f, 1.0f, 0.0f));
}

void RiderPhysics::Jump(PhysicsBody& body, MovementState& state)
{
    bool canJump = coyote > 0.0f || state == MovementState::Grounded || state == MovementState::Manual ||
                   state == MovementState::Grinding || state == MovementState::WallRiding;
    if (!canJump)
        return;
    float force = 6.2f;
    if (gear == RideGear::Rollerblades)
        force = 4.3f;
    else if (stance == RideStance::Switch)
        force = 5.6f;
    body.velocity.y = force;
    state = MovementState::Airborne;
    peak = body.position.y;
}

void RiderPhysics::Update(PhysicsBody& body, MovementState& state, const InputState& input, float dt)
{
    if (state == MovementState::KnockedDown)
    {
        body.speed = 0.0f;
        body.velocity = Vector3(0.0f, 0.0f, 0.0f);
        return;
    }
    if (input.endGrind && state == MovementState::Grinding)
    {
        state = MovementState::Airborne;
    }
    if (input.endWallRide && state == MovementState::WallRiding)
    {
        state = MovementState::Airborne;
    }
    float cap = 16.0f;
    float drag = 0.55f;
    if (input.boost && boostLeft <= 0.0f && cans >= 10 && state == MovementState::Grounded)
    {
        cans -= 10;
        boostLeft = 1.15f;
    }
    if (gear == RideGear::Rollerblades)
    {
        cap = 19.0f;
        drag = 0.12f;
    }
    else if (stance == RideStance::Switch)
    {
        cap = 14.0f;
        drag = 0.8f;
    }
    if (boostLeft > 0.0f)
    {
        boostLeft -= dt;
        cap = 22.0f;
        drag = 0.05f;
    }
    bool rolling = state != MovementState::Airborne && state != MovementState::KnockedDown;
    float wish = body.speed;
    float follow = 0.16f;
    if (input.push && rolling)
    {
        wish = cap;
        follow = 0.55f;
        if (gear == RideGear::Rollerblades)
            follow = 0.9f;
        if (stance == RideStance::Switch)
            follow = 0.4f;
    }
    else if (input.brake && !input.push && rolling)
    {
        wish = body.speed;
        follow = 0.15f;
    }
    else if (input.brake)
    {
        wish = 0.0f;
        follow = gear == RideGear::Rollerblades ? 1.1f : 1.9f;
    }
    else if (rolling)
    {
        wish = 0.0f;
        follow = drag;
    }
    body.speed += (wish - body.speed) * follow * dt;
    if (body.speed < 0.04f)
        body.speed = 0.0f;
    if (body.speed > cap)
        body.speed = cap;
    if (state == MovementState::Airborne)
    {
        if (body.position.y > peak)
            peak = body.position.y;
        body.velocity.y -= 12.0f * dt;
    }
    else if (state != MovementState::Grinding && state != MovementState::WallRiding)
    {
        body.velocity.y = 0.0f;
    }
    float steer = input.steer;
    if (gear == RideGear::Skateboard && stance == RideStance::Switch)
    {
        steer = -steer;
    }
    float response = 3.4f;
    float lateral = 0.48f;
    if (gear == RideGear::Rollerblades)
    {
        response = 7.5f;
        lateral = 0.92f;
    }
    if (state == MovementState::Airborne)
    {
        response = 1.5f;
        lateral = 0.22f;
    }
    float leanStep = response * dt;
    if (leanStep > 1.0f)
        leanStep = 1.0f;
    lean += (steer - lean) * leanStep;
    float pace = body.speed;
    if (pace > 0.45f && pace < 3.2f)
        pace = 3.2f;
    float targetX = lean * pace * lateral;
    float slide = 6.0f * dt;
    if (slide > 1.0f)
        slide = 1.0f;
    body.velocity.x += (targetX - body.velocity.x) * slide;
    if (state != MovementState::Airborne)
        body.velocity.z = -body.speed;
    body.position.x += body.velocity.x * dt;
    body.position.y += body.velocity.y * dt;
    body.position.z += body.velocity.z * dt;
    ground.CheckGround();
    bool onGround = ground.IsGrounded();
    if (body.position.y <= 0.0f)
        onGround = true;
    bool wasAir = state == MovementState::Airborne;
    if (wasAir && onGround && body.velocity.y < 0.0f)
    {
        landing.Land(peak);
        landed = true;
        height = peak;
        balance = 1.0f;
        peak = 0.0f;
        body.velocity.y = 0.0f;
        state = MovementState::Grounded;
    }
        if (onGround)
            coyote = 0.12f;
        else
            coyote -= dt;
    if (onGround && state != MovementState::Airborne && state != MovementState::Grinding &&
        state != MovementState::WallRiding)
    {
        float settle = 14.0f * dt;
        if (settle > 1.0f)
            settle = 1.0f;
        body.position.y += (0.0f - body.position.y) * settle;
        if (body.position.y > -0.03f && body.position.y < 0.03f)
            body.position.y = 0.0f;
        if (body.velocity.y < 0.0f)
            body.velocity.y = 0.0f;
    }
    if (exitLock > 0.0f)
        exitLock -= dt;
    int under = LineUnder(body.position);
    bool canGrab = exitLock <= 0.0f && (rail.DetectPlayer() || under >= 0);
    if (input.grind && canGrab && state != MovementState::WallRiding)
    {
        if (state != MovementState::Grinding)
        {
            grindStarted = true;
            rail.AttachGrind();
            activeLine = under;
        }
        state = MovementState::Grinding;
        body.velocity.y = 0.0f;
        if (activeLine >= 0 && activeLine < (int)lines.size())
        {
            float ease = 10.0f * dt;
            if (ease > 1.0f)
                ease = 1.0f;
            GrindLine line = lines[activeLine];
            body.position.x += (line.start.x - body.position.x) * ease;
            body.position.y += (line.start.y - body.position.y) * ease;
        }
    }
    if (state == MovementState::Grinding)
    {
        bool leave = !input.grind || input.endGrind;
        if (activeLine >= 0 && activeLine < (int)lines.size())
        {
            GrindLine line = lines[activeLine];
            float exitZ = line.start.z;
            float entryZ = line.end.z;
            if (entryZ > exitZ)
            {
                float swap = exitZ;
                exitZ = entryZ;
                entryZ = swap;
            }
            if (body.position.z < entryZ - 0.15f)
                leave = true;
            if (body.position.z > exitZ + 0.35f)
                leave = true;
        }
        else if (!rail.DetectPlayer())
        {
            leave = true;
        }
        if (leave)
        {
            rail.ReleaseGrind();
            state = MovementState::Airborne;
            body.velocity.y = input.jump ? 6.2f : 5.5f;
            if (input.jump)
                body.speed *= 1.35f;
            body.velocity.z = -body.speed;
            peak = body.position.y;
            exitLock = 0.28f;
            activeLine = -1;
        }
    }
    if (input.wallRide && state != MovementState::Grinding && wall.DetectWall(body.position))
    {
        if (state != MovementState::WallRiding)
            wallStarted = true;
        state = MovementState::WallRiding;
        body.velocity.y = 0.0f;
    }
    bool overRamp = false;
    if (hasRamp && state != MovementState::Grinding && state != MovementState::WallRiding)
    {
        for (const RideRamp& ramp : ramps)
        {
            float along = ramp.base.z - body.position.z;
            float dx = body.position.x - ramp.base.x;
            if (dx < 0.0f)
                dx = -dx;
            if (ramp.length <= 0.0f || along < 0.0f || along > ramp.length || dx > 3.0f)
            {
                continue;
            }
            float floorY = ramp.base.y + (along / ramp.length) * ramp.height;
            if (body.position.y <= floorY + 0.08f)
            {
                float ease = 12.0f * dt;
                if (ease > 1.0f)
                    ease = 1.0f;
                body.position.y += (floorY - body.position.y) * ease;
                body.velocity.y = 0.0f;
                if (state == MovementState::Airborne)
                    state = MovementState::Grounded;
                overRamp = true;
                break;
            }
        }
    }
    if (ridingRamp && !overRamp && state == MovementState::Grounded)
    {
        state = MovementState::Airborne;
        float pop = gear == RideGear::Rollerblades ? 2.1f : 2.8f;
        body.velocity.y = pop;
        peak = body.position.y;
    }
    ridingRamp = overRamp;
    if (input.manual && state == MovementState::Grounded)
    {
        state = MovementState::Manual;
    }
    else if (state == MovementState::Manual && !input.manual)
    {
        state = MovementState::Grounded;
    }
    if (state != MovementState::Grinding)
    {
        if (body.position.x < -halfWidth)
        {
            body.position.x = -halfWidth;
            if (body.velocity.x < 0.0f)
                body.velocity.x = 0.0f;
            body.speed *= 0.99f;
        }
        if (body.position.x > halfWidth)
        {
            body.position.x = halfWidth;
            if (body.velocity.x > 0.0f)
                body.velocity.x = 0.0f;
            body.speed *= 0.99f;
        }
    }
    if (body.position.z > backZ)
    {
        body.position.z = backZ;
        if (body.velocity.z > 0.0f)
            body.velocity.z = 0.0f;
    }
    if (body.position.z < farZ)
    {
        body.position.z = farZ;
        body.velocity.z = 0.0f;
        body.speed *= 0.5f;
    }
}

bool RiderPhysics::ConsumeLanded()
{
    bool value = landed;
    landed = false;
    return value;
}

bool RiderPhysics::ConsumeGrind()
{
    bool value = grindStarted;
    grindStarted = false;
    return value;
}

bool RiderPhysics::ConsumeWall()
{
    bool value = wallStarted;
    wallStarted = false;
    return value;
}

float RiderPhysics::LandingBalance() const
{
    return balance;
}

float RiderPhysics::LandingHeight() const
{
    return height;
}

void RiderPhysics::SetRail(Vector3) {}

void RiderPhysics::SetRailSegment(Vector3 start, Vector3 end)
{
    GrindLine line;
    line.start = start;
    line.end = end;
    lines.clear();
    lines.push_back(line);
    hasRail = true;
}

void RiderPhysics::SetGrindLines(const std::vector<GrindLine>& next)
{
    lines = next;
    hasRail = !lines.empty();
    activeLine = -1;
}

bool RiderPhysics::NearRail(Vector3 position) const
{
    return LineUnder(position) >= 0;
}

int RiderPhysics::LineUnder(Vector3 position) const
{
    for (int i = 0; i < (int)lines.size(); i++)
    {
        GrindLine line = lines[i];
        float dx = position.x - line.start.x;
        if (dx < 0.0f)
            dx = -dx;
        float dy = position.y - line.start.y;
        if (dy < 0.0f)
            dy = -dy;
        float top = line.start.z;
        float bottom = line.end.z;
        if (bottom > top)
        {
            float swap = top;
            top = bottom;
            bottom = swap;
        }
        if (dx <= 1.15f && dy <= 0.7f && position.z <= top && position.z >= bottom)
        {
            return i;
        }
    }
    return -1;
}

void RiderPhysics::SetRamp(Vector3 base, float length, float height)
{
    RideRamp ramp;
    ramp.base = base;
    ramp.length = length;
    ramp.height = height;
    ramps.clear();
    ramps.push_back(ramp);
    hasRamp = length > 0.0f;
}

void RiderPhysics::SetRamps(const std::vector<RideRamp>& shapes)
{
    ramps = shapes;
    hasRamp = !ramps.empty();
}

void RiderPhysics::SetBounds(float width, float endZ)
{
    halfWidth = width;
    farZ = endZ;
}

void RiderPhysics::ToggleGear()
{
    if (gear == RideGear::Skateboard)
        gear = RideGear::Rollerblades;
    else
        gear = RideGear::Skateboard;
}

void RiderPhysics::ToggleStance()
{
    if (gear != RideGear::Skateboard)
        return;
    if (stance == RideStance::Regular)
        stance = RideStance::Switch;
    else
        stance = RideStance::Regular;
}

bool RiderPhysics::UsingBlades() const
{
    return gear == RideGear::Rollerblades;
}

bool RiderPhysics::SwitchStance() const
{
    return gear == RideGear::Skateboard && stance == RideStance::Switch;
}

void RiderPhysics::SetWall(Vector3 point)
{
    wall.SetWall(point);
}
} // namespace CyberSkate
