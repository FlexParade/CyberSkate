#pragma once

namespace CyberSkate
{
class PlayerHealth
{
  public:
    PlayerHealth();
    void Damage(float amount);
    void Heal(float amount);
    float GetHealth() const;
    bool IsDead() const;

  private:
    float health;
    float maxHealth;
};
} // namespace CyberSkate
