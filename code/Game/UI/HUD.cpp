#include "HUD.h"
#include <string>

namespace CyberSkate
{
HUD::HUD()
{
    health = 100.0f;
    stamina = 100.0f;
    speed = 0.0f;
    comboScore = 0;
    comboMultiplier = 1.0f;
    paintTank = 100;
    sprayTag = 60;
    largePiece = 20;
    name = "HUD";
}

void HUD::Update(float dt)
{
    (void)dt;
}

void HUD::Draw() {}

void HUD::SetHealth(float value)
{
    health = value;
}

void HUD::SetStamina(float value)
{
    stamina = value;
}

void HUD::SetSpeed(float value)
{
    speed = value;
}

void HUD::SetCombo(int score, float multiplier)
{
    comboScore = score;
    comboMultiplier = multiplier;
}

static std::string Bar(int percent)
{
    if (percent < 0)
        percent = 0;
    if (percent > 100)
        percent = 100;
    int filled = percent / 10;
    std::string bar;
    for (int i = 0; i < 10; ++i)
        bar += (i < filled) ? "█" : "░";
    return bar + " " + std::to_string(percent) + "%";
}

static std::string Blocks(int count)
{
    std::string bar;
    for (int i = 0; i < count; ++i)
        bar += "█";
    return bar;
}

std::string HUD::Summary() const
{
    int hp = (int)health;
    int spd = (int)speed;
    int tenths = (int)(comboMultiplier * 10.0f + 0.5f);
    std::string mult = std::to_string(tenths / 10) + "." + std::to_string(tenths % 10);
    std::string digits = std::to_string(comboScore);
    std::string score;
    int group = 0;
    for (int i = (int)digits.size() - 1; i >= 0; --i)
    {
        if (group == 3)
        {
            score.insert(score.begin(), ',');
            group = 0;
        }
        score.insert(score.begin(), digits[i]);
        group++;
    }
    return "HP " + std::to_string(hp) + "  SPD " + std::to_string(spd) + "\n\nCOMBO\n\nx" + mult +
           "\n\nScore:\n\n" + score + "\n\nPaint Tank\n\n" + Bar(paintTank) + "\n\nSpray Tag\n\n" +
           Bar(sprayTag) + "\n\nLarge Piece\n\n" + Bar(largePiece) + "\n\nNEON DISTRICT\n\nWalls:\n" +
           Blocks(8) + "\n\nOwned By:\n\nPlayer Crew" + "\n\nINDUSTRIAL ZONE\n\nWalls:\n" + Blocks(2) +
           "\n\nOwned By:\n\nRival Crew" + "\n\nDOWNTOWN\n\nWalls:\n" + Blocks(4) + "\n\nContested Area";
}
} // namespace CyberSkate
