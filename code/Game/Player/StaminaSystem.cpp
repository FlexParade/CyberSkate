#include "StaminaSystem.h"

namespace CyberSkate
{
StaminaSystem::StaminaSystem()
{
    maxStamina = 100.0f;
    stamina = maxStamina;
}

void StaminaSystem::Update(float dt)
{
    Recover(dt * 4.0f);
}

void StaminaSystem::Drain(float amount)
{
    stamina -= amount;
    if (stamina < 0.0f)
        stamina = 0.0f;
}

void StaminaSystem::Recover(float amount)
{
    stamina += amount;
    if (stamina > maxStamina)
        stamina = maxStamina;
}

float StaminaSystem::GetStamina() const
{
    return stamina;
}
} // namespace CyberSkate
