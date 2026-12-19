#include "ComboSystem.h"
#include <cmath>

namespace CyberSkate
{
ComboSystem::ComboSystem()
{
    comboScore = 0;
    multiplier = 1.0f;
}

void ComboSystem::AddTrick(int score)
{
    comboScore += score;
    multiplier += 0.5f;
    if (multiplier > 10.0f)
        multiplier = 10.0f;
    timer = window;
}

void ComboSystem::Reset()
{
    comboScore = 0;
    multiplier = 1.0f;
    timer = 0.0f;
}

int ComboSystem::GetScore()
{
    return comboScore;
}

float ComboSystem::GetMultiplier()
{
    return multiplier;
}

void ComboSystem::Update(float dt, bool grounded)
{
    if (comboScore <= 0 || !grounded)
        return;
    timer -= dt;
    if (timer <= 0.0f)
        Bank();
}

int ComboSystem::Bank()
{
    int value = (int)std::lround(comboScore * multiplier);
    banked += value;
    Reset();
    return value;
}

int ComboSystem::Bail()
{
    int lost = (int)std::lround(comboScore * multiplier);
    Reset();
    return lost;
}

int ComboSystem::GetBanked() const
{
    return banked;
}

bool ComboSystem::IsActive() const
{
    return comboScore > 0;
}

float ComboSystem::GetTimer() const
{
    return timer;
}
} // namespace CyberSkate
