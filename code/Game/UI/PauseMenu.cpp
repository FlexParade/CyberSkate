#include "PauseMenu.h"

namespace CyberSkate
{
PauseMenu::PauseMenu()
{
    open = false;
}

void PauseMenu::Open()
{
    open = true;
}

void PauseMenu::Close()
{
    open = false;
}

bool PauseMenu::IsOpen() const
{
    return open;
}
} // namespace CyberSkate
