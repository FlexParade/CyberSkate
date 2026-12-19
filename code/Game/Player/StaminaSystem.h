#pragma once

namespace CyberSkate
{
class StaminaSystem
{
  public:
    StaminaSystem();
    void Update(float dt);
    void Drain(float amount);
    void Recover(float amount);
    float GetStamina() const;

  private:
    float stamina;
    float maxStamina;
};
} // namespace CyberSkate
