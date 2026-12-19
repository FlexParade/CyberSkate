#include "PlayerHealth.h"

namespace CyberSkate
{
PlayerHealth::PlayerHealth()
{
    maxHealth = 100.0f;
    health = maxHealth;
}

void PlayerHealth::Damage(float amount)
{
    health -= amount;
    if (health < 0.0f)
        health = 0.0f;
}

void PlayerHealth::Heal(float amount)
{
    health += amount;
    if (health > maxHealth)
        health = maxHealth;
}

float PlayerHealth::GetHealth() const
{
    return health;
}

bool PlayerHealth::IsDead() const
{
    return health <= 0.0f;
}
} // namespace CyberSkate
