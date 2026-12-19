#include "MainMenu.h"

namespace CyberSkate
{
MainMenu::MainMenu()
{
    visible = true;
    startRequested = false;
    settingsOpen = false;
    quitRequested = false;
}

void MainMenu::Show()
{
    visible = true;
}

void MainMenu::Hide()
{
    visible = false;
}

void MainMenu::StartGame()
{
    startRequested = true;
    visible = false;
}

void MainMenu::OpenSettings()
{
    settingsOpen = true;
}

void MainMenu::QuitGame()
{
    quitRequested = true;
}

bool MainMenu::IsVisible() const
{
    return visible;
}

bool MainMenu::IsStartRequested() const
{
    return startRequested;
}

bool MainMenu::IsSettingsOpen() const
{
    return settingsOpen;
}

bool MainMenu::IsQuitRequested() const
{
    return quitRequested;
}
} // namespace CyberSkate
