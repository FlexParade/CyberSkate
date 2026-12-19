#include "Player.h"

namespace CyberSkate
{
Player::Player()
{
    position = Vector3(0, 0, 0);
    physics.position = position;
    movementState = MovementState::Grounded;
    state = PlayerState::Idle;
    alive = true;
    landed = false;
    grindStarted = false;
    wallStarted = false;
    taggedRestricted = false;
    landingBalance = 1.0f;
    landingHeight = 0.0f;
    autoTricks = true;
    autoTrickSpeed = 12.0f;
}

void Player::Update(float dt, const InputState& input)
{
    if (!alive)
        return;
    if (input.crash)
    {
        Crash();
        return;
    }
    if (input.jump)
    {
        riderPhysics.Jump(physics, movementState);
    }
    riderPhysics.Update(physics, movementState, input, dt);
    position = physics.position;
    bool justLanded = riderPhysics.ConsumeLanded();
    if (riderPhysics.ConsumeGrind())
        grindStarted = true;
    if (riderPhysics.ConsumeWall())
        wallStarted = true;
    SyncState();
    if (justLanded)
    {
        landed = true;
        landingBalance = riderPhysics.LandingBalance();
        landingHeight = riderPhysics.LandingHeight();
        state = PlayerState::Landing;
    }
    stamina.Update(dt);
    if (input.boost && stamina.GetStamina() > 0.0f && movementState == MovementState::Grounded)
    {
        stamina.Drain(20.0f * dt);
        physics.speed += 10.0f * dt;
        if (physics.speed > 32.0f)
            physics.speed = 32.0f;
        state = PlayerState::Boost;
    }
    if (input.toggleAutoTrick)
        autoTricks = !autoTricks;
    if (input.toggleGear)
        riderPhysics.ToggleGear();
    if (input.toggleStance)
        riderPhysics.ToggleStance();
    bool doTrick = input.trick || (autoTricks && physics.speed >= autoTrickSpeed);
    if (doTrick && movementState == MovementState::Airborne)
    {
        state = PlayerState::Trick;
    }
}

void Player::Update()
{
    InputState input;
    Update(0.016f, input);
}

void Player::Spawn(Vector3 point)
{
    position = point;
    physics.position = point;
    physics.velocity = Vector3(0, 0, 0);
    physics.speed = 0.0f;
    movementState = MovementState::Grounded;
    state = PlayerState::Idle;
    alive = true;
    landed = false;
    grindStarted = false;
}

void Player::SetRail(Vector3 start, Vector3 end)
{
    riderPhysics.SetRailSegment(start, end);
}

void Player::SetRamp(Vector3 base, float length, float height)
{
    riderPhysics.SetRamp(base, length, height);
}

void Player::SyncState()
{
    switch (movementState)
    {
    case MovementState::Grounded:
        state = physics.speed > 0.5f ? PlayerState::Skating : PlayerState::Idle;
        break;
    case MovementState::Airborne:
        state = physics.velocity.y < 0.0f ? PlayerState::Falling : PlayerState::Jumping;
        break;
    case MovementState::Grinding:
        state = PlayerState::Grinding;
        break;
    case MovementState::WallRiding:
        state = PlayerState::WallRide;
        break;
    case MovementState::Manual:
        state = PlayerState::Manual;
        break;
    case MovementState::KnockedDown:
        state = PlayerState::Knockdown;
        break;
    }
}

void Player::TakeDamage(float amount)
{
    health.Damage(amount);
    if (health.IsDead())
    {
        alive = false;
        movementState = MovementState::KnockedDown;
        state = PlayerState::Knockdown;
    }
}

void Player::RestoreHealth(float amount)
{
    health.Heal(amount);
}

void Player::Crash()
{
    health.Damage(20.0f);
    movementState = MovementState::KnockedDown;
    state = PlayerState::Knockdown;
    physics.speed = 0.0f;
    physics.velocity = Vector3(0, 0, 0);
    if (health.IsDead())
        alive = false;
}

Vector3 Player::GetPosition() const
{
    return position;
}

PlayerState Player::GetState() const
{
    return state;
}

float Player::GetHealth() const
{
    return health.GetHealth();
}

float Player::GetStamina() const
{
    return stamina.GetStamina();
}

float Player::GetSpeed() const
{
    return physics.speed;
}

bool Player::IsAlive() const
{
    return alive;
}

bool Player::ConsumeLanded()
{
    bool value = landed;
    landed = false;
    return value;
}

bool Player::ConsumeGrind()
{
    bool value = grindStarted;
    grindStarted = false;
    return value;
}

bool Player::ConsumeWall()
{
    bool value = wallStarted;
    wallStarted = false;
    return value;
}

bool Player::TaggedRestrictedArea()
{
    bool value = taggedRestricted;
    taggedRestricted = false;
    return value;
}

void Player::MarkRestrictedTag()
{
    taggedRestricted = true;
}

float Player::LandingBalance() const
{
    return landingBalance;
}

float Player::LandingHeight() const
{
    return landingHeight;
}

void Player::ToggleAutoTricks()
{
    autoTricks = !autoTricks;
}

bool Player::AutoTricks() const
{
    return autoTricks;
}

float Player::AutoTrickSpeed() const
{
    return autoTrickSpeed;
}

void Player::SetGrindLines(const std::vector<GrindLine>& lines)
{
    riderPhysics.SetGrindLines(lines);
}

void Player::SetRamps(const std::vector<RideRamp>& ramps)
{
    riderPhysics.SetRamps(ramps);
}

void Player::SetBounds(float halfWidth, float farZ)
{
    riderPhysics.SetBounds(halfWidth, farZ);
}

void Player::ToggleGear()
{
    riderPhysics.ToggleGear();
}

void Player::ToggleStance()
{
    riderPhysics.ToggleStance();
}

bool Player::UsingBlades() const
{
    return riderPhysics.UsingBlades();
}

bool Player::SwitchStance() const
{
    return riderPhysics.SwitchStance();
}
} // namespace CyberSkate
