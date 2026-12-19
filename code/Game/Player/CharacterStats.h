#pragma once

namespace CyberSkate
{
struct CharacterStats
{
    float power;
    float technique;
    float graffiti;
    float health;
    float stamina;
    float speed;
    float acceleration;
    float jumpHeight;
    float airControl;
};

inline CharacterStats ChromStats()
{
    CharacterStats stats;
    stats.power = 70.0f;
    stats.technique = 95.0f;
    stats.graffiti = 90.0f;
    stats.health = 80.0f;
    stats.stamina = 85.0f;
    stats.speed = 90.0f;
    stats.acceleration = 88.0f;
    stats.jumpHeight = 92.0f;
    stats.airControl = 98.0f;
    return stats;
}
} // namespace CyberSkate
