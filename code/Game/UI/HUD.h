#pragma once
#include "../../Engine/UI/UIElement.h"

namespace CyberSkate
{
class HUD : public UIElement
{
  public:
    HUD();
    void Update(float dt) override;
    void Draw() override;
    void SetHealth(float value);
    void SetStamina(float value);
    void SetSpeed(float value);
    void SetCombo(int score, float multiplier);
    std::string Summary() const;

  private:
    float health;
    float stamina;
    float speed;
    int comboScore;
    float comboMultiplier;
    int paintTank;
    int sprayTag;
    int largePiece;
};
} // namespace CyberSkate
