#pragma once

namespace CyberSkate
{
// Legacy combo counter used by Engine/Core/Application (street demo).
// The full combo rules (pot x multiplier, banking window, bail loss, repeat
// decay) live in Game/Gameplay/ComboEngine and are mirrored in the WebDemo.
class ComboSystem
{
  public:
    ComboSystem();
    void AddTrick(int score);
    void Reset();
    int GetScore();
    float GetMultiplier();
    // banking / bail (window seconds of grounded riding before the combo banks)
    void Update(float dt, bool grounded);
    int Bank();
    int Bail();
    int GetBanked() const;
    bool IsActive() const;
    float GetTimer() const;

  private:
    int comboScore;
    float multiplier;
    int banked = 0;
    float timer = 0.0f;
    float window = 5.0f;
};
} // namespace CyberSkate
